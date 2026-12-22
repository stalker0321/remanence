"""Read-only FTS5 adapter for a verified, immutable catalog revision.

AND-prefix retrieval (not Meili typo equivalence) with bounded execution time.
FTS5 picks a bounded candidate pool; ``rerank`` orders it and leaves one row per
song. Catalogs with popularity columns and a popularity-ordered index use them;
older ones are searched exactly as before. Existing MusicSearchPort/public own-ID result contract stays.
"""
from __future__ import annotations

import json
import re
import sqlite3
import time
import uuid
from pathlib import Path

from remanence.music.domain import TrackSearchResult, normalize_text
from remanence.music.ports import MusicSearchError, MusicSearchUnavailableError, SEARCH_LIMIT_MAX, SEARCH_OFFSET_MAX, SEARCH_QUERY_MAX_LENGTH
from remanence.music.search.rerank import Candidate, fold_words, rerank

# Fixed on purpose: a pool that grew with ``offset`` would rank each page from a
# different set, repeating some songs and losing others. Reading a row costs a
# random disk read, so this is also what bounds the latency.
CANDIDATE_POOL = 600
# Songs a caller can page through at most.
REACHABLE = SEARCH_OFFSET_MAX + SEARCH_LIMIT_MAX
# Counting nine million matches of "l" takes seconds, and the web client rejects
# totals above a million, so counting stops there.
TOTAL_MAX = 1_000_000
# Longer queries are broad only when they spell out a much-recorded title.
_MAX_SPLIT_WORDS = 4


def _term(token, last):
    """One query word for FTS5; a prefix unless that would match half the catalog.

    Without a prefix index "the"* or "l"* merges millions of postings (2 s). A
    short word with another after it is finished anyway. Other scripts keep the
    prefix: two CJK characters may well open a longer token.
    """
    finished = token.isascii() and len(token) <= (2 if last else 4)
    return f'"{token}"' + ("" if finished else "*")


def _expression(tokens):
    return " AND ".join(_term(t, i == len(tokens) - 1) for i, t in enumerate(tokens))


def _focused_expressions(words):
    """Narrow FTS queries for a broad search, as (expression, share of the pool).

    bm25 would have to read the size of every matching row (10 s for "numb"), so
    a broad query is narrowed by where its words may stand instead. Whole words
    go first; only an unfinished last word leaves room for the prefix.
    """
    def phrase(part, star=""):
        return '"' + " ".join(part) + '"' + star

    if 1 < len(words) <= _MAX_SPLIT_WORDS:
        for cut in range(1, len(words)):
            for title, artist in ((words[cut:], words[:cut]), (words[:cut], words[cut:])):
                yield f"normalized_title : ^ {phrase(title)} AND search_artists : {phrase(artist)}", 0.4
    yield f"normalized_title : ^ {phrase(words)}", 0.7
    yield f"search_artists : {phrase(words)}", 1
    if len(words[-1]) > 2 or not words[-1].isascii():
        yield f"normalized_title : ^ {phrase(words, '*')}", 1


def _popular_expressions(words, expression):
    """Queries for the popularity-ordered index, as (expression, share of the pool).

    Without them a famous song with a late id never reaches the pool of a broad
    query such as "hello". Titles that start with the query go first: a popular
    artist of that name would otherwise fill the whole share.
    """
    return ((f'normalized_title : ^ "{" ".join(words)}"', 0.2), (expression, 0.4))


def _has_popularity(connection):
    columns = {row[1] for row in connection.execute("PRAGMA table_info(tracks)")}
    return {"popularity_score", "is_canonical"} <= columns


def _has_popular_index(connection):
    return connection.execute(
        "SELECT count(*) FROM sqlite_master WHERE name IN ('popular','popular_fts')").fetchone()[0] == 2


class FullCatalogSearch:
    def __init__(self, database: Path, *, timeout_seconds=2.0):
        self.database = database.resolve()
        self.timeout_seconds = timeout_seconds

    def _connect(self):
        # as_uri encodes reserved characters: paths cannot inject URI options.
        connection = sqlite3.connect(
            self.database.as_uri() + "?mode=ro", uri=True,
            timeout=self.timeout_seconds,
        )
        connection.execute("PRAGMA query_only=ON")
        connection.execute("PRAGMA cache_size=-16384")
        return connection

    def validate_ready(self):
        """Bounded startup check; full integrity/hash checks belong to staging.

        Never scan all 40m rows at API startup. A catalog mounted read-only must
        already have passed deployment integrity/coverage/checksum verification.
        """
        connection = None
        deadline = time.monotonic() + self.timeout_seconds
        try:
            connection = self._connect()
            connection.set_progress_handler(lambda: int(time.monotonic() > deadline), 10000)
            if connection.execute("SELECT value FROM build_metadata WHERE key='state'").fetchone() != ("READY",):
                raise MusicSearchUnavailableError("catalog not ready")
            connection.execute("SELECT recording_id,id,title,artists,duration_ms,version,recording_mbid,canonical_rank FROM tracks LIMIT 0")
            connection.execute("SELECT rowid FROM track_fts WHERE track_fts MATCH ? LIMIT 0", ('"startup_probe"',))
        except sqlite3.Error as error:
            raise MusicSearchUnavailableError("full catalog search unavailable") from error
        finally:
            if connection is not None:
                connection.close()

    def search(self, query: str, limit: int, offset: int = 0):
        return self.search_with_total(query, limit, offset)[0]

    def search_with_total(self, query: str, limit: int, offset: int = 0):
        if type(query) is not str or not 1 <= len(query.strip()) <= SEARCH_QUERY_MAX_LENGTH:
            raise MusicSearchError("invalid query")
        if type(limit) is not int or not 1 <= limit <= SEARCH_LIMIT_MAX or type(offset) is not int or not 0 <= offset <= SEARCH_OFFSET_MAX:
            raise MusicSearchError("invalid pagination")
        tokens = re.findall(r"\w+", normalize_text(query), re.UNICODE)
        if not tokens: raise MusicSearchError("invalid query")
        deadline = time.monotonic() + self.timeout_seconds
        connection = None
        try:
            connection = self._connect()
            connection.set_progress_handler(lambda: int(time.monotonic() > deadline), 10000)
            if connection.execute("SELECT value FROM build_metadata WHERE key='state'").fetchone() != ("READY",):
                raise MusicSearchUnavailableError("catalog not ready")
            expression = _expression(tokens)
            matches = self._count(connection, expression)
            if not matches and len(tokens) > 1 and not _term(tokens[-1], True).endswith("*"):
                # "linkin park n" is still being typed: search without the stub.
                expression = _expression(tokens[:-1])
                matches = self._count(connection, expression)
            pool = self._candidate_ids(connection, expression, matches, fold_words(query))
            ranked = rerank(self._read(connection, pool), query)
            total = len(ranked)
            # With enough songs for every page the total may describe the whole
            # catalog; otherwise it is what paging can actually reach.
            if matches > len(pool) and total >= REACHABLE:
                total = matches - (len(pool) - total)
            return [TrackSearchResult(id=uuid.UUID(c.id), title=c.title, artists=c.artists,
                     duration_ms=c.duration_ms, version=c.version, recording_mbid=c.recording_mbid)
                    for c in ranked[offset:offset + limit]], total
        except sqlite3.Error as error:
            raise MusicSearchUnavailableError("full catalog search unavailable") from error
        finally:
            if connection is not None: connection.close()

    @staticmethod
    def _count(connection, expression):
        return connection.execute(
            "SELECT count(*) FROM (SELECT rowid FROM track_fts WHERE track_fts MATCH ? LIMIT ?)",
            (expression, TOTAL_MAX)).fetchone()[0]

    @staticmethod
    def _candidate_ids(connection, expression, matches, words):
        """Recording ids to rank: every match, or the most promising of too many.

        Ids come in catalog order; MusicBrainz numbers grow with time, so a cut
        list keeps the long-established recordings.
        """
        by_id = "SELECT rowid FROM track_fts WHERE track_fts MATCH ? ORDER BY rowid LIMIT ?"
        by_popularity = ("SELECT p.recording_id FROM popular_fts CROSS JOIN popular p ON p.rank=popular_fts.rowid"
                         " WHERE popular_fts MATCH ? ORDER BY popular_fts.rowid LIMIT ?")
        broad = words and matches > CANDIDATE_POOL
        queries = [(by_id, *query) for query in (*(_focused_expressions(words) if broad else ()), (expression, 1))]
        if broad and _has_popular_index(connection):
            queries[:0] = [(by_popularity, *query) for query in _popular_expressions(words, expression)]
        pool = {}
        for sql, match, share in queries:
            room = int(CANDIDATE_POOL * share)
            if len(pool) < room:
                rows = connection.execute(sql, (match, room))
                for recording_id, in rows:
                    if len(pool) >= room:
                        break
                    pool[recording_id] = None
        return list(pool)

    @staticmethod
    def _read(connection, recording_ids):
        marks = ",".join("?" * len(recording_ids))
        extra = ",popularity_score,is_canonical" if _has_popularity(connection) else ""
        rows = connection.execute(
            "SELECT recording_id,id,title,artists,duration_ms,version,recording_mbid,canonical_rank"
            f"{extra} FROM tracks WHERE recording_id IN ({marks})", recording_ids)
        return [Candidate(*row[:3], tuple(json.loads(row[3])), *row[4:]) for row in rows]
