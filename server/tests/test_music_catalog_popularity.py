"""Canonical dump, release counts and popularity: from archives to search order."""
import csv
import hashlib
import io
import json
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import uuid
from pathlib import Path

import pytest

from remanence.music import catalog_popularity, catalog_prepare as prepare
from remanence.music.catalog_build import CatalogBuildError, build_catalog, iter_documents
from remanence.music.catalog_popularity import CanonicalDumpError, mbid_blob, mbid_text, popularity
from remanence.music.search import full_catalog
from remanence.music.search.full_catalog import FullCatalogSearch

COMMIT = "c" * 40
REVISION = "20261217-080002"
ARCHIVE = f"{prepare.CANONICAL_PREFIX}{REVISION}.tar.zst"
SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
needs_zstd = pytest.mark.skipif(shutil.which("zstd") is None, reason="zstd CLI not installed")


def rec(n): return str(uuid.UUID(int=0xA000 + n))
def rel(n): return str(uuid.UUID(int=0xB000 + n))


# Recording 1 is the famous song and 2, 3 its duplicates; 4 is an obscure namesake,
# 5 is on no release at all.
RECORDINGS = {1: ("Hello", 1), 2: ("Hello", 1), 3: ("Hello", 1), 4: ("Hello", 2), 5: ("Lost Tape", 2)}
# release id -> (status, recordings): 1 is official, 3 a bootleg, None unknown.
RELEASES = {1: (3, [1]), 2: (1, [1, 2]), 3: (1, [1, 1]), 4: (1, [3]), 5: (None, [4])}


def core_tables():
    media = {release: release + 100 for release in RELEASES}
    return {
        "artist": f"1\t{uuid.UUID(int=1)}\tAdele\n2\t{uuid.UUID(int=2)}\tNobody\n",
        "artist_credit_name": "1\t0\t1\tAdele\t\n2\t0\t2\tNobody\t\n",
        "isrc": "",
        "medium": "".join(f"{media[r]}\t{r}\t1\t1\t\t0\t\\N\t1\n" for r in RELEASES),
        "recording": "".join(f"{n}\t{rec(n)}\t{title}\t{credit}\t200000\n" for n, (title, credit) in RECORDINGS.items()),
        "release": "".join(f"{r}\t{rel(r)}\tAlbum\t1\t1\t{status or chr(92) + 'N'}\t\\N\n"
                           for r, (status, _) in RELEASES.items()),
        "track": "".join(f"{r * 10 + i}\t{uuid.uuid4()}\t{n}\t{media[r]}\t{i}\t{i}\tx\t1\n"
                         for r, (_, tracks) in RELEASES.items() for i, n in enumerate(tracks)),
    }


def write_core(directory, tables=None, extra=()):
    archive = directory / prepare.ARCHIVE
    members = [("SCHEMA_SEQUENCE", "31\n")]
    members += [(f"mbdump/{name}", text) for name, text in (tables or core_tables()).items()] + list(extra)
    with tarfile.open(archive, "w:bz2") as tar: add(tar, members)
    data = archive.read_bytes()
    return archive, prepare.Snapshot("20261216-002147", len(data), hashlib.sha256(data).hexdigest())


def add(tar, members):
    for name, text in members:
        info = tarfile.TarInfo(name); info.size = len(text.encode())
        tar.addfile(info, io.BytesIO(text.encode()))


def table(header, rows):
    output = io.StringIO(newline="")
    csv.writer(output, lineterminator="\n").writerows([header, *rows])
    return output.getvalue()


def canonical_files():
    """The published layout, column order included."""
    data = ["id", "artist_credit_id", "artist_mbids", "artist_credit_name", "release_mbid", "release_name",
            "recording_mbid", "recording_name", "combined_lookup", "score"]
    return {
        "canonical_musicbrainz_data.csv": table(data, [
            [1, 1, "", 'Adele, "A"\nsecond line', rel(3), "25, deluxe", rec(1), "Hello", "adelehello", 5],
            [2, 2, "", "Nobody", rel(5), "x", rec(4), "Hello", "nobodyhello", 9],
        ]),
        "canonical_recording_redirect.csv": table(
            ["recording_mbid", "canonical_recording_mbid", "canonical_release_mbid"],
            [[rec(2), rec(1), rel(3)], [rec(3), rec(1), rel(3)], [rec(1), rec(1), rel(3)],
             [rec(99), rec(1), rel(3)]]),  # 1 -> 1 is no duplicate; 99 is newer than the core dump
        "canonical_release_redirect.csv": table(
            ["release_mbid", "canonical_release_mbid", "release_group_mbid"], [[rel(2), rel(4), rel(77)]]),
    }


def write_canonical(directory, files=None, *, notice="CC0 1.0 Universal\n", sidecar=True):
    root = ARCHIVE.removesuffix(".tar.zst")
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w") as tar:
        members = [(f"{root}/TIMESTAMP", "2026-12-17\n")]
        if notice is not None: members.append((f"{root}/COPYING", "Creative Commons Legal Code\n\n" + notice))
        add(tar, members + [(f"{root}/canonical/{name}", text) for name, text in (files or canonical_files()).items()])
    path = directory / ARCHIVE
    path.write_bytes(subprocess.run(["zstd", "-qc"], input=raw.getvalue(), stdout=subprocess.PIPE, check=True).stdout)
    if sidecar:  # exactly as published: the bare hash, without name or newline
        path.with_name(ARCHIVE + ".sha256").write_text(hashlib.sha256(path.read_bytes()).hexdigest())
    return path


def build(tmp_path, name="build", *, tables=None, **options):
    archive, snapshot = write_core(tmp_path, tables)
    report = build_catalog(archive, snapshot, tmp_path / name, source_commit=COMMIT, max_build_gib=1, reserve_gib=1, **options)
    return tmp_path / name / "catalog.sqlite3", report


def rows(database, columns):
    with sqlite3.connect(database) as db:
        return {row[0]: row[1:] for row in db.execute(f"SELECT recording_id,{columns} FROM tracks")}


# --- preparation -----------------------------------------------------------

@pytest.mark.parametrize("text", ["{h}", "{h}\n", "{H}\r\n", "{h}  {a}\n", "{h} *{a}\n", "{h}  ./{a}"])
def test_sha256_file_bare_or_named(text):
    value = "ab" * 32
    assert prepare.parse_sha256(text.format(h=value, H=value.upper(), a=ARCHIVE), ARCHIVE) == value


@pytest.mark.parametrize("text", ["", "abc", "a" * 63, "a" * 65, "a" * 64 + "  other.tar.zst", "a" * 64 + "\n" + "b" * 64,
                                  "<html>404</html>"])
def test_sha256_file_that_proves_nothing_is_refused(text):
    with pytest.raises(prepare.CatalogPreparationError): prepare.parse_sha256(text, ARCHIVE)


class Response(io.BytesIO):
    def __init__(self, content=b"", url=None, **headers):
        super().__init__(content); self.status, self.url = 200, url
        self.headers = {name.replace("_", "-"): value for name, value in headers.items()}
    def geturl(self): return self.url


def test_newest_canonical_dump_is_found_or_pinned_then_fetched(tmp_path, monkeypatch):
    data = b"canonical archive"; seen = []
    def answer(request, timeout):
        url = request.full_url; seen.append(url)
        assert "remanence" not in request.get_header("User-agent").lower()
        if url == prepare.CANONICAL_BASE:
            listing = "".join(f'<a href="{prepare.CANONICAL_PREFIX}{r}/">x</a>' for r in ("20261217-080003", REVISION, "20261201-080002"))
            return Response(listing.encode(), url)
        if url.endswith(".sha256"): return Response(hashlib.sha256(data).hexdigest().encode(), url)
        return Response(b"" if request.get_method() == "HEAD" else data, url, Content_Length=str(len(data)))
    monkeypatch.setattr(prepare.urllib.request, "urlopen", answer)
    assert prepare.discover_canonical().revision == "20261217-080003"
    pinned = prepare.discover_canonical(REVISION)
    archive = prepare.fetch(pinned, tmp_path, 100)
    assert archive == tmp_path / f"canonical-{REVISION}" / ARCHIVE and archive.read_bytes() == data
    # The fetched directory is enough for an offline build: its manifest has the hash.
    assert prepare.open_canonical_dump(archive.parent).snapshot == pinned
    assert all(url.startswith(prepare.CANONICAL_BASE) for url in seen)
    with pytest.raises(prepare.CatalogPreparationError): prepare.discover_canonical("../x")


def test_only_the_two_cc0_origins_are_reachable(monkeypatch):
    monkeypatch.setattr(prepare.urllib.request, "urlopen", lambda *a, **k: pytest.fail("request sent"))
    with pytest.raises(prepare.CatalogPreparationError): prepare.small_text("https://example.org/x", 10)
    monkeypatch.setattr(prepare.urllib.request, "urlopen", lambda *a, **k: Response(b"x", "https://example.org/x"))
    with pytest.raises(prepare.CatalogPreparationError, match="redirect"): prepare.small_text(prepare.CANONICAL_BASE, 10)


def test_preflight_counts_a_canonical_download(tmp_path):
    core = prepare.Snapshot("20261216-002147", 7 * prepare.GIB, "a" * 64)
    canonical = prepare.CanonicalSnapshot(REVISION, 3 * prepare.GIB, "b" * 64)
    budgets = dict(staging_gib=1, index_gib=1, rollback_gib=1, reserve_gib=1)
    assert prepare.preflight(core, tmp_path, canonical=canonical, **budgets)["required_bytes"] == 14 * prepare.GIB
    with pytest.raises(prepare.CatalogPreparationError, match="download budget"):
        prepare.preflight(core, tmp_path, canonical=canonical, max_download_gib=9, **budgets)


def test_local_archive_needs_a_matching_checksum(tmp_path):
    path = tmp_path / ARCHIVE; path.write_bytes(b"content")
    good = hashlib.sha256(b"content").hexdigest()
    with pytest.raises(prepare.CatalogPreparationError, match="no checksum"): prepare.open_canonical_dump(path)
    assert prepare.open_canonical_dump(path, sha256=good).revision == REVISION
    path.with_name(ARCHIVE + ".sha256").write_text(good)
    assert prepare.open_canonical_dump(tmp_path).report["verification"] == "SHA256_VERIFIED"
    path.write_bytes(b"changed")
    with pytest.raises(prepare.CatalogPreparationError, match="mismatch"): prepare.open_canonical_dump(path)
    other = tmp_path / "mbdump-cover-art-archive.tar.bz2"; other.write_bytes(b"content")
    with pytest.raises(prepare.CatalogPreparationError): prepare.open_canonical_dump(other, sha256=good)


# --- build -----------------------------------------------------------------

def test_ids_round_trip_and_popularity_orders_sensibly():
    assert mbid_text(mbid_blob(rec(1))) == rec(1) and mbid_text(None) is None
    assert mbid_blob("") is mbid_blob("zz") is mbid_blob("abcd") is None
    assert popularity(None, None, None, None, None) == 0
    assert popularity(4, 0, 0, 0, 0) == popularity(1, 1, 0, 0, 0) == 1  # four bootlegs, one album
    assert popularity(3, 3, 0, 0, 0) < popularity(3, 3, 2, 2, 0) < popularity(3, 3, 2, 2, 5)


@needs_zstd
def test_build_with_canonical_dump(tmp_path):
    database, report = build(tmp_path, canonical_dump=write_canonical(tmp_path))
    got = rows(database, "release_count,official_release_count,redirect_count,is_canonical,release_mbid,popularity_score")
    # Own releases (a release listing it twice counts once), duplicates counted apart.
    assert got[1] == (3, 2, 3, 1, rel(3), popularity(3, 2, 2, 2, 3))
    assert got[2] == (1, 1, 0, 0, rel(3), 1)  # a duplicate borrows the canonical release
    assert got[4] == (1, 0, 0, 1, rel(5), popularity(1, 0, 0, 0, 0))
    assert got[5] == (0, 0, 0, 0, None, 0)
    assert report["state"] == "READY" and report["canonical_dump"]["verification"] == "SHA256_VERIFIED"
    assert report["popularity"] == {"release_statistics": True, "popular_indexed": 2, "canonical_tracks": 2,
                                    "noncanonical_tracks": 3, "tracks_with_release_mbid": 4}
    with sqlite3.connect(database) as db:
        assert [r for r, in db.execute("SELECT recording_id FROM popular ORDER BY rank")] == [1, 4]
        assert db.execute("SELECT value FROM build_metadata WHERE key='canonical_snapshot'").fetchone() == (REVISION,)
        names = {name for name, in db.execute("SELECT name FROM sqlite_master")}
    assert not names & set(catalog_popularity._STAGING_TABLES) and "raw_recording" in names
    assert sorted(p.name for p in database.parent.iterdir()) == ["catalog.sqlite3", "manifest.json", "progress.json"]
    assert len(list(iter_documents(database))) == 5


def test_build_without_canonical_dump_uses_release_counts(tmp_path):
    database, report = build(tmp_path)
    got = rows(database, "release_count,official_release_count,redirect_count,is_canonical,release_mbid")
    assert got[1] == (3, 2, None, None, rel(2))  # oldest official one, not the older bootleg
    assert got[4] == (1, 0, None, None, rel(5))
    assert report["canonical_dump"] is None and report["popularity"]["release_statistics"]
    assert FullCatalogSearch(database).search("hello", 5)[0].artists == ("Adele",)


def test_build_from_extracted_directory_matches_archive_and_uses_release_redirects(tmp_path):
    files = canonical_files()
    files["canonical_musicbrainz_data.csv"] = "\n".join(
        line for line in files["canonical_musicbrainz_data.csv"].splitlines() if not line.startswith("2,"))
    files["canonical_recording_redirect.csv"] = files["canonical_recording_redirect.csv"].splitlines()[0] + "\n"
    directory = tmp_path / f"dump-{REVISION}" / "canonical"; directory.mkdir(parents=True)
    for name, text in files.items(): (directory / name).write_text(text)
    database, report = build(tmp_path, canonical_dump=directory.parent)
    got = rows(database, "is_canonical,release_mbid")
    assert got[1] == (1, rel(3)) and got[4] == (0, rel(5))
    assert got[2] == (0, rel(4))  # its own release 2, moved to that album's canonical release
    assert report["canonical_dump"]["verification"] == "EXTRACTED_DIRECTORY_NOT_HASHED"
    assert report["canonical_dump"]["revision"] == REVISION


def test_core_dump_without_release_tables_still_builds(tmp_path):
    tables = {name: text for name, text in core_tables().items() if name not in ("release", "medium", "track")}
    database, report = build(tmp_path, tables=tables)
    assert set(rows(database, "release_count,release_mbid,popularity_score").values()) == {(None, None, 0)}
    assert not report["popularity"]["release_statistics"] and len(FullCatalogSearch(database).search("hello", 5)) == 2
    partial = core_tables(); del partial["medium"]
    with pytest.raises(CatalogBuildError, match="missing required"): build(tmp_path, "partial", tables=partial)


def test_drop_raw_leaves_a_searchable_catalog_without_source_tables(tmp_path):
    database, _ = build(tmp_path, drop_raw=True)
    with sqlite3.connect(database) as db:
        names = {name for name, in db.execute("SELECT name FROM sqlite_master")}
        assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
    assert not {"raw_artist", "raw_credit", "raw_recording", "raw_isrc", "credit"} & names
    FullCatalogSearch(database).validate_ready()


def test_cover_art_dump_is_refused(tmp_path):
    archive, snapshot = write_core(tmp_path, extra=[("mbdump/cover_art_archive.cover_art", "1\n")])
    with pytest.raises(CatalogBuildError, match="not CC0"):
        build_catalog(archive, snapshot, tmp_path / "out", source_commit=COMMIT, max_build_gib=1, reserve_gib=1)


@needs_zstd
@pytest.mark.parametrize("problem", ["notice", "no_notice", "missing", "columns", "short_row", "empty", "duplicate_escape"])
def test_unusable_canonical_dump_never_becomes_ready(tmp_path, problem):
    files, options = canonical_files(), {}
    main = "canonical_musicbrainz_data.csv"
    if problem == "notice": options["notice"] = "Attribution-NonCommercial-ShareAlike 3.0\n"
    elif problem == "no_notice": options["notice"] = None
    elif problem == "missing": del files["canonical_recording_redirect.csv"]
    elif problem == "columns": files[main] = files[main].replace("release_mbid", "other", 1)
    elif problem == "short_row": files[main] += "3,1\n"
    elif problem == "empty": files[main] = files[main].splitlines()[0] + "\n"
    else: files["../" + main] = files[main]
    with pytest.raises(CanonicalDumpError): build(tmp_path, canonical_dump=write_canonical(tmp_path, files, **options))
    assert json.loads((tmp_path / "build" / "manifest.json").read_text())["state"] == "FAILED"
    assert not (tmp_path / "build" / "catalog.sqlite3").exists()


@needs_zstd
def test_wrong_canonical_hash_stops_before_building(tmp_path):
    path = write_canonical(tmp_path)
    with pytest.raises(prepare.CatalogPreparationError, match="mismatch"):
        build(tmp_path, canonical_dump=path, canonical_sha256="0" * 64)
    assert not (tmp_path / "build").exists()


@needs_zstd
def test_truncated_zstd_is_an_error_even_with_a_matching_hash(tmp_path):
    path = write_canonical(tmp_path, sidecar=False)
    path.write_bytes(path.read_bytes()[:-20])
    with pytest.raises(CanonicalDumpError):
        build(tmp_path, canonical_dump=path, canonical_sha256=hashlib.sha256(path.read_bytes()).hexdigest())


# --- command line ----------------------------------------------------------

def run(script, *args):
    return subprocess.run([sys.executable, SCRIPTS / script, *map(str, args)], capture_output=True, text=True)


@needs_zstd
def test_offline_commands_verify_and_build(tmp_path):
    dump = write_canonical(tmp_path)
    done = run("music_catalog_prepare.py", "verify-canonical", "--canonical-dump", dump)
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout)["revision"] == REVISION
    archive, snapshot = write_core(tmp_path)
    manifest = tmp_path / "snapshot-core.json"
    manifest.write_text(json.dumps({**snapshot.__dict__, "state": "DOWNLOAD_VERIFIED_NOT_CATALOG"}))
    done = run("music_catalog_build.py", "--archive", archive, "--snapshot-json", manifest, "--output-dir", tmp_path / "out",
               "--source-commit", COMMIT, "--max-build-gib", 1, "--reserve-gib", 1, "--canonical-dump", dump,
               "--drop-raw", "--execute")
    assert done.returncode == 0, done.stderr
    assert FullCatalogSearch(tmp_path / "out" / "catalog.sqlite3").search("hello", 5)[0].artists == ("Adele",)


@pytest.mark.parametrize("args,message", [
    (("plan",), "--work-dir, --staging-gib, --index-gib, --rollback-gib"),
    (("verify-canonical",), "requires --canonical-dump"),
    (("fetch", "--work-dir", "x", "--staging-gib", 1, "--index-gib", 1, "--rollback-gib", 1), "requires explicit --execute"),
    (("plan", "--canonical-revision", REVISION), "requires --with-canonical"),
])
def test_prepare_rejects_incomplete_commands(args, message):
    done = run("music_catalog_prepare.py", *args)
    assert done.returncode == 2 and message in done.stderr


# --- search over both schemas ----------------------------------------------

def many_hellos(tmp_path, monkeypatch, **options):
    """A one-word query matching far more than the pool; the famous song came last."""
    monkeypatch.setattr(full_catalog, "CANDIDATE_POOL", 300)  # above REACHABLE: totals stay whole
    tables = core_tables()
    last = 500
    tables["artist_credit_name"] += "".join(f"{n}\t0\t2\tNobody {n}\t\n" for n in range(10, last))
    tables["recording"] = "".join(f"{n}\t{rec(n)}\tHello\t{n}\t200000\n" for n in range(10, last))
    tables["recording"] += f"{last}\t{rec(last)}\tHello\t1\t200000\n"
    tables["track"] = "".join(f"{n}\t{uuid.uuid4()}\t{n}\t105\t1\t1\tx\t1\n" for n in range(10, last))
    tables["track"] += "".join(f"{last + r}\t{uuid.uuid4()}\t{last}\t{100 + r}\t1\t1\tx\t1\n" for r in RELEASES)
    return build(tmp_path, tables=tables, **options)[0]


def downgrade(database):
    """The live catalog's schema: same rows, none of the new columns or tables."""
    with sqlite3.connect(database) as db:
        for name in ("popular_fts", "popular"): db.execute(f"DROP TABLE {name}")
        for line in catalog_popularity.TRACK_COLUMNS_DDL.split(";"):
            if "ADD COLUMN" in line: db.execute(f"ALTER TABLE tracks DROP COLUMN {line.split('ADD COLUMN ')[1].split()[0]}")
    return database


def test_popular_song_beyond_the_pool_ranks_first_with_new_schema_only(tmp_path, monkeypatch):
    database = many_hellos(tmp_path, monkeypatch)
    search = FullCatalogSearch(database); search.validate_ready()
    hits, total = search.search_with_total("hello", 20)
    assert hits[0].artists == ("Adele",) and total == 491
    again = search.search("hello", 20, 20)
    assert not {hit.id for hit in hits} & {hit.id for hit in again}  # pages stay disjoint
    legacy = FullCatalogSearch(downgrade(database)); legacy.validate_ready()
    old_hits, old_total = legacy.search_with_total("hello", 20)
    assert old_total == total and old_hits[0].artists == ("Nobody 10",)


def test_columns_without_popular_index_are_enough_to_search(tmp_path, monkeypatch):
    database = many_hellos(tmp_path, monkeypatch)
    with sqlite3.connect(database) as db: db.execute("DROP TABLE popular_fts")
    assert len(FullCatalogSearch(database).search("hello", 20)) == 20
    assert FullCatalogSearch(database).search("hello adele", 5)[0].artists == ("Adele",)
