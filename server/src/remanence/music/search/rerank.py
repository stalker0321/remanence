"""Pure reranking and duplicate collapsing for full-catalog candidates.

FTS5 only answers "which recordings contain these words". MusicBrainz holds a
row per *recording*, so a famous song is there hundreds of times next to covers
and mashups that quote its artist in their title. This module turns such a pool
into what a person expects: one clean row per song, the real one first.

No I/O and no clock here: the same pool always gives the same order, which is
what keeps pagination stable.
"""
from __future__ import annotations

import re
import unicodedata
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from functools import cached_property
from math import log2
from statistics import median_low

_WORD_RE = re.compile(r"[^\W_]+", re.UNICODE)
_BRACKET_RE = re.compile(r"[(\[{]([^()\[\]{}]*)[)\]}]?")
_DASH_RE = re.compile(r"\s+[-–—]\s+")

# Junk wherever it appears: these words practically never belong to an original.
_JUNK = (
    ("vs",), ("mashup",), ("mash", "up"), ("karaoke",), ("tribute",), ("ringtone",),
    ("made", "famous"), ("in", "the", "style", "of"), ("originally", "performed"),
    ("8", "bit"), ("8bit",), ("lullaby",), ("piano", "cover"), ("sped", "up"),
    ("nightcore",), ("bootleg",), ("medley",),
)
# Real words of real titles ("Live Forever", "Demons"), so these only count as a
# variant marker in brackets, after a dash, or through the catalog's own version.
_VARIANT = frozenset(
    "live remix mix cover acoustic demo instrumental slowed reverb edit rehearsal "
    "session sessions unplugged acapella cappella dub rework outtake".split()
)
# Editions of the same recording: never worth a second row.
_EDITION = frozenset(
    "remaster remastered version bonus track mono stereo explicit clean album single "
    "radio original feat ft featuring".split()
)
# Brackets that make another song rather than another take of the same one.
_SECTION = frozenset(
    "part parts pt vol volume chapter act scene movement no number reprise i ii iii iv v vi vii viii ix x".split()
)

_NORMAL_DURATION_MS = range(60_000, 600_001)


def fold_words(value: str) -> tuple[str, ...]:
    """Lowercase words without diacritics, close to FTS5 ``unicode61``."""
    decomposed = unicodedata.normalize("NFKD", value.lower())
    return tuple(_WORD_RE.findall("".join(c for c in decomposed if not unicodedata.combining(c))))


@dataclass(frozen=True)
class Candidate:
    """One catalog recording as read from ``tracks``."""

    recording_id: int
    id: str
    title: str
    artists: tuple[str, ...]
    duration_ms: int | None
    version: str | None
    recording_mbid: str | None
    canonical_rank: int
    # None in a catalog that predates these columns, which ranks as it always did;
    # ``is_canonical`` (0/1) also when it was built without the canonical dump.
    popularity: float | None = None
    is_canonical: int | None = None
    release_mbid: str | None = None

    @cached_property
    def words(self) -> tuple[str, ...]:
        return fold_words(self.title)

    @cached_property
    def artist_words(self) -> tuple[tuple[str, ...], ...]:
        return tuple(fold_words(name) for name in self.artists)

    @cached_property
    def _parts(self) -> tuple[str, tuple[tuple[str, ...], ...], tuple[tuple[str, ...], ...]]:
        """The title proper, then the words of its brackets and of its dash suffixes."""
        pieces = _DASH_RE.split(_BRACKET_RE.sub(" ", self.title))
        if not fold_words(pieces[0]):  # all brackets, or "- x": nothing to strip
            return self.title, (), ()
        brackets = (fold_words(text) for text in _BRACKET_RE.findall(self.title))
        dashes = (fold_words(piece) for piece in pieces[1:])
        return pieces[0], tuple(filter(None, brackets)), tuple(filter(None, dashes))

    @cached_property
    def core(self) -> tuple[str, ...]:
        return fold_words(self._parts[0])

    @property
    def extras(self) -> tuple[tuple[str, ...], ...]:
        return self._parts[1] + self._parts[2]

    @cached_property
    def variant_words(self) -> frozenset[str]:
        found = {word for extra in self.extras for word in extra if word in _VARIANT}
        found.update(word for word in fold_words(self.version or "") if word in _VARIANT)
        return frozenset(found)

    @cached_property
    def junk(self) -> tuple[tuple[str, ...], ...]:
        fields = (self.words, *self.artist_words)
        return tuple(p for p in _JUNK if any(_contains(field, p) for field in fields))

    def song_key(self, query: Sequence[str]) -> tuple:
        """Same key, same song: the title without its take, edition or venue.

        A suffix still counts when the person typed it ("creep live") or when it
        numbers a section: "(Part 1)" and "(Part 2)" are two songs. After a dash
        stands real title text as often as not, so only known suffixes go there.
        """
        asked = set(query) - set(self.core)
        artists = set(self.artist_words)
        brackets, dashes = self._parts[1:]
        kept = list(self.core)
        for extra in brackets + dashes:
            known = extra in artists or not (_VARIANT | _EDITION).isdisjoint(extra)
            named = extra not in artists and not asked.isdisjoint(extra)
            section = not _SECTION.isdisjoint(extra) or (len(extra) == 1 and extra[0].isdigit())
            if named or (not known and (section or extra in dashes)):
                kept.extend(extra)
        return tuple(kept), self.primary_artist

    @property
    def primary_artist(self) -> tuple[str, ...]:
        return self.artist_words[0] if self.artist_words else ()

    @property
    def has_normal_duration(self) -> bool:
        return self.duration_ms in _NORMAL_DURATION_MS if self.duration_ms else False


def _contains(words: Sequence[str], phrase: Sequence[str]) -> bool:
    size = len(phrase)
    return any(tuple(words[i:i + size]) == tuple(phrase) for i in range(len(words) - size + 1))


def _hits(query: Sequence[str], words: Iterable[str]) -> set[int]:
    """Positions of query words present in ``words``; prefixes match, as in FTS."""
    words = tuple(words)
    return {i for i, wanted in enumerate(query) if any(w.startswith(wanted) for w in words)}


def _share(query: Sequence[str], words: Sequence[str]) -> float:
    """How much of ``words`` the query names; whole words count more than prefixes."""
    if not words:
        return 0.0
    last = query[-1]  # still being typed, so its prefix is as good as the word
    points = 0.0
    for word in words:
        if word in query:
            points += 1
        elif word.startswith(last):
            points += 0.7
        elif any(word.startswith(wanted) for wanted in query):
            points += 0.3
    return points / len(words)


def score(candidate: Candidate, query: Sequence[str], copies: int, by_artist: int,
          popularity: float | None = None) -> float:
    """Relevance of one recording.

    ``copies`` and ``by_artist`` count the pool's recordings of the same song and
    of the same artist: the only popularity signal in an older catalog, and a good
    one. ``popularity`` is the song's own, in doublings of how often it came out.
    """
    everything = set(range(len(query)))
    in_core = _hits(query, candidate.core)
    in_title = _hits(query, candidate.words)
    in_artist = _hits(query, (w for name in candidate.artist_words for w in name))

    artist_share = max((_share(query, name) for name in candidate.artist_words), default=0.0)

    points = 0.0
    if len(query) > 1 and candidate.core == tuple(query):
        points += 95
    elif in_core and in_artist - in_title and in_title | in_artist == everything:
        # "artist + song", each word where it belongs; half a name proves little.
        points += 40 + 60 * artist_share
    elif in_core == everything:
        points += 60
    elif in_title == everything:
        points += 45
    elif in_artist == everything:
        points += 45 + min(4 * log2(by_artist), 25)  # "nirvana" means the band
    elif in_title and in_artist - in_title:
        points += 40
    points += 40 * max(_share(query, candidate.core), _share(query, candidate.words))
    if popularity is None:
        points += 30 * artist_share
        points += min(5 * log2(copies), 30)
    else:
        # "Hello" by a band called Hello says the word twice and means it once.
        points += (10 if in_core == everything else 30) * artist_share
        # Capped below what a full title match is worth over a partial one.
        points += max(min(5 * log2(copies), 30), min(8 * popularity, 48))

    asked = set(query)
    points -= min(25 * sum(asked.isdisjoint(p) for p in candidate.junk), 50)
    if candidate.variant_words - asked:
        points -= 20
    if candidate.canonical_rank and (candidate.version or "").lower() not in asked:
        points -= 10
    if "[" in candidate.title:
        points -= 8
    if any(asked.isdisjoint(extra) for extra in candidate.extras):
        points -= 5
    # An artist's name inside the title is how covers and bootlegs advertise.
    if any(len(name) > 0 and name != candidate.core and _contains(candidate.words, name)
           for name in candidate.artist_words):
        points -= 20
    if candidate.has_normal_duration:
        points += 6
    elif candidate.duration_ms is not None:
        points -= 6
    return points


def _best_copy(group: Sequence[Candidate]) -> Candidate:
    """The plainest recording of a song: canonical, clean title, usual length."""
    clean = [c.duration_ms for c in group
             if c.has_normal_duration and not c.canonical_rank and not c.extras]
    usual = median_low(clean) if clean else None
    line_ups = Counter(c.artist_words for c in group)  # Queen, not Queen with guests

    def order(c: Candidate):
        distance = 0 if usual is None or c.duration_ms is None else abs(c.duration_ms - usual) // 5000
        return (c.canonical_rank, len(c.junk) + len(c.variant_words), len(c.extras),
                c.is_canonical == 0, -(c.popularity or 0),
                not c.has_normal_duration, -line_ups[c.artist_words], distance,
                len(c.title), c.recording_id)

    return min(group, key=order)


def rerank(candidates: Iterable[Candidate], query_text: str) -> list[Candidate]:
    """One best recording per song, most relevant first, in a deterministic order."""
    query = fold_words(query_text)
    pool = list(candidates)
    if not query:
        return pool
    groups: dict[tuple, list[Candidate]] = {}
    for c in pool:
        groups.setdefault(c.song_key(query), []).append(c)
    by_artist = Counter(c.primary_artist for c in pool)
    ranked = []
    for group in groups.values():
        c = _best_copy(group)
        popularity = max((m.popularity for m in group if m.popularity is not None), default=None)
        ranked.append((-score(c, query, len(group), by_artist[c.primary_artist], popularity), c.recording_id, c))
    ranked.sort(key=lambda item: item[:2])
    return [c for _, _, c in ranked]
