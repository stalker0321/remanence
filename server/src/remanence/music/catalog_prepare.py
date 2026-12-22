"""Bounded snapshot discovery/preflight/download, NOT a full catalog builder.

Only two CC0 archives are ever downloaded: the MusicBrainz core dump and, on
request, the MusicBrainz canonical data dump. The cover-art dump is
non-commercial (CC BY-NC-SA) and must never be added here. No extraction,
production DB write, active-index switch, archive deletion or scheduler is
performed here; ``catalog_build`` is the separate disk-backed builder.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import urllib.request
from contextlib import contextmanager
from dataclasses import asdict, dataclass
from pathlib import Path

BASE = "https://ftp.musicbrainz.org/pub/musicbrainz/data/fullexport/"
ARCHIVE = "mbdump.tar.bz2"
CANONICAL_BASE = "https://data.metabrainz.org/pub/musicbrainz/canonical_data/"
CANONICAL_PREFIX = "musicbrainz-canonical-dump-"
# The only origins this module talks to, with the agent string sent to each.
SOURCES = {BASE: "Remanence-Catalog-Preparation/1", CANONICAL_BASE: "Music-Catalog-Preparation/1"}
GIB = 1024 ** 3
SNAPSHOT = re.compile(r"[0-9]{8}-[0-9]{6}")
SHA256 = re.compile(r"[0-9a-f]{64}")
CANONICAL_ARCHIVE = re.compile(re.escape(CANONICAL_PREFIX) + r"([0-9]{8}-[0-9]{6})\.tar\.zst")


class CatalogPreparationError(RuntimeError):
    pass


@dataclass(frozen=True)
class Snapshot:
    revision: str
    archive_bytes: int
    sha256: str

    def __post_init__(self):
        if not SNAPSHOT.fullmatch(self.revision) or self.archive_bytes <= 0 or not re.fullmatch(r"[0-9a-f]{64}", self.sha256):
            raise CatalogPreparationError("invalid snapshot metadata")

    @property
    def archive(self): return ARCHIVE

    @property
    def directory(self): return self.revision

    @property
    def url(self):
        return f"{BASE}{self.revision}/{ARCHIVE}"


@dataclass(frozen=True)
class CanonicalSnapshot(Snapshot):
    """One MusicBrainz canonical data dump; its dates differ from the core dump's."""

    @property
    def archive(self): return f"{CANONICAL_PREFIX}{self.revision}.tar.zst"

    @property
    def directory(self): return f"canonical-{self.revision}"

    @property
    def url(self):
        return f"{CANONICAL_BASE}{CANONICAL_PREFIX}{self.revision}/{self.archive}"


def source_base(url: str) -> str:
    for base in SOURCES:
        if url.startswith(base): return base
    raise CatalogPreparationError("not an allowed CC0 source")


def open_official(request):
    base = source_base(request.full_url)
    response = urllib.request.urlopen(request, timeout=30)
    # Redirects may not move metadata or download to another origin/path.
    if not response.geturl().startswith(base):
        response.close(); raise CatalogPreparationError("unexpected snapshot redirect")
    return response


def small_text(url: str, limit: int):
    with open_official(urllib.request.Request(url, headers={"User-Agent": SOURCES[source_base(url)]})) as response:
        data = response.read(limit + 1)
    if len(data) > limit: raise CatalogPreparationError("metadata exceeds budget")
    return data.decode("utf-8", errors="strict")


def discover(revision: str | None = None) -> Snapshot:
    revision = revision or small_text(BASE + "LATEST", 64).strip()
    if not SNAPSHOT.fullmatch(revision): raise CatalogPreparationError("invalid snapshot revision")
    checksums = small_text(f"{BASE}{revision}/SHA256SUMS", 16384)
    matches = []
    for line in checksums.splitlines():
        match = re.fullmatch(r"([0-9a-f]{64})\s+\*?(\S+)", line)
        if match and match[2] == ARCHIVE: matches.append(match[1])
    if len(matches) != 1: raise CatalogPreparationError("missing or duplicate core checksum")
    with open_official(urllib.request.Request(f"{BASE}{revision}/{ARCHIVE}", method="HEAD")) as response:
        size = int(response.headers.get("Content-Length", "0"))
    return Snapshot(revision, size, matches[0])


def parse_sha256(text: str, archive: str) -> str:
    """The hash in a ``.sha256`` file: bare, as MetaBrainz publishes, or ``sha256sum`` style."""
    match = re.fullmatch(r"([0-9a-fA-F]{64})(?:\s+\*?(\S+))?", text.strip())
    if not match or match[2] not in (None, archive, f"./{archive}"):
        raise CatalogPreparationError("invalid sha256 file")
    return match[1].lower()


def discover_canonical(revision: str | None = None) -> CanonicalSnapshot:
    """The requested canonical dump, or the newest one listed."""
    if revision is None:
        # There is no LATEST file. Several dumps may share a day; names sort by time.
        listed = re.findall(re.escape(CANONICAL_PREFIX) + r"([0-9]{8}-[0-9]{6})/", small_text(CANONICAL_BASE, 262144))
        if not listed: raise CatalogPreparationError("no canonical dump listed")
        revision = max(listed)
    if not SNAPSHOT.fullmatch(revision): raise CatalogPreparationError("invalid canonical revision")
    # Placeholder size/hash: only the validated names and URL are needed yet.
    draft = CanonicalSnapshot(revision, 1, "0" * 64)
    sha256 = parse_sha256(small_text(draft.url + ".sha256", 1024), draft.archive)
    headers = {"User-Agent": SOURCES[CANONICAL_BASE]}
    with open_official(urllib.request.Request(draft.url, method="HEAD", headers=headers)) as response:
        size = int(response.headers.get("Content-Length", "0"))
    return CanonicalSnapshot(revision, size, sha256)


@dataclass(frozen=True)
class CanonicalDump:
    """A local canonical dump: a verified archive, or a directory of extracted CSVs."""

    path: Path
    revision: str | None
    snapshot: CanonicalSnapshot | None

    @property
    def report(self) -> dict:
        return {"path": str(self.path), "revision": self.revision,
                "archive_bytes": self.snapshot.archive_bytes if self.snapshot else None,
                "sha256": self.snapshot.sha256 if self.snapshot else None,
                "verification": "SHA256_VERIFIED" if self.snapshot else "EXTRACTED_DIRECTORY_NOT_HASHED"}


def _expected_sha256(archive: Path) -> str:
    sidecar = archive.with_name(archive.name + ".sha256")
    if sidecar.is_file():
        if sidecar.stat().st_size > 1024: raise CatalogPreparationError("invalid sha256 file")
        return parse_sha256(sidecar.read_text(encoding="utf-8"), archive.name)
    manifest = archive.with_name("snapshot.json")  # left by ``fetch``
    if manifest.is_file():
        metadata = json.loads(manifest.read_text(encoding="utf-8"))
        if metadata.get("archive") == archive.name and SHA256.fullmatch(str(metadata.get("sha256"))):
            return metadata["sha256"]
    raise CatalogPreparationError(f"no checksum for {archive.name}: put its .sha256 beside it or pass the hash explicitly")


def open_canonical_dump(path: Path, *, sha256: str | None = None) -> CanonicalDump:
    """Check a local dump without any network access.

    ``path`` is the ``.tar.zst``, a directory holding exactly one such archive,
    or a directory of extracted CSVs (which no published checksum covers).
    """
    path = path.resolve()
    if path.is_dir():
        archives = [p for p in path.iterdir() if CANONICAL_ARCHIVE.fullmatch(p.name)]
        if len(archives) > 1: raise CatalogPreparationError("several canonical archives; name one")
        if not archives:
            if sha256 is not None: raise CatalogPreparationError("a checksum applies to an archive, not a directory")
            if not any(path.rglob("canonical_musicbrainz_data.csv")):
                raise CatalogPreparationError("directory holds no canonical dump")
            named = re.search(r"[0-9]{8}-[0-9]{6}", path.name)
            return CanonicalDump(path, named[0] if named else None, None)
        path = archives[0]
    named = CANONICAL_ARCHIVE.fullmatch(path.name)
    if not named or not path.is_file(): raise CatalogPreparationError("not a canonical dump archive")
    if sha256 is not None and not SHA256.fullmatch(sha256): raise CatalogPreparationError("invalid sha256")
    expected = sha256 or _expected_sha256(path)
    if digest(path) != expected: raise CatalogPreparationError("canonical archive hash mismatch")
    return CanonicalDump(path, named[1], CanonicalSnapshot(named[1], path.stat().st_size, expected))


def preflight(snapshot: Snapshot, work_dir: Path, *, staging_gib: int, index_gib: int,
              rollback_gib: int, reserve_gib: int = 10, max_download_gib: int = 12,
              canonical: CanonicalSnapshot | None = None) -> dict:
    """``canonical`` is a dump still to be downloaded; a local one needs no space."""
    values = (staging_gib, index_gib, rollback_gib, reserve_gib, max_download_gib)
    if any(type(v) is not int or v <= 0 for v in values): raise CatalogPreparationError("explicit positive disk budgets required")
    download_bytes = snapshot.archive_bytes + (canonical.archive_bytes if canonical else 0)
    if download_bytes > max_download_gib * GIB: raise CatalogPreparationError("archives exceed download budget")
    target = work_dir.resolve()
    if target == Path(target.anchor): raise CatalogPreparationError("choose a dedicated catalog directory")
    existing = target
    while not existing.exists(): existing = existing.parent
    free = shutil.disk_usage(existing).free
    # Conservative: do not subtract partial/cache data or assume compression ratios.
    required = download_bytes + (staging_gib + index_gib + rollback_gib + reserve_gib) * GIB
    return {"schema": "REMANENCE-CATALOG-PREFLIGHT-V1", "snapshot": asdict(snapshot),
            "canonical_snapshot": asdict(canonical) if canonical else None,
            "work_dir": str(target), "free_bytes": free, "required_bytes": required,
            "disk_admitted": free >= required, "catalog_build_implemented": False,
            "checksum_authentication": "SHA256_OVER_OFFICIAL_HTTPS_NOT_GPG",
            "budgets_gib": dict(staging=staging_gib, index=index_gib, rollback=rollback_gib, reserve=reserve_gib)}


def digest(path: Path) -> str:
    result = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""): result.update(chunk)
    return result.hexdigest()


@contextmanager
def job_lock(work_dir: Path):
    work_dir.mkdir(parents=True, exist_ok=True)
    path = work_dir / ".catalog-prepare.lock"
    try: fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError: raise CatalogPreparationError("preparation is locked; inspect the previous process before clearing its lock") from None
    try:
        os.write(fd, str(os.getpid()).encode()); os.close(fd)
        yield
    finally:
        # Only the exact lock this invocation exclusively created is removed.
        path.unlink()


def fetch(snapshot: Snapshot, work_dir: Path, max_bytes: int) -> Path:
    if snapshot.archive_bytes > max_bytes: raise CatalogPreparationError("download budget exceeded")
    with job_lock(work_dir):
        directory = work_dir / snapshot.directory
        directory.mkdir(exist_ok=True)
        destination = directory / snapshot.archive
        if destination.exists():
            if destination.stat().st_size == snapshot.archive_bytes and digest(destination) == snapshot.sha256:
                return destination
            raise CatalogPreparationError("existing archive does not match; retained without overwrite")
        partial = directory / (snapshot.archive + ".part")
        offset = partial.stat().st_size if partial.exists() else 0
        if offset > snapshot.archive_bytes: raise CatalogPreparationError("partial archive exceeds snapshot size")
        if offset < snapshot.archive_bytes:
            headers = {"User-Agent": SOURCES[source_base(snapshot.url)], "Accept-Encoding": "identity"}
            if offset: headers["Range"] = f"bytes={offset}-"
            with open_official(urllib.request.Request(snapshot.url, headers=headers)) as response:
                if offset:
                    expected = f"bytes {offset}-{snapshot.archive_bytes - 1}/{snapshot.archive_bytes}"
                    if response.status != 206 or response.headers.get("Content-Range") != expected:
                        raise CatalogPreparationError("server did not honor exact resume range; partial retained")
                elif response.status != 200:
                    raise CatalogPreparationError("unexpected download response")
                if response.headers.get("Content-Encoding", "identity") != "identity":
                    raise CatalogPreparationError("encoded download refused")
                with partial.open("ab" if partial.exists() else "xb") as output:
                    size = offset
                    while chunk := response.read(min(1024 * 1024, snapshot.archive_bytes - size + 1)):
                        size += len(chunk)
                        if size > snapshot.archive_bytes or size > max_bytes: raise CatalogPreparationError("download exceeds declared size")
                        output.write(chunk)
                    output.flush(); os.fsync(output.fileno())
        if partial.stat().st_size != snapshot.archive_bytes or digest(partial) != snapshot.sha256:
            raise CatalogPreparationError("archive integrity failed; partial retained for diagnosis")
        partial.replace(destination)
        manifest = directory / "snapshot.json"
        temp = directory / "snapshot.json.tmp"
        with temp.open("w", encoding="utf-8") as output:
            json.dump({"schema": "REMANENCE-CATALOG-DOWNLOAD-V1", **asdict(snapshot), "archive": snapshot.archive, "state": "DOWNLOAD_VERIFIED_NOT_CATALOG"}, output)
            output.flush(); os.fsync(output.fileno())
        temp.replace(manifest)
        return destination
