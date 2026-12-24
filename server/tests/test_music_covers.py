"""Cover lookup: sources, upstream safety, cache and route. No network anywhere."""
from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid

import pytest
import requests
from fastapi.testclient import TestClient

from remanence.api.dependencies import AuthenticatedPrincipal, get_authenticated_principal, get_db_session
from remanence.api.music import FIELDS_HEADER, reset_music_search_rate_limiter
from remanence.main import create_app
from remanence.music import covers
from remanence.music.catalog_build import DDL
from remanence.music.covers import CoverFinder, CoverService, CoverUnavailableError, Upstream, allowed_url
from remanence.music.ingestion.identity import track_id_for_recording
from remanence.music.search.full_catalog import FullCatalogSearch
from remanence.settings import AppMode, Settings

CAA, ARCHIVE, NODE = "https://coverartarchive.org", "https://archive.org/download/mbid-x/x_thumb500.jpg", \
    "https://ia800.us.archive.org/1/items/mbid-x/x_thumb500.jpg"


def mbid(n): return str(uuid.UUID(int=n))


RECORDING, RELEASE, OTHER = mbid(1), mbid(2), mbid(3)


class Response:
    def __init__(self, status=200, body=b"", **headers):
        self.status_code, self._body = status, body
        self.headers = {name.replace("_", "-"): value for name, value in headers.items()}

    def __enter__(self): return self
    def __exit__(self, *_): pass
    def iter_content(self, size):
        assert self._body is not None, "an image was read"
        return (self._body[i:i + size] for i in range(0, len(self._body), size))


class Session:
    """Answers by URL; anything unknown is a 404. Keeps what was asked. Images may only be asked for with HEAD."""

    def __init__(self, answers): self.answers, self.asked = answers, []

    def request(self, method, url, *, params, allow_redirects, headers, timeout, stream):
        assert allow_redirects is False and stream is True and all(0 < t <= 4 for t in timeout)
        assert headers["User-Agent"].startswith("Remanence/")
        assert method == ("GET" if url.startswith((covers.LISTENBRAINZ, covers.MUSICBRAINZ)) else "HEAD"), url
        self.asked.append((url, params))
        answer = self.answers.get(url, Response(404))
        if isinstance(answer, Exception): raise answer
        return answer


def image(path, final=None):
    return {f"{CAA}/{path}/front-500": Response(307, Location=ARCHIVE), ARCHIVE: Response(302, Location=NODE),
            NODE: final or Response(200, None, Content_Type="image/jpeg")}


def listenbrainz(**known):
    return Response(200, json.dumps({mbid(int(k[1:])): {"release": {"caa_release_mbid": v}} for k, v in known.items()}).encode())


def find(answers, release=None, same_song=None, seconds=5):
    session = Session(answers)
    finder = CoverFinder(Upstream(session), same_song)
    try:
        return finder.find(RECORDING, release, time.monotonic() + seconds), session.asked
    except CoverUnavailableError:
        return "trouble", session.asked


def test_known_release_needs_no_lookup():
    url, asked = find(image(f"release/{RELEASE}"), RELEASE)
    assert url == ARCHIVE  # the stable address, not the node's
    assert [url for url, _ in asked] == [f"{CAA}/release/{RELEASE}/front-500", ARCHIVE, NODE]


def test_without_a_release_listenbrainz_names_one():
    url, asked = find(image(f"release/{OTHER}") | {covers.LISTENBRAINZ: listenbrainz(r1=OTHER)})
    assert url == ARCHIVE
    assert asked[0] == (covers.LISTENBRAINZ, {"recording_mbids": RECORDING, "inc": "release"})


def test_coverless_release_falls_through_to_another():
    url, _ = find(image(f"release/{OTHER}") | {covers.LISTENBRAINZ: listenbrainz(r1=OTHER)}, RELEASE)
    assert url == ARCHIVE


def test_other_takes_of_the_song_lend_their_cover():
    url, asked = find(image(f"release/{OTHER}") | {covers.LISTENBRAINZ: listenbrainz(r8=OTHER)}, None, lambda _: [mbid(7), mbid(8)])
    assert url == ARCHIVE
    assert asked[1][1]["recording_mbids"] == f"{mbid(7)},{mbid(8)}"


def test_musicbrainz_is_last_and_earliest_group_first():
    groups = {"releases": [{"date": "1999", "release-group": {"id": mbid(5)}}, {"release-group": {"id": mbid(6)}},
                           {"date": "1975", "release-group": {"id": OTHER}}, {"release-group": None}, "junk"]}
    url, asked = find(image(f"release-group/{OTHER}") | {
        covers.MUSICBRAINZ + RECORDING: Response(200, json.dumps(groups).encode())})
    assert url == ARCHIVE
    assert [url for url, _ in asked][:3] == [covers.LISTENBRAINZ, covers.MUSICBRAINZ + RECORDING,
                                             f"{CAA}/release-group/{OTHER}/front-500"]


def test_no_cover_and_trouble_are_different_answers():
    assert find({}, RELEASE)[0] is None
    busy = {covers.MUSICBRAINZ + RECORDING: Response(503)}
    assert find(busy, RELEASE)[0] == "trouble"
    assert find({f"{CAA}/release/{RELEASE}/front-500": requests.ConnectionError()}, RELEASE)[0] == "trouble"
    # Trouble with one source does not stop the next one.
    assert find(image(f"release/{OTHER}") | {covers.LISTENBRAINZ: listenbrainz(r1=OTHER),
                                             f"{CAA}/release/{RELEASE}/front-500": Response(500)}, RELEASE)[0] == ARCHIVE


def test_musicbrainz_gets_one_request_a_second():
    finder = CoverFinder(Upstream(Session({})))
    finder._musicbrainz(RECORDING, time.monotonic() + 5)
    with pytest.raises(CoverUnavailableError):  # its turn would come too late
        finder._musicbrainz(RECORDING, time.monotonic() + 1)


@pytest.mark.parametrize("final,expected", [
    (Response(200, None, Content_Type="text/html"), None),
    (Response(200, None), None),
    (Response(404), None),  # listed, but the file is gone
    (Response(405), ARCHIVE),  # a node without HEAD: the archive's own redirect vouches for the cover
    (Response(503), "trouble"),
])
def test_the_last_hop_confirms_the_image_without_sending_it(final, expected):
    assert find(image(f"release/{RELEASE}", final), RELEASE)[0] == expected


def test_a_refused_head_without_an_address_is_not_an_absence():
    assert find({f"{CAA}/release/{RELEASE}/front-500": Response(405)}, RELEASE)[0] == "trouble"


def test_metadata_cannot_redirect_a_get_to_an_image():
    url, asked = find({covers.LISTENBRAINZ: Response(302, Location=ARCHIVE), covers.MUSICBRAINZ + RECORDING: Response(302, Location=NODE)})
    assert url is None and not {ARCHIVE, NODE} & {u for u, _ in asked}
    assert not set(covers.IMAGE_HOSTS) & set(covers.JSON_HOSTS)


@pytest.mark.parametrize("url", [
    "http://archive.org/x", "https://127.0.0.1/x", "https://archive.org.evil.test/x", "https://evilarchive.org/x",
    "https://archive.org:8443/x", "https://user@archive.org/x", "https://archive.org@evil.test/x", "file:///etc/passwd", "https://[",
    # urlsplit reads these as subdomains of archive.org, the HTTP client need not.
    "https://evil.test\\.archive.org/x", "https://evil.test%2f.archive.org/x", "https://evil.test;.archive.org/x",
    "https://evil.test\t.archive.org/x", "https://evil.test\n.archive.org/x", "https://evil.test\\@archive.org/x",
])
def test_redirects_cannot_leave_the_known_hosts(url):
    assert not allowed_url(url, covers.IMAGE_HOSTS)
    found, asked = find({f"{CAA}/release/{RELEASE}/front-500": Response(307, Location=url)}, RELEASE)
    assert found is None and url not in [u for u, _ in asked]


@pytest.mark.parametrize("url", [
    "https://archive.org/x", "https://ia800100.us.archive.org/x?y=1", "https://Archive.org:443/x", "https://archive.org",
])
def test_plain_addresses_of_the_known_hosts_pass(url):
    assert allowed_url(url, covers.IMAGE_HOSTS)


def test_redirect_loop_and_unsealable_address_end():
    first = f"{CAA}/release/{RELEASE}/front-500"
    assert len([u for u, _ in find({first: Response(307, Location=first)}, RELEASE)[1] if u == first]) == covers.MAX_REDIRECTS + 1
    direct = {first: Response(200, None, Content_Type="image/jpeg")}
    assert find(direct, RELEASE)[0] is None
    signed = {first: Response(307, Location=ARCHIVE + "?sig=1"), ARCHIVE + "?sig=1": Response(200, None, Content_Type="image/jpeg")}
    assert find(signed, RELEASE)[0] is None


def test_simultaneous_requests_share_one_lookup():
    gate, calls = threading.Event(), []
    def lookup(*key): calls.append(key); gate.wait(5); return ARCHIVE
    service = CoverService(lookup)
    futures = [service.request(RECORDING, None) for _ in range(20)]
    gate.set()
    assert all(f.result(5) is ARCHIVE for f in futures) and len(calls) == 1
    assert service.request(RECORDING, None).result(5) is ARCHIVE and len(calls) == 1
    service.close()


def test_address_is_kept_long_absence_briefly_trouble_barely():
    now, answers, calls = [0.0], [], []
    def lookup(*_):
        calls.append(1)
        if isinstance(answers[0], Exception): raise answers[0]
        return answers[0]
    service = CoverService(lookup, clock=lambda: now[0])
    def ask(n):
        try: return service.request(mbid(n), None).result(5)
        except CoverUnavailableError: return "trouble"
    for n, (answer, ttl) in enumerate([(ARCHIVE, covers.HIT_TTL), (None, covers.MISS_TTL),
                                       (CoverUnavailableError(), covers.FAILURE_TTL), (ValueError("bug"), covers.FAILURE_TTL)]):
        answers[:], calls[:], now[0] = [answer], [], 0.0
        for at, expected in ((0, 1), (ttl - 1, 1), (ttl + 1, 2)):
            now[0] = at
            try: ask(n)
            except ValueError: pass
            assert len(calls) == expected, (answer, at)
    assert covers.FAILURE_TTL < covers.MISS_TTL < covers.HIT_TTL
    service.close()


def test_cache_and_queue_are_bounded(monkeypatch):
    monkeypatch.setattr(covers, "CACHE_ENTRIES", 3)
    service = CoverService(lambda *_: ARCHIVE)
    for n in range(10): service.request(mbid(n), None).result(5)
    assert len(service._kept) == 3 and mbid(9) in {key[0] for key in service._kept}
    service.close()
    gate = threading.Event()
    busy = CoverService(lambda *_: gate.wait(5) and None)
    for n in range(covers.MAX_IN_FLIGHT): busy.request(mbid(n), None)
    with pytest.raises(CoverUnavailableError): busy.request(mbid(999), None)
    gate.set(); busy.close()


class Db:
    closed = 0
    def close(self): Db.closed += 1


@pytest.fixture
def client():
    reset_music_search_rate_limiter()
    made = []
    def make(find=None, authenticated=True):
        service = CoverService(find) if find else None
        app = create_app(settings=Settings(mode=AppMode.TEST), music_covers=service)
        app.dependency_overrides[get_db_session] = Db
        if authenticated:
            principal = AuthenticatedPrincipal(uuid.uuid4(), uuid.uuid4())
            app.dependency_overrides[get_authenticated_principal] = lambda: principal
        made.append(service)
        return TestClient(app)
    yield make
    for service in made:
        if service: service.close()


def test_route_names_the_address_and_sends_no_image(client):
    asked, before = [], Db.closed
    answer = client(lambda *key: asked.append(key[:2]) or ARCHIVE).get("/music/v1/cover", params={"recording": RECORDING, "release": RELEASE})
    assert (answer.status_code, answer.json(), answer.headers["content-type"]) == (200, {"url": ARCHIVE}, "application/json")
    assert answer.headers["cache-control"] == "private, max-age=86400"
    assert asked == [(RECORDING, RELEASE)]
    assert Db.closed > before


def test_route_tells_absence_from_trouble(client, monkeypatch):
    none = client(lambda *_: None).get("/music/v1/cover", params={"recording": RECORDING})
    assert (none.status_code, none.json()) == (404, {"url": None})  # the key: an older server's 404 has none
    def trouble(*_): raise CoverUnavailableError("secret detail")
    down = client(trouble).get("/music/v1/cover", params={"recording": RECORDING})
    assert (down.status_code, down.headers["cache-control"], down.json()["retryable"]) == (503, "no-store", True)
    assert "secret" not in down.text and RECORDING not in down.text
    monkeypatch.setattr("remanence.api.music.COVER_WAIT_SECONDS", 0.05)
    slow = client(lambda *_: time.sleep(0.4) or ARCHIVE)
    assert slow.get("/music/v1/cover", params={"recording": RECORDING}).status_code == 503
    time.sleep(0.6)  # the lookup went on, so the retry has its answer
    assert slow.get("/music/v1/cover", params={"recording": RECORDING}).status_code == 200


@pytest.mark.parametrize("query", ["", "recording=", "recording=x", f"recording={RECORDING.upper().replace('0', 'A')}",
                                   f"release={RELEASE}", f"recording={RECORDING}&release=../x", f"recording={RECORDING}&url=https://evil.test",
                                   f"recording={RECORDING}&recording={RECORDING}"])
def test_route_refuses_anything_but_ids(client, query):
    answer = client(lambda *_: pytest.fail("no lookup")).get(f"/music/v1/cover?{query}")
    assert answer.status_code == 422


def test_route_needs_auth_a_service_and_has_a_limit(client):
    assert client(lambda *_: ARCHIVE, authenticated=False).get("/music/v1/cover", params={"recording": RECORDING}).status_code == 401
    assert client().get("/music/v1/cover", params={"recording": RECORDING}).status_code == 503
    limited = client(lambda *_: ARCHIVE)
    codes = [limited.get("/music/v1/cover", params={"recording": RECORDING}).status_code for _ in range(30)]
    assert codes[:20] == [200] * 20 and 429 in codes


def catalog(tmp_path, release_column):
    path = tmp_path / "catalog.sqlite3"
    with sqlite3.connect(path) as db:
        db.executescript(DDL)
        if release_column: db.execute("ALTER TABLE tracks ADD COLUMN release_mbid TEXT")
        for n, (title, artist) in enumerate([("Hello", "Adele"), ("Hello (live)", "Adele"), ("Hello", "Adele"), ("Hello", "Lionel Richie"),
                                             ("Hello Again", "Adele"), ("HELLO (remastered)", "Adele")], 1):
            row = (n, str(track_id_for_recording(mbid(n))), mbid(n), title, title.lower(), json.dumps([artist]), "[]",
                   200000, None, 0, artist.lower())
            db.execute(f"INSERT INTO tracks VALUES({','.join('?' * (12 if release_column else 11))})",
                       row + (({3: "broken"}.get(n, RELEASE),) if release_column else ()))
        db.execute("INSERT INTO track_fts(track_fts) VALUES('rebuild')")
        db.execute("INSERT INTO build_metadata VALUES('state','READY')")
    return FullCatalogSearch(path)


@pytest.mark.parametrize("release_column", [False, True])
def test_other_takes_are_the_same_song_by_the_same_artist(tmp_path, release_column):
    search = catalog(tmp_path, release_column)
    assert search.same_song_recordings(mbid(1)) == [mbid(3), mbid(6)]
    assert search.same_song_recordings(mbid(99)) == []


@pytest.mark.parametrize("release_column", [False, True])
def test_release_id_reaches_only_clients_that_ask(tmp_path, release_column):
    reset_music_search_rate_limiter()
    app = create_app(settings=Settings(mode=AppMode.TEST), music_search=catalog(tmp_path, release_column))
    app.dependency_overrides[get_authenticated_principal] = lambda: AuthenticatedPrincipal(uuid.uuid4(), uuid.uuid4())
    with TestClient(app) as http:
        old = http.get("/music/v1/search", params={"q": "lionel hello"}).json()
        new = http.get("/music/v1/search", params={"q": "lionel hello"}, headers={FIELDS_HEADER: "release-mbid"}).json()
    # Released clients refuse a hit with a key they do not know.
    assert set(old["results"][0]) == {"id", "title", "artists", "version", "release", "year", "durationMs",
                                      "artworkAvailable", "recordingMbid"}
    assert new["results"][0].pop("releaseMbid") == (RELEASE if release_column else None)
    assert new == old


def test_broken_release_id_does_not_break_the_page(tmp_path):
    hits = catalog(tmp_path, True).search("hello", 10)
    assert hits and {h.release_mbid for h in hits} <= {RELEASE, None}
