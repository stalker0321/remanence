"""Authenticated music search endpoint (ARCHITECTURE-v1 section 26).

Contract: ``GET /music/v1/search?q=...&limit=...&offset=...``.
Authenticated like the directory endpoints. Query parsing is strict
allow-list (``q``, ``limit``, ``offset`` only); unknown params,
missing/blank ``q``, overlong queries, or out of range limits/offsets
yield fixed ``VALIDATION_FAILED`` without echoing input. Queries accept
UTF-8 (percent-encoded Cyrillic, accented Latin, CJK). The response
carries the ranked page plus the exact ``total`` match count and the
echoed ``offset``; omitting ``offset`` preserves the previous
offset-0 behavior. Backend outages — including a search backend that was
never wired (F1 fail-closed: no ``200 []`` mislead) — yield
``INTERNAL_UNAVAILABLE`` (503, retryable). Authenticated per-user rate
limit (60/min, burst 10) yields ``RATE_LIMITED`` (429, retryable,
``Retry-After``); unauthenticated requests fail 401 before rate limiting.
Overly broad staging queries fail closed 503 rather than materializing
unbounded candidate sets.

``GET /music/v1/cover?recording=...&release=...`` answers with the song's cover
(see ``remanence.music.covers``): 200 with the image and its stable address in
``X-Remanence-Cover-Url``, 204 when there is none, 503 when it is not known yet.
"""

from __future__ import annotations

import asyncio
import re
import urllib.parse
import uuid

from fastapi import APIRouter, Depends, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from sqlalchemy.orm import Session

from remanence.api.dependencies import AuthenticatedPrincipal, get_authenticated_principal, get_db_session
from remanence.api.music_schemas import MusicSearchResponse, MusicSearchResultItem
from remanence.api.problems import problem_response
from remanence.api.rate_limit import TokenBucketLimiter
from remanence.music.covers import CoverUnavailableError
from remanence.music.domain import parse_optional_recording_mbid
from remanence.music.ports import (
    SEARCH_LIMIT_DEFAULT,
    SEARCH_LIMIT_MAX,
    SEARCH_OFFSET_DEFAULT,
    SEARCH_OFFSET_MAX,
    SEARCH_QUERY_MAX_LENGTH,
    MusicSearchError,
    MusicSearchUnavailableError,
)
from remanence.music.search.fixtures import FIXTURE_TRACKS
from remanence.music.search.in_memory import InMemoryMusicSearch
from remanence.settings import AppMode

router = APIRouter()

_ALLOWED_QUERY_KEYS = frozenset({"q", "limit", "offset"})
# A client that understands more than the first contract names the extra fields here.
# A header, because older servers ignore it while they refuse unknown parameters.
FIELDS_HEADER = "X-Remanence-Music-Fields"
RELEASE_FIELD = "release-mbid"
COVER_URL_HEADER = "X-Remanence-Cover-Url"
# How long a request waits; the lookup itself goes on, so a retry finds its answer.
COVER_WAIT_SECONDS = 6.0
_LIMIT_RE = re.compile(r"^[0-9]+$")

# Per-user rate limit for the authenticated search route: 60/min, burst 10,
# keyed on the principal. The limiter runs after query parsing and the
# disabled check, so invalid queries and unwired backends consume no budget.
_RATE_LIMIT_BURST = 10
_RATE_LIMIT_MAX_USERS = 10_000
_music_search_limiter = TokenBucketLimiter(per_minute=60, burst=_RATE_LIMIT_BURST, max_keys=_RATE_LIMIT_MAX_USERS)
_cover_limiter = TokenBucketLimiter(per_minute=60, burst=20, max_keys=_RATE_LIMIT_MAX_USERS)
_rate_limit_buckets = _music_search_limiter._buckets


def reset_music_search_rate_limiter() -> None:
    """Clear all rate-limit state (tests only)."""
    _music_search_limiter.reset()
    _cover_limiter.reset()


def check_music_search_rate_limit(user_id: uuid.UUID) -> tuple[bool, int]:
    """Consume one token for ``user_id``; return ``(allowed, retry_after)``."""
    return _music_search_limiter.check(user_id)


def get_music_search(request: Request):
    """Return the wired search port, or ``None`` when not configured (F1).

    There is deliberately no silent empty fallback: an unwired endpoint
    must fail closed with 503, never a misleading ``200 []``.
    """
    return getattr(request.app.state, "music_search", None)


def parse_music_search_query(request: Request) -> tuple[str, int, int]:
    raw = request.scope.get("query_string", b"")
    if raw is None:
        raw = b""
    if not isinstance(raw, (bytes, bytearray)):
        raise ValueError("invalid query")
    try:
        text = bytes(raw).decode("utf-8")
    except UnicodeDecodeError:
        raise ValueError("invalid query") from None
    params: dict[str, list[str]] = {}
    if text:
        for part in text.split("&"):
            if not part or "=" not in part:
                raise ValueError("invalid query")
            name, value = part.split("=", 1)
            if name not in _ALLOWED_QUERY_KEYS:
                raise ValueError("invalid query")
            params.setdefault(name, []).append(value)
    q_values = params.get("q", [])
    limit_values = params.get("limit", [])
    offset_values = params.get("offset", [])
    if len(q_values) != 1 or len(limit_values) > 1 or len(offset_values) > 1:
        raise ValueError("invalid query")
    try:
        query = urllib.parse.unquote_plus(q_values[0], encoding="utf-8", errors="strict")
    except Exception:
        raise ValueError("invalid query") from None
    if not query.strip() or len(query.strip()) > SEARCH_QUERY_MAX_LENGTH:
        raise ValueError("invalid query")
    limit = SEARCH_LIMIT_DEFAULT
    if limit_values:
        limit_text = limit_values[0]
        if _LIMIT_RE.fullmatch(limit_text) is None:
            raise ValueError("invalid query")
        try:
            limit = int(limit_text)
        except ValueError:
            raise ValueError("invalid query") from None
        if not 1 <= limit <= SEARCH_LIMIT_MAX:
            raise ValueError("invalid query")
    offset = SEARCH_OFFSET_DEFAULT
    if offset_values:
        offset_text = offset_values[0]
        if _LIMIT_RE.fullmatch(offset_text) is None:
            raise ValueError("invalid query")
        try:
            offset = int(offset_text)
        except ValueError:
            raise ValueError("invalid query") from None
        if not 0 <= offset <= SEARCH_OFFSET_MAX:
            raise ValueError("invalid query")
    return query.strip(), limit, offset


@router.get("/music/v1/search", response_model=MusicSearchResponse)
def search_music(
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    search=Depends(get_music_search),
) -> MusicSearchResponse | JSONResponse:
    try:
        query, limit, offset = parse_music_search_query(request)
    except ValueError:
        return problem_response(request, "VALIDATION_FAILED")
    if search is None:
        return problem_response(request, "INTERNAL_UNAVAILABLE")
    allowed, retry_after = check_music_search_rate_limit(principal.user_id)
    if not allowed:
        return problem_response(
            request,
            "RATE_LIMITED",
            extra_headers={"Retry-After": str(retry_after)},
        )
    try:
        hits, total = search.search_with_total(query, limit, offset)
    except MusicSearchUnavailableError:
        return problem_response(request, "INTERNAL_UNAVAILABLE")
    except MusicSearchError:
        return problem_response(request, "INTERNAL_ERROR")
    except Exception:
        return problem_response(request, "INTERNAL_ERROR")
    try:
        items = [
            MusicSearchResultItem(
                id=hit.id,
                title=hit.title,
                artists=list(hit.artists),
                version=hit.version,
                release=hit.release,
                year=hit.year,
                durationMs=hit.duration_ms,
                artworkAvailable=bool(hit.artwork_available),
                recordingMbid=hit.recording_mbid,
                releaseMbid=hit.release_mbid,
            )
            for hit in hits
        ]
        page = MusicSearchResponse(results=items, total=total, offset=offset)
        asked = {name.strip() for name in request.headers.get(FIELDS_HEADER, "").split(",")}
        hidden = None if RELEASE_FIELD in asked else {"results": {"__all__": {"releaseMbid"}}}
        return JSONResponse(page.model_dump(mode="json", exclude=hidden))
    except Exception:
        return problem_response(request, "INTERNAL_ERROR")


def parse_cover_query(request: Request) -> tuple[str, str | None]:
    params = request.query_params.multi_items()
    values = dict(params)
    if len(values) != len(params) or not {"recording"} <= set(values) <= {"recording", "release"}:
        raise ValueError("invalid query")
    release = values.get("release")
    return parse_optional_recording_mbid(values["recording"]), parse_optional_recording_mbid(release)


@router.get("/music/v1/cover", response_class=Response)
async def music_cover(
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    db: Session = Depends(get_db_session),
) -> Response:
    try:
        recording, release = parse_cover_query(request)
    except ValueError:
        return problem_response(request, "VALIDATION_FAILED")
    covers = getattr(request.app.state, "music_covers", None)
    if covers is None:
        return problem_response(request, "INTERNAL_UNAVAILABLE")
    allowed, retry_after = _cover_limiter.check(principal.user_id)
    if not allowed:
        return problem_response(request, "RATE_LIMITED", extra_headers={"Retry-After": str(retry_after)})
    # Authentication is done: do not hold its connection while an upstream thinks.
    await run_in_threadpool(db.close)
    try:
        lookup = asyncio.wrap_future(covers.request(recording, release))
        # Shielded: one client giving up must not cancel the others' lookup.
        cover = await asyncio.wait_for(asyncio.shield(lookup), COVER_WAIT_SECONDS)
    except (CoverUnavailableError, TimeoutError):
        return problem_response(request, "INTERNAL_UNAVAILABLE", extra_headers={"Cache-Control": "no-store"})
    if cover is None:
        return Response(status_code=204, headers={"Cache-Control": "private, max-age=600"})
    return Response(cover.data, media_type=cover.media_type, headers={
        COVER_URL_HEADER: cover.url,
        "Cache-Control": "private, max-age=86400",
        "X-Content-Type-Options": "nosniff",
    })


def build_fixture_music_search(mode: AppMode = AppMode.TEST) -> InMemoryMusicSearch:
    """Fixture-backed port for tests/dev only (F4 mode guard).

    Fixtures are NOT a user-facing catalog. Wiring fixtures in PROD is
    refused fail-closed so a real catalog can never be silently replaced
    by five hardcoded tracks.
    """
    if mode is not AppMode.TEST and mode is not AppMode.DEV:
        raise ValueError("fixture music search is test/dev only")
    return InMemoryMusicSearch(FIXTURE_TRACKS)
