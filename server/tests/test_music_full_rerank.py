"""Full-catalog reranking: the real song first, once, with stable pages."""
import json
import sqlite3
import uuid

import pytest

from remanence.music.catalog_build import DDL
from remanence.music.ingestion.identity import track_id_for_recording
from remanence.music.search import full_catalog
from remanence.music.search.full_catalog import FullCatalogSearch
from remanence.music.search.rerank import Candidate, fold_words, rerank


def song(number, title, *artists, ms=200_000, version=None):
    return Candidate(number, str(uuid.UUID(int=number)), title, artists, ms, version, None, int(version is not None))


def titles(query, *songs):
    return [(c.title, c.artists[0]) for c in rerank(songs, query)]


def test_artist_and_title_in_their_own_fields_beat_artist_quoted_in_title():
    ranked = titles(
        "Linkin Park numb",
        song(1, "Numb [Linkin Park]", "Melonchop"),
        song(2, "Numb (Linkin Park)", "Brass Délirium"),
        song(3, "LiNkiN_ParK-nUmB.exe", "e-garbage"),
        song(4, "Numbacuda (Linkin Park vs. Noisestorm)", "Ultimazone"),
        song(5, "Numb", "Linkin Park"),
    )
    assert ranked[0] == ("Numb", "Linkin Park")
    assert len(ranked) == 5  # demoted, not hidden


def test_word_order_does_not_matter():
    pool = (song(1, "Get Lucky - DAFT PUNK", "The Passport"), song(2, "Get Lucky", "Daft Punk", "Pharrell Williams"))
    for query in ("Daft Punk get lucky", "get lucky daft punk"):
        assert titles(query, *pool)[0] == ("Get Lucky", "Daft Punk")


@pytest.mark.parametrize("title,artist", [
    ("Creep (karaoke)", "Radiohead"), ("Creep", "Radiohead Tribute Band"),
    ("Creep (made famous by Radiohead)", "Hits"), ("Creep vs. Toxic", "Radiohead"),
    ("Creep (8-bit)", "Radiohead"),
])
def test_junk_goes_below_the_original(title, artist):
    assert titles("radiohead creep", song(1, title, artist), song(2, "Creep", "Radiohead"))[0] == ("Creep", "Radiohead")


def test_copies_collapse_to_the_cleanest_recording():
    best, = rerank([
        song(1, "Paranoid Android", "Radiohead", ms=None),
        song(2, "Paranoid Android (live)", "Radiohead", version="live"),
        song(3, "Paranoid Android (remastered)", "Radiohead"),
        song(4, "Paranoid Android", "Radiohead", ms=5_000),
        song(5, "Paranoid Android", "Radiohead", ms=387_000),
        song(6, "PARANOID ANDROID", "Radiohead", "Guest", ms=387_000),
    ], "radiohead paranoid android")
    assert best.recording_id == 5


def test_requested_variant_is_kept_and_wins():
    ranked = titles("radiohead creep live", song(1, "Creep", "Radiohead"),
                    song(2, "Creep (live)", "Radiohead", version="live"),
                    song(3, "Creep (live at the Astoria)", "Radiohead", version="live"))
    assert ranked[0] == ("Creep (live)", "Radiohead") and len(ranked) == 3


def test_variant_word_inside_a_real_title_is_not_a_variant():
    assert titles("oasis live forever", song(1, "Live Forever", "Oasis", version="live"),
                  song(2, "Live Forever (live at Knebworth)", "Oasis", version="live")) == [("Live Forever", "Oasis")]


def test_parts_and_different_artists_stay_separate():
    assert len(titles("another brick", song(1, "Another Brick (Part 1)", "Pink Floyd"),
                      song(2, "Another Brick (Part 2)", "Pink Floyd"), song(3, "Another Brick", "Korn"))) == 3


def test_much_recorded_song_wins_a_title_only_query():
    pool = [song(1, "Bohemian Rhapsody", "Angela")] + [song(n, "Bohemian Rhapsody", "Queen") for n in range(2, 12)]
    assert titles("bohemian rhapsody", *pool) == [("Bohemian Rhapsody", "Queen"), ("Bohemian Rhapsody", "Angela")]


def test_folding_and_bracket_only_titles():
    assert fold_words("Björk — Jóga_1") == ("bjork", "joga", "1")
    assert titles("bjork joga", song(1, "Jóga", "Björk")) == [("Jóga", "Björk")]
    assert titles("untitled", song(1, "(untitled)", "Someone")) == [("(untitled)", "Someone")]


@pytest.fixture
def catalog(tmp_path):
    def build(rows):
        path = tmp_path / "catalog.sqlite3"
        with sqlite3.connect(path) as db:
            db.executescript(DDL)
            for number, (title, artist) in enumerate(rows, 1):
                mbid = str(uuid.UUID(int=number))
                db.execute("INSERT INTO tracks VALUES(?,?,?,?,?,?,?,?,?,?,?)", (
                    number, str(track_id_for_recording(mbid)), mbid, title, title.lower(),
                    json.dumps([artist]), "[]", 200_000, None, 0, artist.lower()))
            db.execute("INSERT INTO track_fts(track_fts) VALUES('rebuild')")
            db.execute("INSERT INTO build_metadata VALUES('state','READY')")
        return FullCatalogSearch(path)
    return build


def pages(search, query, size=7):
    total, seen = None, []
    for offset in range(0, 201, size):
        hits, page_total = search.search_with_total(query, size, offset)
        assert total in (None, page_total) and page_total >= len(hits)
        total = page_total
        seen += hits
    return seen, total


def test_pages_are_disjoint_and_total_counts_songs_not_copies(catalog):
    search = catalog([(f"Song {n % 40}", "Band") for n in range(400)])
    seen, total = pages(search, "song band")
    assert total == len(seen) == len({hit.id for hit in seen}) == 40


def test_broad_query_still_finds_late_exact_match(catalog, monkeypatch):
    monkeypatch.setattr(full_catalog, "CANDIDATE_POOL", 250)
    rows = [(f"Numbers {n}", f"Artist {n}") for n in range(900)] + [("Numb", "Linkin Park")]
    search = catalog(rows)
    hits, total = search.search_with_total("numb", 5)
    assert hits[0].title == "Numb" and total == 901
    seen, _ = pages(search, "numb")
    assert len(seen) == len({hit.id for hit in seen})


def test_total_is_reachable_when_a_cut_pool_collapses(catalog, monkeypatch):
    monkeypatch.setattr(full_catalog, "CANDIDATE_POOL", 50)
    assert catalog([("Hit", "Star")] * 300).search_with_total("hit star", 20)[1] == 1


def test_short_words_match_whole_and_an_unfinished_one_is_forgiven(catalog):
    search = catalog([("The End", "The Beatles"), ("Then", "Beatnuts"), ("東京タワー", "Band")])
    assert [h.title for h in search.search("the beat", 20)] == ["The End"]
    assert [h.title for h in search.search("beatles e", 20)] == ["The End"]
    assert [h.title for h in search.search("東京", 20)] == ["東京タワー"]
