# Music catalog rebuild

Sources are CC0 1.0 only: the MusicBrainz core dump (`mbdump.tar.bz2`) and the
MusicBrainz canonical data dump (`musicbrainz-canonical-dump-*.tar.zst`).
`mbdump-cover-art-archive.tar.bz2` is CC BY-NC-SA and must never be used; the
builder refuses it.

The canonical dump needs the `zstd` command (or the `zstandard` package). Run
everything from `server/`.

## 1. Get the archives

Both from the network (`--canonical-revision 20261217-080002` pins a dump, else
the newest is taken):

    uv run python scripts/music_catalog_prepare.py fetch --work-dir ~/catalog \
      --staging-gib 25 --index-gib 15 --rollback-gib 1 --reserve-gib 5 \
      --with-canonical --execute

Or check a canonical dump that is already there, without any network:

    uv run python scripts/music_catalog_prepare.py verify-canonical \
      --canonical-dump PATH/musicbrainz-canonical-dump-20261217-080002.tar.zst

The hash comes from the `.sha256` beside the archive (bare hash or `sha256sum`
format), from the `snapshot.json` that `fetch` leaves, or from
`--canonical-sha256`. No hash, no build.

## 2. Build (offline)

    uv run python scripts/music_catalog_build.py \
      --archive ~/catalog/REVISION/mbdump.tar.bz2 \
      --snapshot-json ~/catalog/REVISION/snapshot.json \
      --canonical-dump PATH/musicbrainz-canonical-dump-20261217-080002.tar.zst \
      --output-dir ~/catalog/build-REVISION --source-commit "$(git rev-parse HEAD)" \
      --max-build-gib 40 --reserve-gib 5 --memory-mib 1024 --drop-raw --execute

- `--canonical-dump` also accepts a directory of extracted CSVs. The manifest
  then records that its contents were not hashed.
- Without it the build still works, ranking by release counts only.
- `--drop-raw` omits the source tables, so the file can be shipped as it is.
- SQLite sorts in the output directory, not in `/tmp`.

`manifest.json` reports the sources, row counts, invalid rows and how many tracks
got a canonical flag and a release id. Check it before activating the catalog.

## What the catalog gains

| Column in `tracks` | Meaning |
|---|---|
| `release_mbid` | canonical release; else the oldest official release, else the oldest |
| `release_count`, `official_release_count` | releases this recording is on |
| `redirect_count` | duplicate recordings that point to it |
| `is_canonical` | 1, 0, or NULL when built without the canonical dump |
| `popularity_score` | `log2(1 + official + other/4 + redirects)`, duplicates' releases included |

`popular` and `popular_fts` hold the million most popular recordings, numbered by
popularity. A broad query looks there first; otherwise a famous song with a late
id would never reach the ranked pool. Search detects all of this at runtime, and
older catalogs keep their previous behaviour.

The search API names `release_mbid` as `releaseMbid` only to clients that send
`X-Remanence-Music-Fields: release-mbid`: released clients refuse a page with an
unknown key. With it, a cover takes no lookup (`src/remanence/music/covers.py`).
