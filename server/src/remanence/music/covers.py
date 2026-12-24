"""Where a song's cover lies in the Cover Art Archive. Addresses only, never images.

The covers are other people's work, so no image byte passes through this server:
it asks the archive with ``HEAD`` whether a cover is there, remembers the address,
and the apps download the image from ``archive.org`` themselves. ``GET`` goes to the
metadata services alone (see ``Upstream``).

A postcard seals the stable ``archive.org`` address of its cover, so only Cover Art
Archive images are usable: a picture from a shop's catalog (iTunes, Deezer) could
not be sealed.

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
from http.cookiejar import DefaultCookiePolicy
from urllib.parse import urljoin, urlsplit

import requests

COVER_ART = "https://coverartarchive.org"
LISTENBRAINZ = "https://api.listenbrainz.org/1/metadata/recording/"
MUSICBRAINZ = "https://musicbrainz.org/ws/2/recording/"
# Disjoint on purpose: what is read with GET can never be a host that serves images.
IMAGE_HOSTS = ("coverartarchive.org", "archive.org")  # HEAD only
JSON_HOSTS = ("musicbrainz.org", "listenbrainz.org")
USER_AGENT = "Remanence/1.0 ( https://remanence.to )"  # MusicBrainz asks for a contact

THUMB = "front-500"
IMAGE_TYPES = frozenset({"image/jpeg", "image/png", "image/webp"})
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
CACHE_ENTRIES = 10_000  # an address and its key: under 1 KB each
WORKERS = 6
MAX_IN_FLIGHT = 32

_MBID = re.compile(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
# urlsplit and the HTTP client part ways on unusual authorities: for `https://evil.com\.archive.org/`
# the first sees a subdomain of archive.org, the second connects to evil.com. Only plain names pass,
# matched in the address as it came, since urlsplit silently drops tabs and line ends.
_ADDRESS = re.compile(
    r"https://((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})(?::443)?(?:[/?#]|\Z)", re.IGNORECASE | re.ASCII)


class CoverUnavailableError(RuntimeError):
    """No answer right now; asking again later may help."""


def allowed_url(url: str, hosts: tuple[str, ...]) -> bool:
    """https on the default port of one of ``hosts``, without credentials."""
    address = _ADDRESS.match(url)
    if address is None:
        return False
    host = address[1].lower()
    return any(host == name or host.endswith("." + name) for name in hosts)


def sealable_url(hops: list[str]) -> str | None:
    """The ``archive.org/download/`` hop: the only address that stays the same."""
    for url in hops:
        parts = urlsplit(url)
        if (parts.netloc == "archive.org" and parts.path.startswith("/download/")
                and not parts.query and not parts.fragment and len(url) <= MAX_URL_LENGTH):
            return url
    return None


class Upstream:
    """Bounded requests: ``GET`` for metadata, ``HEAD`` for images.

    ``None`` is a definite no; trouble raises CoverUnavailableError.
    """

    def __init__(self, session: requests.Session | None = None):
        if session is None:
            session = requests.Session()
            session.trust_env = False
            session.cookies.set_policy(DefaultCookiePolicy(allowed_domains=[]))
        self._session = session

    def json(self, url: str, deadline: float, params: dict[str, str]) -> bytes | None:
        """The body of a metadata answer."""
        def read(response: requests.Response) -> bytes | None:
            body = bytearray()
            for chunk in response.iter_content(65536):
                body += chunk
                if len(body) > MAX_JSON_BYTES:
                    return None
                if time.monotonic() > deadline:
                    raise CoverUnavailableError("out of time")
            return bytes(body)

        return self._follow("GET", url, JSON_HOSTS, deadline, lambda response, _: read(response), params)

    def locate(self, url: str, deadline: float) -> str | None:
        """The stable address of the image behind ``url``, which is not downloaded."""
        def address(response: requests.Response, hops: list[str]) -> str | None:
            stable = sealable_url(hops)
            if response.status_code != 200:
                # This server does not do HEAD. The Cover Art Archive sent us here because it
                # lists the cover, so its word stands; without an address nothing is known.
                if stable is None:
                    raise CoverUnavailableError("HEAD refused")
                return stable
            media_type = response.headers.get("Content-Type", "").split(";")[0].strip().lower()
            return stable if media_type in IMAGE_TYPES else None

        return self._follow("HEAD", url, IMAGE_HOSTS, deadline, address)

    def _follow[T](self, method: str, url: str, hosts: tuple[str, ...], deadline: float,
                   read: Callable[[requests.Response, list[str]], T | None],
                   params: dict[str, str] | None = None) -> T | None:
        hops = [url]
        while True:
            # Every hop is checked before it is requested: a redirect decides nothing by itself.
            if not allowed_url(hops[-1], hosts):
                return None
            left = deadline - time.monotonic()
            if left <= 0:
                raise CoverUnavailableError("out of time")
            try:
                with self._session.request(
                        method, hops[-1], params=params if len(hops) == 1 else None, stream=True, allow_redirects=False,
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
                    if status == 200 or (method == "HEAD" and status in (405, 501)):
                        return read(response, hops)
                    if status in (408, 429) or status >= 500:
                        raise CoverUnavailableError("upstream busy")
                    return None
            except requests.RequestException:
                raise CoverUnavailableError("upstream unreachable") from None


class CoverFinder:
    """One lookup through the sources above. Blocking; runs on the service's workers."""

    def __init__(self, upstream: Upstream, same_song: Callable[[str], list[str]] | None = None):
        self._upstream = upstream
        self._same_song = same_song
        self._musicbrainz_lock = threading.Lock()
        self._musicbrainz_next = 0.0

    def find(self, recording: str, release: str | None, deadline: float) -> str | None:
        """The address of the song's cover."""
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
                    url = self._upstream.locate(f"{COVER_ART}/{path}/{THUMB}", deadline)
                except CoverUnavailableError:
                    trouble = True
                    continue
                if url is not None:
                    return url
        if trouble:
            raise CoverUnavailableError("no source answered")
        return None

    def _json(self, url: str, params: dict[str, str], deadline: float) -> dict:
        answer = self._upstream.json(url, min(deadline, time.monotonic() + LOOKUP_SECONDS), params)
        if answer is None:
            return {}
        try:
            body = json.loads(answer)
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

    An address is kept for a day, "there is none" for minutes, and trouble only for
    seconds, so that a hiccup upstream does not cost a song its cover.
    """

    def __init__(self, find: Callable[[str, str | None, float], str | None], *,
                 clock: Callable[[], float] = time.monotonic):
        self._find = find
        self._clock = clock
        self._lock = threading.Lock()
        self._running: dict[tuple[str, str | None], Future] = {}
        # key -> (expires, answer); the least recently used go first.
        self._kept: OrderedDict[tuple[str, str | None], tuple[float, str | CoverUnavailableError | None]] = OrderedDict()
        self._workers = ThreadPoolExecutor(WORKERS, thread_name_prefix="cover")

    def request(self, recording: str, release: str | None) -> Future:
        """A future with the address, or None; it raises CoverUnavailableError on trouble."""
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

    def _work(self, key: tuple[str, str | None], deadline: float) -> str | None:
        answer: str | CoverUnavailableError | None = CoverUnavailableError("lookup failed")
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

    def _keep(self, key: tuple[str, str | None], answer: str | CoverUnavailableError | None) -> None:
        ttl = HIT_TTL if isinstance(answer, str) else MISS_TTL if answer is None else FAILURE_TTL
        self._kept[key] = (self._clock() + ttl, answer)
        self._kept.move_to_end(key)
        while len(self._kept) > CACHE_ENTRIES:
            self._kept.popitem(last=False)

    def close(self) -> None:
        self._workers.shutdown(wait=False, cancel_futures=True)


def build_cover_service(search: object) -> CoverService:
    """The live service; ``search`` lends its catalog when it can name other takes of a song."""
    return CoverService(CoverFinder(Upstream(), getattr(search, "same_song_recordings", None)).find)
