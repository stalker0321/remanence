"""Popularity, canonical flags and release ids for the catalog build. CC0 data only.

Inputs are the MusicBrainz canonical data dump and the core dump's
release/medium/track tables; either may be absent. The cover-art dump is
non-commercial (CC BY-NC-SA) and is never read.

Tens of millions of MBIDs do not fit in the build's memory budget and random
b-tree writes would take days, so rows are appended first and then joined in key
order: SQLite sorts on disk, every b-tree is filled and probed sequentially.
"""
from __future__ import annotations

import csv
import re
import subprocess
import tarfile
import time
from contextlib import contextmanager
from math import log2
from pathlib import Path

from remanence.music.catalog_prepare import CanonicalDump

RELEASE_STATUS_OFFICIAL = 1  # MusicBrainz release_status.id
# Search looks here first when a query matches far more than it can rank.
POPULAR_TRACKS = 1_000_000
BATCH_ROWS = 20_000
MAX_CSV_FIELD = 1024 * 1024
LICENSE_LINE = "CC0 1.0 Universal"

# file name -> (staging table, columns to keep, required)
CSV_FILES = {
    "canonical_musicbrainz_data.csv": ("canonical_row", ("recording_mbid", "release_mbid"), True),
    "canonical_recording_redirect.csv":
        ("redirect_row", ("recording_mbid", "canonical_recording_mbid", "canonical_release_mbid"), True),
    "canonical_release_redirect.csv": ("release_redirect_row", ("release_mbid", "canonical_release_mbid"), False),
}

# Added to the legacy ``tracks`` layout, so readers can tell the two apart.
# release counts are the recording's own; ``popularity_score`` of a canonical
# recording also covers its duplicates. ``is_canonical`` is NULL without a dump.
TRACK_COLUMNS_DDL = """
ALTER TABLE tracks ADD COLUMN release_mbid TEXT;
ALTER TABLE tracks ADD COLUMN release_count INTEGER;
ALTER TABLE tracks ADD COLUMN official_release_count INTEGER;
ALTER TABLE tracks ADD COLUMN redirect_count INTEGER;
ALTER TABLE tracks ADD COLUMN is_canonical INTEGER;
ALTER TABLE tracks ADD COLUMN popularity_score REAL NOT NULL DEFAULT 0;
"""

# ``popular_fts`` is numbered by popularity, so FTS5 returns its matches most
# popular first without reading or sorting anything.
POPULAR_DDL = """
CREATE TABLE popular(rank INTEGER PRIMARY KEY, recording_id INTEGER NOT NULL);
CREATE VIRTUAL TABLE popular_fts USING fts5(normalized_title, search_artists, version,
 content='', tokenize='unicode61 remove_diacritics 2');
"""

STAGING_DDL = """
CREATE TABLE raw_release(id INTEGER PRIMARY KEY, mbid BLOB NOT NULL, official INTEGER NOT NULL);
CREATE TABLE raw_medium(id INTEGER PRIMARY KEY, release INTEGER NOT NULL);
CREATE TABLE raw_track(recording INTEGER NOT NULL, medium INTEGER NOT NULL);
CREATE TABLE canonical_row(recording BLOB NOT NULL, release BLOB NOT NULL);
CREATE TABLE redirect_row(recording BLOB NOT NULL, canonical BLOB NOT NULL, release BLOB NOT NULL);
CREATE TABLE release_redirect_row(release BLOB NOT NULL, canonical BLOB NOT NULL);
CREATE TABLE recording_key(mbid BLOB PRIMARY KEY, id INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE canonical(recording BLOB PRIMARY KEY, release BLOB NOT NULL) WITHOUT ROWID;
CREATE TABLE redirect(recording BLOB PRIMARY KEY, canonical BLOB NOT NULL, release BLOB NOT NULL) WITHOUT ROWID;
CREATE TABLE release_redirect(release BLOB PRIMARY KEY, canonical BLOB NOT NULL) WITHOUT ROWID;
CREATE TABLE redirect_member(canonical BLOB NOT NULL, member INTEGER);
CREATE TABLE medium_release(medium INTEGER PRIMARY KEY, release INTEGER NOT NULL, official INTEGER NOT NULL);
CREATE TABLE release_stat(recording INTEGER PRIMARY KEY, releases INTEGER NOT NULL, official INTEGER NOT NULL,
 release INTEGER NOT NULL);
CREATE TABLE cluster_stat(recording INTEGER PRIMARY KEY, redirects INTEGER NOT NULL, releases INTEGER NOT NULL,
 official INTEGER NOT NULL);
CREATE TABLE canonical_stat(recording INTEGER PRIMARY KEY, is_canonical INTEGER NOT NULL, release BLOB NOT NULL);
"""
_STAGING_TABLES = re.findall(r"CREATE TABLE (\w+)", STAGING_DDL)

# (table to fill, statement, tables no longer needed). CROSS JOIN pins the order.
_STEPS = (
    ("medium_release", """INSERT INTO medium_release SELECT m.id, r.id, r.official
        FROM raw_medium m CROSS JOIN raw_release r ON r.id=m.release ORDER BY m.id""", ("raw_medium",)),
    # Oldest official release id, else the oldest of any status.
    ("release_stat", """INSERT INTO release_stat SELECT t.recording, count(DISTINCT m.release),
        count(DISTINCT CASE WHEN m.official THEN m.release END),
        coalesce(min(CASE WHEN m.official THEN m.release END), min(m.release))
        FROM raw_track t CROSS JOIN medium_release m ON m.medium=t.medium GROUP BY t.recording""",
     ("raw_track", "medium_release")),
    ("canonical", "INSERT OR IGNORE INTO canonical SELECT * FROM canonical_row ORDER BY recording, rowid",
     ("canonical_row",)),
    ("redirect", """INSERT OR IGNORE INTO redirect SELECT * FROM redirect_row WHERE recording<>canonical
        ORDER BY recording, rowid""", ("redirect_row",)),
    ("release_redirect", """INSERT OR IGNORE INTO release_redirect SELECT * FROM release_redirect_row
        ORDER BY release, rowid""", ("release_redirect_row",)),
)
_CANONICAL_STEPS = (
    ("recording_key", """INSERT OR IGNORE INTO recording_key SELECT unhex(mbid,'-') AS key, id FROM raw_recording
        ORDER BY key, id""", ()),
    ("redirect_member", """INSERT INTO redirect_member SELECT d.canonical, k.id
        FROM redirect d LEFT JOIN recording_key k ON k.mbid=d.recording ORDER BY d.canonical""", ()),
    ("cluster_stat", """INSERT INTO cluster_stat SELECT k.id, count(*), coalesce(sum(s.releases),0),
        coalesce(sum(s.official),0) FROM redirect_member d CROSS JOIN recording_key k ON k.mbid=d.canonical
        LEFT JOIN release_stat s ON s.recording=d.member GROUP BY k.id""", ("redirect_member",)),
    # A recording that redirects elsewhere is a duplicate even if also listed.
    ("canonical_stat", """INSERT INTO canonical_stat SELECT k.id, d.recording IS NULL, coalesce(c.release, d.release)
        FROM recording_key k LEFT JOIN canonical c ON c.recording=k.mbid LEFT JOIN redirect d ON d.recording=k.mbid
        WHERE c.recording IS NOT NULL OR d.recording IS NOT NULL ORDER BY k.id""",
     ("recording_key", "canonical", "redirect")),
)

# One row per recording, for the track pass: everything is keyed by its id.
SIGNAL_COLUMNS = """s.releases, s.official, g.redirects, g.releases, g.official, k.is_canonical,
 coalesce(k.release, (SELECT coalesce(d.canonical, r.mbid) FROM raw_release r
  LEFT JOIN release_redirect d ON d.release=r.mbid WHERE r.id=s.release))"""
SIGNAL_JOINS = """LEFT JOIN release_stat s ON s.recording=r.id LEFT JOIN cluster_stat g ON g.recording=r.id
 LEFT JOIN canonical_stat k ON k.recording=r.id"""


class CanonicalDumpError(RuntimeError):
    pass


def mbid_blob(value: str) -> bytes | None:
    """16 bytes instead of 36 characters, for tables of tens of millions of ids."""
    try: blob = bytes.fromhex(value.replace("-", ""))
    except ValueError: return None
    return blob if len(blob) == 16 else None


def mbid_text(blob: bytes | None) -> str | None:
    if blob is None: return None
    h = blob.hex()
    return f"{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:]}"


@contextmanager
def _zstd_stream(path: Path):
    """Decompressed bytes through ``zstandard`` when installed, else the zstd CLI."""
    try: import zstandard
    except ImportError: zstandard = None
    if zstandard is not None:
        with path.open("rb") as source:
            try:
                with zstandard.ZstdDecompressor().stream_reader(source, read_across_frames=True) as stream: yield stream
            except zstandard.ZstdError as error: raise CanonicalDumpError("invalid zstd stream") from error
        return
    try: process = subprocess.Popen(["zstd", "-dcq", "--", str(path)], stdout=subprocess.PIPE)
    except FileNotFoundError: raise CanonicalDumpError("install the zstd CLI or the zstandard package") from None
    try:
        yield process.stdout
        while process.stdout.read(1024 * 1024): pass
        if process.wait() != 0: raise CanonicalDumpError("zstd failed; archive incomplete or invalid")
    finally:
        process.stdout.close()
        if process.poll() is None: process.kill()
        process.wait()


@contextmanager
def _members(dump: CanonicalDump):
    """Yield (file name, binary stream) for every file, one at a time."""
    if dump.path.is_dir():
        def files():
            for name in ("COPYING", *CSV_FILES):
                found = sorted(dump.path.rglob(name))
                if len(found) > 1: raise CanonicalDumpError(f"several copies of {name}")
                for path in found:
                    with path.open("rb") as stream: yield name, stream
        yield files()
        return
    with _zstd_stream(dump.path) as raw, tarfile.open(fileobj=raw, mode="r|") as bundle:
        def members():
            for member in bundle:
                parts = member.name.split("/")
                if member.name.startswith("/") or ".." in parts or member.issym() or member.islnk():
                    raise CanonicalDumpError("unsafe archive member")
                if member.isfile(): yield parts[-1], bundle.extractfile(member)
        yield members()


def ingest_canonical(connection, dump: CanonicalDump, budget, event) -> dict:
    """Append the needed columns of each CSV to its staging table."""
    counts, licensed = {}, False
    csv.field_size_limit(max(csv.field_size_limit(), MAX_CSV_FIELD))
    try:
        with _members(dump) as members:
            for name, stream in members:
                if name == "COPYING":
                    licensed = LICENSE_LINE in stream.read(65536).decode("utf-8", errors="replace")
                    if not licensed: raise CanonicalDumpError("canonical dump is not marked CC0 1.0")
                    continue
                if name not in CSV_FILES: continue
                if name in counts: raise CanonicalDumpError(f"several copies of {name}")
                counts[name] = _ingest_csv(connection, name, stream, budget, event)
    except (tarfile.TarError, csv.Error, UnicodeDecodeError) as error:
        raise CanonicalDumpError(f"unreadable canonical dump: {error}") from error
    missing = [name for name, (_, _, required) in CSV_FILES.items() if required and name not in counts]
    if missing: raise CanonicalDumpError("canonical dump lacks " + ", ".join(missing))
    # Someone may have extracted only the CSVs; an archive always has the notice.
    if not licensed and dump.snapshot: raise CanonicalDumpError("canonical dump has no license notice")
    return counts


def _decoded(lines):
    for line in lines:
        if len(line) == MAX_CSV_FIELD: raise CanonicalDumpError("CSV line exceeds 1MiB safety bound")
        yield line.decode("utf-8")


def _ingest_csv(connection, name, stream, budget, event):
    table, columns, _ = CSV_FILES[name]
    insert = f"INSERT INTO {table} VALUES({','.join('?' * len(columns))})"
    stats = {"rows_seen": 0, "rows_inserted": 0, "domain_invalid": 0}
    # A tar member read from a pipe cannot be wrapped as text; bounded lines can.
    lines = iter(lambda: stream.readline(MAX_CSV_FIELD), b"")
    rows = csv.reader(_decoded(lines), strict=True)
    header = next(rows, [])
    if any(column not in header for column in columns): raise CanonicalDumpError(f"unexpected columns in {name}")
    places, width = [header.index(column) for column in columns], len(header)
    batch, next_report = [], time.monotonic() + 30

    def flush():
        connection.executemany(insert, batch); connection.commit()
        stats["rows_inserted"] += len(batch); batch.clear(); budget.check()

    for row in rows:
        stats["rows_seen"] += 1
        if len(row) != width: raise CanonicalDumpError(f"malformed row in {name}")
        values = [mbid_blob(row[place]) for place in places]
        if None in values: stats["domain_invalid"] += 1
        else: batch.append(values)
        if len(batch) >= BATCH_ROWS: flush()
        if time.monotonic() >= next_report:
            event("INGEST", table=name, **stats); next_report = time.monotonic() + 30
    flush()
    if not stats["rows_inserted"] and name == "canonical_musicbrainz_data.csv":
        raise CanonicalDumpError(f"no usable rows in {name}")
    event("TABLE_COMPLETE", table=name, **stats)
    return stats


def aggregate_signals(connection, budget, event, *, canonical: bool) -> None:
    """Reduce the staging tables to one small row per recording."""
    for table, statement, finished in _STEPS + (_CANONICAL_STEPS if canonical else ()):
        event("AGGREGATE", table=table)
        connection.execute(statement)
        for name in finished: connection.execute(f"DROP TABLE {name}")
        connection.commit(); budget.check(force=True)


def drop_staging(connection) -> None:
    """Freed pages are reused by the index, so the file does not keep growing."""
    for name in _STAGING_TABLES: connection.execute(f"DROP TABLE IF EXISTS {name}")
    connection.commit()


def popularity(releases, official, cluster_releases, cluster_official, redirects) -> float:
    """Doublings of "how often was this song put out", duplicates included.

    An official release counts in full, a bootleg or promo a quarter. Each
    duplicate recording also counts: only much-loved songs collect them.
    """
    official = (official or 0) + (cluster_official or 0)
    other = (releases or 0) + (cluster_releases or 0) - official
    return round(log2(1 + official + other / 4 + (redirects or 0)), 4)


def track_signals(row, *, statistics: bool, canonical: bool) -> tuple:
    """``SIGNAL_COLUMNS`` -> the values of ``TRACK_COLUMNS_DDL``, in order."""
    releases, official, redirects, cluster_releases, cluster_official, listed, release = row
    # A recording others redirect to is canonical even when the data file omits it.
    is_canonical = int(bool(listed) or (listed is None and bool(redirects))) if canonical else None
    return (mbid_text(release), (releases or 0) if statistics else None, (official or 0) if statistics else None,
            (redirects or 0) if canonical else None, is_canonical,
            popularity(releases, official, cluster_releases, cluster_official, redirects))


def build_popular_index(connection, budget, event) -> int:
    """Index the most popular recordings, numbered by popularity."""
    event("INDEX_POPULAR")
    connection.executescript(POPULAR_DDL)
    connection.execute("""INSERT INTO popular(recording_id) SELECT recording_id FROM tracks
        WHERE popularity_score>0 AND is_canonical IS NOT 0
        ORDER BY popularity_score DESC, recording_id LIMIT ?""", (POPULAR_TRACKS,))
    connection.commit()
    last = 0
    while rows := connection.execute("""SELECT p.rank, t.normalized_title, t.search_artists, t.version
            FROM popular p CROSS JOIN tracks t ON t.recording_id=p.recording_id
            WHERE p.rank>? ORDER BY p.rank LIMIT ?""", (last, BATCH_ROWS)).fetchall():
        connection.executemany(
            "INSERT INTO popular_fts(rowid,normalized_title,search_artists,version) VALUES(?,?,?,?)", rows)
        connection.commit(); last = rows[-1][0]; budget.check()
    return last
