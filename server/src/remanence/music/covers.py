"""Song covers from the Cover Art Archive, found fast and kept for a while.

A postcard seals the stable ``archive.org`` address of its cover and the
recipient's device downloads it from there, so only Cover Art Archive images are
usable here: a picture from a shop's catalog (iTunes, Deezer) could not be sealed.

Where the release with the cover comes from, cheapest first:

1. the release id the catalog gave the client;
2. ListenBrainz, which knows for a recording a release that has a cover;
3. ListenBrainz again, for other recordings of the same song in our catalog;
4. MusicBrainz itself, which allows one request a second and is often busy.

Nothing about a request is logged, and no user is known here.
"""
from __future__ import annotations

import json
import re
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from http.cookiejar import DefaultCookiePolicy
from urllib.parse import urljoin, urlsplit

import requests

COVER_ART = "https://coverartarchive.org"
LISTENBRAINZ = "https://api.listenbrainz.org/1/metadata/recording/"
MUSICBRAINZ = "https://musicbrainz.org/ws/2/recording/"
ALLOWED_HOSTS = ("coverartarchive.org", "archive.org", "musicbrainz.org", "listenbrainz.org")
USER_AGENT = "Remanence/1.0 ( https://remanence.to )"  # MusicBrainz asks for a contact

THUMB = "front-500"
MAX_IMAGE_BYTES = 2 * 1024 * 1024  # a 500 px thumbnail is about 60 KB
MAX_JSON_BYTES = 1024 * 1024
MAX_URL_LENGTH = 512  # what a sealed postcard may carry
MAX_REDIRECTS = 4
MAX_RELEASE_GROUPS = 3
CONNECT_TIMEOUT = 2.0
READ_TIMEOUT = 4.0
LOOKUP_SECONDS = 2.0
JOB_SECONDS = 10.0  # may outlive the request that began it; the retry finds the answer

HIT_TTL = 24 * 3600.0
MISS_TTL = 600.0
FAILURE_TTL = 5.0
CACHE_ENTRIES = 2000
CACHE_BYTES = 48 * 1024 * 1024
WORKERS = 6
MAX_IN_FLIGHT = 32

_MBID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
_SIGNATURES = {
    "image/jpeg": lambda b: b.startswith(b"\xff\xd8\xff"),
    "image/png": lambda b: b.startswith(b"\x89PNG\r\n\x1a\n"),
    "image/webp": lambda b: b[:4] == b"RIFF" and b[8:12] == b"WEBP",
}


class CoverUnavailableError(RuntimeError):
    """No answer right now; asking again later may help."""


@dataclass(frozen=True, slots=True)
class Cover:
    url: str
    media_type: str
    data: bytes


def allowed_url(url: str) -> bool:
    """https on the default port of a known host, without credentials."""
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        return False
    host = (parts.hostname or "").lower()
    return (parts.scheme == "https" and port in (None, 443)
            and parts.username is None and parts.password is None
            and any(host == name or host.endswith("." + name) for name in ALLOWED_HOSTS))


def sealable_url(hops: list[str]) -> str | None:
    """The ``archive.org/download/`` hop: the only address that stays the same."""
    for url in hops:
        parts = urlsplit(url)
        if (parts.netloc == "archive.org" and parts.path.startswith("/download/")
                and not parts.query and not parts.fragment and len(url) <= MAX_URL_LENGTH):
            return url
    return None


class Upstream:
    """Bounded GETs. ``None`` is a definite no; trouble raises CoverUnavailableError."""

    def __init__(self, session: requests.Session | None = None):
        if session is None:
            session = requests.Session()
            session.trust_env = False
            session.cookies.set_policy(DefaultCookiePolicy(allowed_domains=[]))
        self._session = session

    def get(self, url: str, max_bytes: int, deadline: float,
            params: dict[str, str] | None = None) -> tuple[bytes, str, list[str]] | None:
        hops = [url]
        while True:
            # Every hop is checked before it is requested: a redirect decides nothing by itself.
            if not allowed_url(hops[-1]):
                return None
            left = deadline - time.monotonic()
            if left <= 0:
                raise CoverUnavailableError("out of time")
            try:
                with self._session.get(
                        hops[-1], params=params if len(hops) == 1 else None, stream=True, allow_redirects=False,
                        headers={"User-Agent": USER_AGENT},
                        timeout=(min(CONNECT_TIMEOUT, left), min(READ_TIMEOUT, left))) as response:
                    status = response.status_code
                    if status in (301, 302, 303, 307, 308):
                        if len(hops) > MAX_REDIRECTS:
                            return None
                        try:
                            hops.append(urljoin(hops[-1], response.headers.get("Location", "")))
                        except ValueError:
                            return None
                        continue
                    if status in (408, 429) or status >= 500:
                        raise CoverUnavailableError("upstream busy")
                    if status != 200:
                        return None
                    body = bytearray()
                    for chunk in response.iter_content(65536):
                        body += chunk
                        if len(body) > max_bytes:
                            return None
                        if time.monotonic() > deadline:
                            raise CoverUnavailableError("out of time")
                    media_type = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
                    return bytes(body), media_type, hops
            except requests.RequestException:
                raise CoverUnavailableError("upstream unreachable") from None


class CoverFinder:
    """One lookup through the sources above. Blocking; runs on the service's workers."""

    def __init__(self, upstream: Upstream, same_song: Callable[[str], list[str]] | None = None):
        self._upstream = upstream
        self._same_song = same_song
        self._musicbrainz_lock = threading.Lock()
        self._musicbrainz_next = 0.0

    def find(self, recording: str, release: str | None, deadline: float) -> Cover | None:
        tried: set[str] = set()
        trouble = False
        for source in (lambda: [f"release/{release}"] if release else [],
                       lambda: self._listenbrainz([recording], deadline),
                       lambda: self._listenbrainz(self._same_song(recording) if self._same_song else [], deadline),
                       lambda: self._musicbrainz(recording, deadline)):
            try:
                paths = source()
            except CoverUnavailableError:
                trouble = True
                continue
            for path in paths:
                if path in tried:
                    continue
                tried.add(path)
                try:
                    cover = self._image(path, deadline)
                except CoverUnavailableError:
                    trouble = True
                    continue
                if cover is not None:
                    return cover
        if trouble:
            raise CoverUnavailableError("no source answered")
        return None

    def _image(self, path: str, deadline: float) -> Cover | None:
        answer = self._upstream.get(f"{COVER_ART}/{path}/{THUMB}", MAX_IMAGE_BYTES, deadline)
        if answer is None:
            return None
        data, media_type, hops = answer
        url = sealable_url(hops)
        signature = _SIGNATURES.get(media_type)
        if url is None or signature is None or not signature(data):
            return None
        return Cover(url, media_type, data)

    def _json(self, url: str, params: dict[str, str], deadline: float) -> dict:
        answer = self._upstream.get(url, MAX_JSON_BYTES, min(deadline, time.monotonic() + LOOKUP_SECONDS), params)
        if answer is None:
            return {}
        try:
            body = json.loads(answer[0])
        except ValueError:
            raise CoverUnavailableError("unreadable answer") from None
        return body if isinstance(body, dict) else {}

    def _listenbrainz(self, recordings: list[str], deadline: float) -> list[str]:
        """Releases with a cover, in the order of ``recordings``."""
        if not recordings:
            return []
        body = self._json(LISTENBRAINZ, {"recording_mbids": ",".join(recordings), "inc": "release"}, deadline)
        releases = (_dig(body, recording, "release", "caa_release_mbid") for recording in recordings)
        found = dict.fromkeys(f"release/{r}" for r in releases if _is_mbid(r))
        return list(found)[:MAX_RELEASE_GROUPS]

    def _musicbrainz(self, recording: str, deadline: float) -> list[str]:
        """Release groups, earliest first: the order the apps use themselves."""
        with self._musicbrainz_lock:
            now = time.monotonic()
            turn = max(now, self._musicbrainz_next)
            if turn + 0.5 > deadline:
                raise CoverUnavailableError("no turn left")
            self._musicbrainz_next = turn + 1.0
        time.sleep(turn - now)
        body = self._json(MUSICBRAINZ + recording, {"inc": "releases+release-groups", "fmt": "json"}, deadline)
        releases = body.get("releases")
        groups = []
        for item in releases if isinstance(releases, list) else []:
            group, date = _dig(item, "release-group", "id"), _dig(item, "date")
            if _is_mbid(group):
                groups.append((date if isinstance(date, str) else "9999-99-99", group))
        return list(dict.fromkeys(f"release-group/{group}" for _, group in sorted(groups)))[:MAX_RELEASE_GROUPS]


def _dig(value: object, *keys: str) -> object:
    for key in keys:
        value = value.get(key) if isinstance(value, dict) else None
    return value


def _is_mbid(value: object) -> bool:
    return isinstance(value, str) and _MBID.fullmatch(value) is not None


class CoverService:
    """Shares one lookup between everybody asking for the same song, and remembers answers.

    A cover is kept for a day, "there is none" for minutes, and trouble only for
    seconds, so that a hiccup upstream does not cost a song its cover.
    """

    def __init__(self, find: Callable[[str, str | None, float], Cover | None], *,
                 clock: Callable[[], float] = time.monotonic):
        self._find = find
        self._clock = clock
        self._lock = threading.Lock()
        self._running: dict[tuple[str, str | None], Future] = {}
        # key -> (expires, answer); the least recently used go first.
        self._kept: OrderedDict[tuple[str, str | None], tuple[float, Cover | CoverUnavailableError | None]] = OrderedDict()
        self._bytes = 0
        self._workers = ThreadPoolExecutor(WORKERS, thread_name_prefix="cover")

    def request(self, recording: str, release: str | None) -> Future:
        """A future with the cover, or None; it raises CoverUnavailableError on trouble."""
        key = (recording, release)
        with self._lock:
            kept = self._kept.get(key)
            if kept is not None and kept[0] > self._clock():
                self._kept.move_to_end(key)
                done: Future = Future()
                if isinstance(kept[1], CoverUnavailableError):
                    done.set_exception(CoverUnavailableError("failed a moment ago"))
                else:
                    done.set_result(kept[1])
                return done
            running = self._running.get(key)
            if running is not None:
                return running
            if len(self._running) >= MAX_IN_FLIGHT:
                raise CoverUnavailableError("too many lookups")
            future = self._workers.submit(self._work, key, time.monotonic() + JOB_SECONDS)
            self._running[key] = future
            return future

    def _work(self, key: tuple[str, str | None], deadline: float) -> Cover | None:
        answer: Cover | CoverUnavailableError | None = CoverUnavailableError("lookup failed")
        try:
            answer = self._find(*key, deadline)
        except CoverUnavailableError as error:
            answer = error
        finally:
            with self._lock:
                self._running.pop(key, None)
                self._keep(key, answer)
        if isinstance(answer, CoverUnavailableError):
            raise answer
        return answer

    def _keep(self, key: tuple[str, str | None], answer: Cover | CoverUnavailableError | None) -> None:
        ttl = HIT_TTL if isinstance(answer, Cover) else MISS_TTL if answer is None else FAILURE_TTL
        self._forget(key)
        self._kept[key] = (self._clock() + ttl, answer)
        self._bytes += _size(answer)
        while len(self._kept) > CACHE_ENTRIES or self._bytes > CACHE_BYTES:
            self._forget(next(iter(self._kept)))

    def _forget(self, key: tuple[str, str | None]) -> None:
        old = self._kept.pop(key, None)
        if old is not None:
            self._bytes -= _size(old[1])

    def close(self) -> None:
        self._workers.shutdown(wait=False, cancel_futures=True)


def _size(answer: object) -> int:
    return len(answer.data) if isinstance(answer, Cover) else 0


def build_cover_service(search: object) -> CoverService:
    """The live service; ``search`` lends its catalog when it can name other takes of a song."""
    return CoverService(CoverFinder(Upstream(), getattr(search, "same_song_recordings", None)).find)
