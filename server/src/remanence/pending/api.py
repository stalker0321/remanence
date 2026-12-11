"""Experimental pending-gift HTTP router (T185 M3). Mounted in main.py
iff the master pending flag is ON with an explicit pending_ctx
(custody/keys/providers); otherwise startup fails closed and flag OFF
mounts nothing new.

Stage: service-backed handlers. Every route requires the
master pending flag and its sub-flag; otherwise 404. Production without
configured custody/vault/signers fails closed (503/404, never fake
success). DTO shapes are the frozen §8 contract: strict schemas
(extra=forbid), unknown fields rejected, exact field names.

Isolated tests mount ONLY this router on a synthetic app; the live beta
prefix NEVER receives pending traffic.
"""

from __future__ import annotations

import base64
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import anyio
from fastapi import APIRouter, BackgroundTasks, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from remanence.api.dependencies import (
    AuthenticatedPrincipal,
    get_authenticated_principal,
    get_blob_store,
    get_ciphertext_stager,
    get_db_session,
    get_upload_reservations,
)
from remanence.api.rate_limit import auth_limit
from remanence.capsules.limits import LIMITS_V1
from remanence.pending import card_seal
from remanence.pending import claim as claim_service
from remanence.pending import phone_proof
from remanence.pending import locator_store, proof as proof_service
from remanence.pending import profiles as profile_service
from remanence.pending import publication as publication_service
from remanence.pending import retire as retire_service
from remanence.pending import routing as routing_service
from remanence.pending.claim import ClaimError
from remanence.pending.locator import normalize_code
from remanence.pending.locator_store import LocatorStoreError
from remanence.pending.proof import ProofError
from remanence.pending.profiles import ProfileError
from remanence.pending.publication import PublicationError
from remanence.pending.retire import RetireError
from remanence.pending.routing import RoutingError

router = APIRouter()


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# --- frozen DTOs (§8) -------------------------------------------------------------


class Destination(Strict):
    kind: str = Field(pattern="^(email|phone|handle)$")
    value: str = Field(min_length=1, max_length=320)


class SendRouteRequest(Strict):
    capsule_id: uuid.UUID
    destination: Destination
    idempotency_key: uuid.UUID


class PendingDeliveryRequest(Strict):
    route_id: uuid.UUID
    capsule_id: uuid.UUID
    delivery_target_id: uuid.UUID
    channel: str = Field(pattern="^(email|sms)$")
    destination: str = Field(min_length=1, max_length=320)
    salt_b64: str
    claim_expires_at: int = Field(ge=0)
    claim_policy_version: int
    artifacts: list[dict] = Field(default_factory=list)
    idempotency_key: uuid.UUID


class FinalizeRequest(Strict):
    publish_statement_b64: str
    publish_signature_69_b64: str
    escrow_payload_b64: str | None = None
    # ADR-020: exactly one of escrow (non-production) or card seal.
    card_seal_b64: str | None = None
    sender_code_sealed_b64: str | None = None
    idempotency_key: uuid.UUID


class GiftLookupRequest(Strict):
    code: str = Field(min_length=1, max_length=32)


class VerificationRequest(Strict):
    confirm_destination: str = Field(min_length=1, max_length=320)
    consent: dict | None = None
    idempotency_key: uuid.UUID


SMS_CONSENT_TEXT_VERSION = "v1"


class VerificationCheckRequest(Strict):
    code: str = Field(min_length=1, max_length=32)


class ClaimRequest(Strict):
    claim_intent_b64: str
    claim_intent_signature_69_b64: str
    idempotency_key: uuid.UUID
    # ADR-020: the device sealed this envelope to itself, and proves the code.
    envelope_b64: str | None = None
    card_proof_b64: str | None = None


class PhoneProofRequest(Strict):
    phone: str = Field(min_length=1, max_length=32)
    sms_text_version: str


class PhoneProofCheckRequest(Strict):
    code: str = Field(min_length=1, max_length=16)


class AckRequest(Strict):
    claim_sha256_hex: str = Field(min_length=64, max_length=64)
    envelope_sha256_hex: str = Field(min_length=64, max_length=64)


class HandleRequest(Strict):
    handle: str = Field(min_length=1, max_length=32)


class LocatorCompletionRequest(Strict):
    publication_sha256_hex: str = Field(min_length=64, max_length=64)
    operation_id: uuid.UUID


# --- gating ------------------------------------------------------------------------


def _problem(code: str, status: int) -> JSONResponse:
    return JSONResponse(
        {"type": "about:blank", "title": code, "status": status, "code": code},
        status_code=status,
        headers={"Cache-Control": "no-store"},
    )


def _gate(request: Request, subflag: str) -> Any:
    settings = request.app.state.settings
    if not settings.pending_protocol_enabled or not getattr(settings, subflag, False):
        return _problem("PROTOCOL_UNSUPPORTED", 404)
    ctx = getattr(request.app.state, "pending_ctx", None)
    if ctx is None:
        return _problem("PROVIDER_UNAVAILABLE", 503)
    return ctx


def _gate_registry_ready(request: Request) -> JSONResponse | None:
    """Sends/claims require a completed registry bootstrap (old emails
    RESERVED). Until the lifespan backfill succeeds: 503, no sends."""
    if getattr(request.app.state, "pending_registry_ready", False):
        return None
    return _problem("REGISTRY_NOT_READY", 503)


def _evidence_key(ctx: dict) -> bytes:
    """ONE authoritative alias evidence-key selection for every alias
    MAC write/read path on this router (R1 routing reads, R11
    claim-bind writes + fences). Separate domains keep tag/MAC usages
    apart; deployments may inject a distinct key via
    ctx["evidence_key"], otherwise the registry HMAC secret applies.
    Callers must never mix this with ctx["hmac_key"] directly — a
    split write/read key makes claim-bound VERIFIED aliases unroutable
    (ADDRESS_UNAVAILABLE on the next R1) while forged MACs still fail
    closed at every verifier."""
    key = ctx.get("evidence_key", ctx["hmac_key"])
    if not isinstance(key, bytes) or len(key) < 32:
        raise PublicationError("PROTOCOL_UNSUPPORTED")
    return key


class LookupRateLimiter:
    """Anonymous lookup budgets: 10/minute + 100/day per client bucket +
    a global per-minute ceiling. Thread-safe with bounded key eviction so
    sustained anonymous traffic cannot exhaust process memory."""

    MINUTE_CAP = 10
    DAY_CAP = 100
    GLOBAL_PER_MINUTE = 1000
    MAX_KEYS = 10_000

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._minute: dict[str, list[float]] = {}
        self._day: dict[str, list[float]] = {}
        self._global_minute: list[float] = []

    @staticmethod
    def bucket_key(client_host: str) -> str:
        import hashlib as _hashlib

        return _hashlib.sha256(f"v1|gift-lookup|{client_host}".encode()).hexdigest()

    def _evict_if_needed(self, now_ts: float) -> None:
        if len(self._day) < self.MAX_KEYS:
            return
        day_ago = now_ts - 86400.0
        minute_ago = now_ts - 60.0
        for k in list(self._day.keys()):
            kept = [t for t in self._day[k] if t > day_ago]
            if kept:
                self._day[k] = kept
            else:
                self._day.pop(k, None)
                self._minute.pop(k, None)
        for k in list(self._minute.keys()):
            kept = [t for t in self._minute[k] if t > minute_ago]
            if kept:
                self._minute[k] = kept
            else:
                self._minute.pop(k, None)
        if len(self._day) >= self.MAX_KEYS:
            # Drop oldest-seen entries to keep memory strictly bounded.
            oldest = sorted(self._day.items(), key=lambda item: item[1][-1] if item[1] else 0.0)
            for k, _ in oldest[: max(1, len(oldest) // 4)]:
                self._day.pop(k, None)
                self._minute.pop(k, None)

    def check(self, client_host: str, *, now_ts: float) -> bool:
        key = self.bucket_key(client_host)
        minute_ago = now_ts - 60.0
        day_ago = now_ts - 86400.0
        with self._lock:
            self._evict_if_needed(now_ts)
            self._global_minute = [t for t in self._global_minute if t > minute_ago]
            if len(self._global_minute) >= self.GLOBAL_PER_MINUTE:
                return False
            minutes = [t for t in self._minute.get(key, []) if t > minute_ago]
            days = [t for t in self._day.get(key, []) if t > day_ago]
            if len(minutes) >= self.MINUTE_CAP or len(days) >= self.DAY_CAP:
                return False
            minutes.append(now_ts)
            days.append(now_ts)
            self._minute[key] = minutes
            self._day[key] = days
            self._global_minute.append(now_ts)
            return True


class PhoneProofLimiter:
    """Per-account request budget, counted before any lookup so hitting it
    says nothing about a number. Thread-safe with bounded key eviction."""

    MINUTE_CAP = 5
    DAY_CAP = 20
    MAX_KEYS = 10_000

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._seen: dict[uuid.UUID, list[float]] = {}

    def _evict_if_needed(self, now_ts: float) -> None:
        if len(self._seen) < self.MAX_KEYS:
            return
        day_ago = now_ts - 86400.0
        for k in list(self._seen.keys()):
            kept = [t for t in self._seen[k] if t > day_ago]
            if kept:
                self._seen[k] = kept
            else:
                self._seen.pop(k, None)
        if len(self._seen) >= self.MAX_KEYS:
            oldest = sorted(self._seen.items(), key=lambda item: item[1][-1] if item[1] else 0.0)
            for k, _ in oldest[: max(1, len(oldest) // 4)]:
                self._seen.pop(k, None)

    def check(self, account: uuid.UUID, *, now_ts: float) -> bool:
        day_ago = now_ts - 86400.0
        minute_ago = now_ts - 60.0
        with self._lock:
            self._evict_if_needed(now_ts)
            seen = [t for t in self._seen.get(account, []) if t > day_ago]
            if len(seen) >= self.DAY_CAP or sum(t > minute_ago for t in seen) >= self.MINUTE_CAP:
                if seen:
                    self._seen[account] = seen
                else:
                    self._seen.pop(account, None)
                return False
            seen.append(now_ts)
            self._seen[account] = seen
            return True


def _phone_limiter(request: Request) -> PhoneProofLimiter:
    limiter = getattr(request.app.state, "pending_phone_limiter", None)
    if limiter is None:
        limiter = PhoneProofLimiter()
        request.app.state.pending_phone_limiter = limiter
    return limiter


def _dispatch_sms(sender, *, attempt_id: str, to_e164: str, text: str) -> None:
    """Runs after the response. A failed send only costs the user a resend."""
    import logging

    try:
        if sender is None:
            raise RuntimeError("no sms provider")
        sender.send(attempt_id=attempt_id, to_e164=to_e164, text=text)
    except Exception:
        logging.getLogger(__name__).warning("pending sms dispatch failed")


def _lookup_limiter(request: Request) -> LookupRateLimiter:
    limiter = getattr(request.app.state, "pending_lookup_limiter", None)
    if limiter is None:
        limiter = LookupRateLimiter()
        request.app.state.pending_lookup_limiter = limiter
    return limiter


def _map_error(exc: Exception) -> JSONResponse:
    # SQLAlchemy's diagnostic `code` may be None or an internal documentation
    # token, never a protocol code (including failures at the outer COMMIT).
    code = "INTERNAL_ERROR" if isinstance(exc, SQLAlchemyError) else (getattr(exc, "code", None) or "INTERNAL_ERROR")
    status = {
        "SEND_LIMIT_REACHED": 409,
        "SEND_ACCESS_UNAVAILABLE": 503,
        "INTERNAL_ERROR": 500,
        "GIFT_UNAVAILABLE": 404,
        "ROUTE_STALE": 409,
        "IDEMPOTENCY_CONFLICT": 409,
        "CLAIM_CONFLICT": 409,
        "HANDLE_IMMUTABLE": 409,
        "RATE_LIMITED": 429,
        "CARD_PROOF_REQUIRED": 403,
        "CLIENT_UPGRADE_REQUIRED": 426,
        "PROTOCOL_UNSUPPORTED": 404,
        "RECIPIENT_KEY_STALE": 409,
        "REGISTRY_NOT_READY": 503,
    }.get(code, 400)
    return _problem(code, status)


def _b64decode(value: str, *, max_bytes: int = 8192) -> bytes:
    try:
        raw = base64.b64decode(value, validate=True)
    except Exception as exc:
        raise PublicationError("PROTOCOL_UNSUPPORTED") from exc
    if not raw or len(raw) > max_bytes:
        raise PublicationError("PROTOCOL_UNSUPPORTED")
    return raw


# --- routes --------------------------------------------------------------------------


class GoogleReceiveRegistration(Strict):
    flow: uuid.UUID
    registration_token: str = Field(min_length=1, max_length=256)
    key_bundle_id: uuid.UUID
    suite: str = Field(min_length=1, max_length=80)
    protocol_version: int
    encryption_public_keyset_b64: str
    signing_public_keyset_b64: str


@router.post("/v2/auth/google/receive-register", dependencies=[Depends(auth_limit)])
def google_receive_register(
    payload: GoogleReceiveRegistration, request: Request,
    db: Session = Depends(get_db_session),
):
    """Capability-negotiated receive registration: consumes the SAME
    verified REGISTER ticket / GoogleIdentity flow as v1, but creates a
    handleless account (profile version 2, handle null). No bare-email
    path, no auto-link, no second session minted. Gated on the master
    pending flag (receive profile), not on sends."""
    from datetime import datetime as _datetime

    from sqlalchemy.exc import IntegrityError as _IntegrityError

    from remanence.api.google_auth import fail as _google_fail
    from remanence.api.google_auth import pending as _ticket
    from remanence.registration_setup.service import lock_subject as _lock_subject
    from remanence.registration_setup.service import required_policy as _required_policy

    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        if _required_policy(db, request.app.state.settings):
            db.commit()
            return _google_fail("CLIENT_UPGRADE_REQUIRED", 426)
        row = _ticket(db, payload.flow, "REGISTER", payload.registration_token)
        if db.bind is not None and db.bind.dialect.name == "postgresql":
            _lock_subject(db, row.subject)
        result = profile_service.register_receive(
            db,
            ticket=row,
            key_bundle_id=payload.key_bundle_id,
            suite=payload.suite,
            protocol_version=payload.protocol_version,
            encryption_public_keyset=_b64decode(
                payload.encryption_public_keyset_b64, max_bytes=4096
            ),
            signing_public_keyset=_b64decode(
                payload.signing_public_keyset_b64, max_bytes=4096
            ),
            now=_datetime.now(timezone.utc),
            pending_protocol_enabled=True,
        )
        db.commit()
    except ProfileError as exc:
        db.rollback()
        return _map_error(exc)
    except _IntegrityError:
        db.rollback()
        return _problem("REGISTRATION_CONFLICT", 409)
    except Exception:
        db.rollback()
        return _google_fail()
    return JSONResponse(
        content={
            "status": "SIGNED_IN",
            "user": {
                "user_id": str(result.user_id),
                "email": result.email,
                "handle": None,
                "profile_version": 2,
                "created_at": result.created_at.isoformat(),
            },
            "active_key_bundle": {
                "key_bundle_id": str(result.active_key_bundle_id),
                "suite": payload.suite,
                "protocol_version": payload.protocol_version,
                "status": "ACTIVE",
            },
            "session_id": str(result.session_id),
            "access_token": result.access_token,
            "refresh_token": result.refresh_token,
            "access_expires_at": result.access_expires_at.isoformat(),
            "refresh_expires_at": result.refresh_expires_at.isoformat(),
        },
        headers={"Cache-Control": "no-store"},
    )


@router.post("/v2/send-routes")
def send_routes(
    payload: SendRouteRequest, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_sends_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    not_ready = _gate_registry_ready(request)
    if not_ready is not None:
        return not_ready
    from remanence.pending.normalize import (
        normalize_email_destination,
        normalize_phone_destination,
    )

    try:
        kind = payload.destination.kind
        card_mode = isinstance(ctx.get("vault"), card_seal.CardSealVault)
        if kind == "email":
            if card_mode:
                # ADR-020: phone only at launch. Nothing would prove an email.
                return _problem("ADDRESS_UNAVAILABLE", 400)
            normalized = normalize_email_destination(payload.destination.value)
        elif kind == "phone":
            normalized = normalize_phone_destination(payload.destination.value)
            if card_mode and not phone_proof.country_allowed(
                normalized, request.app.state.settings.pending_sms_country_prefixes
            ):
                return _problem("COUNTRY_UNSUPPORTED", 400)
        else:
            normalized = payload.destination.value
        # Existing send policy: the sender needs a completed (handleful)
        # profile; receive-only accounts must choose a handle first.
        from remanence.users.models import User as _User

        sender = db.get(_User, principal.user_id)
        if sender is None or sender.disabled_at is not None:
            return _problem("AUTH_INVALID", 401)
        if sender.handle_normalized is None:
            return _problem("HANDLE_REQUIRED_FOR_SEND", 403)
        # Alias evidence MACs use the ONE authoritative selection
        # (_evidence_key): claim-bound VERIFIED aliases must verify here.
        decision = routing_service.decide_for_send(
            db,
            destination_kind=kind,
            normalized_destination=normalized,
            active_bundle_id=None,
            hmac_key=ctx["hmac_key"],
            evidence_key=_evidence_key(ctx),
            sender_user_id=principal.user_id,
        )
        route = routing_service.freeze_route(
            db,
            sender_user_id=principal.user_id,
            capsule_id=payload.capsule_id,
            destination_kind=kind,
            normalized_destination=normalized,
            destination_key_32=ctx["destination_key"],
            destination_key_mode=request.app.state.settings.mode.value,
            hmac_key=ctx["hmac_key"],
            decision=decision,
            now=datetime.now(timezone.utc),
            pending_sends_enabled=True,
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    body: dict[str, Any] = {
        "route_id": str(route.id),
        "mode": route.mode,
        "expires_at": int(route.expires_at.timestamp()),
    }
    if route.mode == "EXISTING_USER_V1":
        body.update(
            user_id=str(route.target_user_id),
            key_bundle_id=str(route.target_bundle_id),
            binding_revision=route.binding_revision,
        )
    else:
        body.update(
            normalized_destination=normalized,
            channel="sms" if kind == "phone" else "email",
            claim_deadline=int((datetime.now(timezone.utc) + timedelta(days=180)).timestamp()),
            service_key_id=str(ctx["service_key_id"]),
            delivery_target_id=str(route.delivery_target_id),
        )
    return body


@router.post("/v2/pending-deliveries")
def create_pending_delivery(
    payload: PendingDeliveryRequest, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_sends_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        route = routing_service.check_finalize_route(
            db,
            route_id=payload.route_id,
            sender_user_id=principal.user_id,
            capsule_id=payload.capsule_id,
            mode="PENDING_V2",
            now=datetime.now(timezone.utc),
        )
        # The frozen route binds the delivery target too: a draft for a
        # different target cannot ride this route (new draft needed).
        if route.delivery_target_id != payload.delivery_target_id:
            db.rollback()
            return _problem("ROUTE_STALE", 409)
        # Salt: exactly 32 random bytes (opens the address commitment).
        try:
            salt = _b64decode(payload.salt_b64, max_bytes=64)
        except PublicationError as exc:
            return _map_error(exc)
        if len(salt) != 32:
            return _problem("VALIDATION_FAILED", 400)
        # Destination must equal the frozen route's committed value.
        sealed_route_destination = routing_service.open_destination(
            sealed=bytes(route.sealed_destination),
            key_32=ctx["destination_key"],
        )
        import hmac as _hmac

        if not _hmac.compare_digest(payload.destination, sealed_route_destination):
            return _problem("ROUTE_STALE", 409)
        # Policy: only the frozen v1 policy version is accepted.
        if payload.claim_policy_version != 1:
            return _problem("PROTOCOL_UNSUPPORTED", 404)
        declarations = publication_service.validate_declarations(payload.artifacts)
        # ADR-021: a first gift with a voice note or a video waits for the same
        # flags as an ordinary card with one.
        media = publication_service.declared_media(declarations)
        settings = request.app.state.settings
        if (4 in media and not settings.media_enabled) or (5 in media and not settings.video_enabled):
            return _problem("PROTOCOL_UNSUPPORTED", 404)
        # Idempotency: same capsule+target redraft returns the same DRAFT;
        # anything else conflicts (savepoint-scoped, no TX poisoning).
        from sqlalchemy import select as _select
        from sqlalchemy.exc import IntegrityError as _IntegrityError

        from remanence.pending.claim_models import PendingDelivery as _Delivery

        try:
            with db.begin_nested():
                delivery = publication_service.create_draft(
                    db,
                    sender_user_id=principal.user_id,
                    capsule_id=payload.capsule_id,
                    delivery_target_id=payload.delivery_target_id,
                    route_id=payload.route_id,
                    channel=payload.channel,
                    claim_expires_at=datetime.fromtimestamp(
                        payload.claim_expires_at, timezone.utc
                    ),
                    declarations=declarations,
                    now=datetime.now(timezone.utc),
                    pending_sends_enabled=True,
                )
        except _IntegrityError:
            existing = db.scalar(
                _select(_Delivery).where(_Delivery.capsule_id == payload.capsule_id)
            )
            if (
                existing is None
                or existing.sender_user_id != principal.user_id
                or existing.delivery_target_id != payload.delivery_target_id
                or existing.route_id != payload.route_id
            ):
                db.rollback()
                return _problem("IDEMPOTENCY_CONFLICT", 409)
            delivery = existing
        from remanence.pending import domains as _domains
        from remanence.protocol.delivery_v2 import delivery_v2_pb2 as _dv2

        opening = _dv2.AddressOpening(
            normalization_version=1,
            channel=1 if payload.channel == "email" else 2,
            normalized_destination=sealed_route_destination,
            salt=salt,
        )
        commitment = _domains.domain_digest(
            _domains.DELIVERY_ADDRESS_DOMAIN,
            opening.SerializeToString(deterministic=True),
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return {
        "delivery_id": str(delivery.id),
        "state": delivery.state,
        "address_commitment_d_hex": commitment.hex(),
        "expires_at": int(delivery.claim_expires_at.timestamp()),
    }


def _mask_hint(channel: str, normalized: str) -> str:
    """Minimal public hint, computed in memory only (never logged)."""
    from remanence.pending.locator import mask_hint as _shared_mask

    return _shared_mask(channel, normalized)


def _delivery_hint(db: Session, delivery, ctx) -> str:
    """Resolve the committed destination via the frozen sealed route and
    mask it. Failures fall back to a generic mask (never the raw value)."""
    try:
        from remanence.pending.models import PendingSendRoute

        route = db.get(PendingSendRoute, delivery.route_id) if delivery.route_id else None
        if route is None:
            return "•••"
        normalized = routing_service.open_destination(
            sealed=bytes(route.sealed_destination), key_32=ctx["destination_key"]
        )
        return _mask_hint(delivery.channel, normalized)
    except Exception:
        return "•••"


def _accepted_finalize_response(db: Session, delivery, code: str, ctx) -> JSONResponse:
    """Validate/serialize before COMMIT; preserve the existing five wire fields."""
    from remanence.pending.claim_models import PendingDelivery

    if (
        not isinstance(delivery, PendingDelivery) or delivery.state != "PENDING"
        or not isinstance(delivery.id, uuid.UUID) or not isinstance(code, str)
        or not isinstance(delivery.claim_expires_at, datetime)
        or delivery.claim_expires_at.tzinfo is None
    ):
        raise ValueError("invalid publication response")
    return JSONResponse(content={
        "delivery_id": str(delivery.id),
        "state": delivery.state,
        "locator_code": code,
        "claim_expires_at": int(delivery.claim_expires_at.timestamp()),
        "hint": _delivery_hint(db, delivery, ctx),
    })


@router.post("/v2/pending-deliveries/{delivery_id}/finalize")
def finalize_pending_delivery(
    delivery_id: uuid.UUID, payload: FinalizeRequest, request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_sends_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        from remanence.pending.claim_models import PendingDelivery as _DeliveryProbe

        hint_probe = db.get(_DeliveryProbe, delivery_id)
        hint_mask = _delivery_hint(db, hint_probe, ctx) if hint_probe is not None else "•••"
        store = getattr(request.app.state, "blob_store", None)
        if store is None:
            db.rollback()
            return _problem("PROVIDER_UNAVAILABLE", 503)

        def _blob_stat(blob_id: uuid.UUID):
            try:
                info = store.stat(_blob_key(delivery_id, blob_id))
                return (info.size, info.sha256_hex)
            except Exception:
                return None

        card_mode = isinstance(ctx["vault"], card_seal.CardSealVault)
        if card_mode == (payload.card_seal_b64 is None) or (not card_mode and payload.escrow_payload_b64 is None):
            db.rollback()
            return _problem("PROTOCOL_UNSUPPORTED", 404)
        lookup_tag_value = None
        recipient_hint = None
        if card_mode and hint_probe is not None and hint_probe.route_id is not None:
            from remanence.pending.models import PendingSendRoute as _Route
            from remanence.pending.registry import lookup_tag as _lookup_tag

            route = db.get(_Route, hint_probe.route_id)
            if route is not None and route.sealed_destination is not None:
                number = routing_service.open_destination(
                    sealed=bytes(route.sealed_destination), key_32=ctx["destination_key"]
                )
                lookup_tag_value = _lookup_tag("phone", number, ctx["hmac_key"])
                recipient_hint = phone_proof.card_hint(number)
        delivery, code = publication_service.finalize_delivery(
            db,
            delivery_id=delivery_id,
            principal_user_id=principal.user_id,
            statement_raw=_b64decode(payload.publish_statement_b64, max_bytes=8192),
            signature_69=_b64decode(payload.publish_signature_69_b64, max_bytes=128),
            escrow_payload_raw=_b64decode(
                payload.card_seal_b64 if card_mode else payload.escrow_payload_b64, max_bytes=2048
            ),
            destination_lookup_tag=lookup_tag_value,
            recipient_hint=recipient_hint,
            sender_code_sealed=(
                _b64decode(payload.sender_code_sealed_b64, max_bytes=card_seal.MAX_SEALED_CODE_BYTES)
                if card_mode and payload.sender_code_sealed_b64 is not None else None
            ),
            vault=ctx["vault"],
            expected_service_key_id=ctx["service_key_id"],
            locator_hmac_key=ctx["hmac_key"],
            locator_code_key_32=ctx.get("locator_code_key", b""),
            locator_code_key_mode=request.app.state.settings.mode.value,
            hint_mask=hint_mask,
            now=datetime.now(timezone.utc),
            blob_stat=_blob_stat,
            operation_id=payload.idempotency_key,
            send_access_mode=request.app.state.settings.send_access_mode,
        )
        result = _accepted_finalize_response(db, delivery, code, ctx)
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return result


@router.post("/v2/pending-deliveries/{delivery_id}/cancel")
def cancel_pending_delivery(
    delivery_id: uuid.UUID, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_sends_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        publication_service.cancel_delivery(
            db, delivery_id=delivery_id, sender_user_id=principal.user_id
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return {"delivery_id": str(delivery_id), "state": "CANCELLED"}


@router.post("/v2/pending-deliveries/{delivery_id}/verification")
def start_proof(
    delivery_id: uuid.UUID, payload: VerificationRequest, request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_claims_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        from remanence.pending.claim_models import PendingDelivery as _DeliveryForConsent

        delivery = db.get(_DeliveryForConsent, delivery_id)
        if delivery is None:
            return _problem("GIFT_UNAVAILABLE", 404)
        # Phone requires explicit SMS consent (versioned text); without
        # it no dispatch happens. Email needs no consent object.
        if delivery.channel == "sms":
            consent = payload.consent or {}
            if consent.get("sms_text_version") != SMS_CONSENT_TEXT_VERSION:
                return _problem("VALIDATION_FAILED", 400)
        attempt = proof_service.start_verification(
            db,
            delivery_id=delivery_id,
            account_user_id=principal.user_id,
            session_id=principal.session_id,
            confirm_destination=payload.confirm_destination,
            destination_key_32=ctx["destination_key"],
            destination_tag_key=ctx["hmac_key"],
            registry_hmac_key=ctx["hmac_key"],
            otp_key=ctx["otp_key"],
            proof_mac_key=ctx["proof_mac_key"],
            email_sender=ctx.get("email_sender"),
            sms_provider=ctx.get("sms_provider"),
            locale="en",
            now=datetime.now(timezone.utc),
            attempt_id=payload.idempotency_key,
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return {"attempt_id": str(attempt.id), "expires_at": int(attempt.expires_at.timestamp())}


@router.post("/v2/pending-deliveries/{delivery_id}/verification/{attempt_id}/check")
def check_proof(
    delivery_id: uuid.UUID, attempt_id: uuid.UUID, payload: VerificationCheckRequest,
    request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_claims_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    _ = delivery_id
    try:
        attempt = proof_service.check_verification(
            db,
            attempt_id=attempt_id,
            delivery_id=delivery_id,
            account_user_id=principal.user_id,
            session_id=principal.session_id,
            code=payload.code,
            otp_key=ctx["otp_key"],
            sms_provider=ctx.get("sms_provider"),
            proof_mac_key=ctx["proof_mac_key"],
            now=datetime.now(timezone.utc),
        )
        db.commit()
    except ProofError as exc:
        # Intentional counter updates (wrong guesses, expiries) must
        # COMMIT — a rollback would grant unlimited guesses. Counter
        # rows only; committing them can never create a claim.
        if exc.commit_counters:
            try:
                db.commit()
            except Exception:
                db.rollback()
        else:
            db.rollback()
        return _map_error(exc)
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return {"attempt_id": str(attempt.id), "state": attempt.state}


class GoogleShortcutRequest(Strict):
    flow: uuid.UUID
    nonce: str = Field(min_length=43, max_length=43)
    id_token: str = Field(min_length=1, max_length=16384)


def _google_authority(claims: dict) -> str | None:
    """Gmail, or verified Workspace carrying hd. Anything else (incl.
    third-party email_verified alone) is NOT authority -> None (OTP)."""
    email = str(claims.get("email", ""))
    domain = email.partition("@")[2].lower()
    if domain in ("gmail.com", "googlemail.com"):
        return "gmail"
    if claims.get("hd"):
        return "workspace_hd"
    return None


@router.post("/v2/pending-deliveries/{delivery_id}/verification/google")
def google_shortcut(
    delivery_id: uuid.UUID, payload: GoogleShortcutRequest, request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    """Fresh authoritative Google shortcut over HTTP. The nonce comes
    from a server-issued AUTH ceremony (same pending() consumption as
    login: single-use, expiry-checked) — never an arbitrary
    request-chosen value. Verifies the REAL Google token (no bypass);
    disabled Google config fails closed. Only Gmail / Workspace-hd
    authority skips dispatch; third-party falls to OTP."""
    from remanence.auth.google_verifier import verify_google_token

    ctx = _gate(request, "pending_claims_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    settings = request.app.state.settings
    if not settings.google_sign_in_enabled:
        return _problem("PROVIDER_UNAVAILABLE", 503)
    try:
        from remanence.api.google_auth import pending as _consume_flow

        flow_row = _consume_flow(db, payload.flow, "AUTH", payload.nonce)
        flow_row.consumed_at = datetime.now(timezone.utc)
        # Commit burned flow BEFORE external Google token verification so no DB
        # lock is held over HTTPS and rejected checks cannot roll back replay protection.
        db.commit()
    except Exception:
        db.rollback()
        return _problem("ADDRESS_PROOF_REQUIRED", 400)
    try:
        claims = verify_google_token(payload.id_token, payload.nonce, settings)
    except Exception:
        return _problem("ADDRESS_PROOF_REQUIRED", 400)
    authority = _google_authority(claims)
    if authority is None:
        return _problem("ADDRESS_PROOF_REQUIRED", 400)
    try:
        issued_at = datetime.fromtimestamp(int(claims.get("iat", 0) or 0), timezone.utc)
    except (ValueError, TypeError, OSError):
        return _problem("ADDRESS_PROOF_REQUIRED", 400)
    if datetime.now(timezone.utc) - issued_at > timedelta(minutes=10):
        return _problem("ADDRESS_PROOF_REQUIRED", 400)
    try:
        from remanence.auth.google_models import GoogleIdentity as _GI

        identity = db.scalar(select(_GI).where(_GI.subject == claims["subject"]))
        # The verified subject must belong to the signed-in principal:
        # no cross-account token presentation.
        if identity is None or identity.user_id != principal.user_id:
            db.rollback()
            return _problem("ADDRESS_PROOF_REQUIRED", 400)
        attempt = proof_service.verify_google_shortcut(
            db,
            delivery_id=delivery_id,
            account_user_id=principal.user_id,
            session_id=principal.session_id,
            google_subject=claims["subject"],
            google_email_normalized=claims["email"],
            google_issued_at=issued_at,
            account_google_subject=claims["subject"],
            google_authority=authority,
            destination_key_32=ctx["destination_key"],
            destination_tag_key=ctx["hmac_key"],
            registry_hmac_key=ctx["hmac_key"],
            proof_mac_key=ctx["proof_mac_key"],
            now=datetime.now(timezone.utc),
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return {"attempt_id": str(attempt.id), "state": attempt.state}


@router.post("/v2/pending-deliveries/{delivery_id}/claim/options")
def claim_challenge(
    delivery_id: uuid.UUID, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    """Frozen R10: empty request body; the server resolves the principal's
    usable VERIFIED attempt (same account/session, unexpired)."""
    from sqlalchemy import select as _select

    from remanence.pending.claim_models import AddressProofAttempt

    ctx = _gate(request, "pending_claims_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        attempt = db.scalar(
            _select(AddressProofAttempt).where(
                AddressProofAttempt.delivery_id == delivery_id,
                AddressProofAttempt.account_user_id == principal.user_id,
                AddressProofAttempt.session_id == principal.session_id,
                AddressProofAttempt.state == "VERIFIED",
            )
        )
        if attempt is None:
            return _problem("ADDRESS_PROOF_REQUIRED", 400)
        challenge, sealed, challenge_raw = claim_service.claim_options(
            db,
            delivery_id=delivery_id,
            account_user_id=principal.user_id,
            session_id=principal.session_id,
            attempt_id=attempt.id,
            now=datetime.now(timezone.utc),
            service_key_id=ctx.get("service_key_id"),
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    body = {
        "challenge_id": str(challenge.id),
        "expires_at": int(challenge.expires_at.timestamp()),
        "hpke_challenge_b64": base64.b64encode(sealed).decode(),
        "claim_challenge_b64": base64.b64encode(challenge_raw).decode(),
    }
    if challenge.claim_binding is not None:
        body["claim_binding_b64"] = base64.b64encode(bytes(challenge.claim_binding)).decode()
    return body


@router.post("/v2/pending-deliveries/{delivery_id}/claim")
def submit_claim(
    delivery_id: uuid.UUID, payload: ClaimRequest, request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_claims_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    not_ready = _gate_registry_ready(request)
    if not_ready is not None:
        return not_ready
    try:
        claim = claim_service.execute_claim(
            db,
            delivery_id=delivery_id,
            intent_raw=_b64decode(payload.claim_intent_b64, max_bytes=4096),
            intent_signature_69=_b64decode(payload.claim_intent_signature_69_b64, max_bytes=128),
            operation_id=payload.idempotency_key,
            principal_account_id=principal.user_id,
            principal_session_id=principal.session_id,
            vault=ctx["vault"],
            service_signer=ctx["service_signer"],
            service_key_id=ctx["service_key_id"],
            alias_evidence_key=_evidence_key(ctx),
            alias_evidence_method="otp",
            proof_mac_key=ctx["proof_mac_key"],
            now=datetime.now(timezone.utc),
            client_envelope=(
                _b64decode(payload.envelope_b64, max_bytes=claim_service.MAX_CLIENT_ENVELOPE_BYTES)
                if payload.envelope_b64 is not None else None
            ),
            card_proof=(
                _b64decode(payload.card_proof_b64, max_bytes=64)
                if payload.card_proof_b64 is not None else None
            ),
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return {
        "claim_id": str(claim.claim_id),
        "state": "CLAIMED",
        "claim_binding_b64": base64.b64encode(bytes(claim.claim_binding)).decode(),
        "claim_signature_69_b64": base64.b64encode(bytes(claim.claim_signature)).decode(),
        "envelope_b64": base64.b64encode(bytes(claim.envelope)).decode(),
        "envelope_sha256_hex": bytes(claim.envelope_sha256).hex(),
    }


@router.get("/v2/pending-deliveries/{delivery_id}/claim")
def fetch_claim(
    delivery_id: uuid.UUID, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        claim = claim_service.get_claim(
            db, delivery_id=delivery_id, account_user_id=principal.user_id
        )
    except Exception as exc:
        return _map_error(exc)
    return {
        "claim_id": str(claim.claim_id),
        "state": "CLAIMED",
        "claim_binding_b64": base64.b64encode(bytes(claim.claim_binding)).decode(),
        "claim_signature_69_b64": base64.b64encode(bytes(claim.claim_signature)).decode(),
        "envelope_b64": base64.b64encode(bytes(claim.envelope)).decode(),
        "envelope_sha256_hex": bytes(claim.envelope_sha256).hex(),
    }


@router.get("/v2/pending-deliveries/{delivery_id}/control")
def fetch_control(
    delivery_id: uuid.UUID, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    """Owner-scoped immutable control retrieval (additive): the exact
    published S + sender signature for new-device admission after code
    retirement. Final recipient only; claim expiry never blocks owned
    restore. Frozen R12 is untouched."""
    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        control = claim_service.get_control(
            db, delivery_id=delivery_id, account_user_id=principal.user_id
        )
    except Exception as exc:
        return _map_error(exc)
    return {
        "capsule_id": str(control["capsule_id"]),
        "delivery_target_id": str(control["delivery_target_id"]),
        "delivery_id": str(control["delivery_id"]),
        "claim_id": str(control["claim_id"]),
        "publish_statement_b64": base64.b64encode(control["publish_statement"]).decode(),
        "publish_signature_69_b64": base64.b64encode(control["publish_signature"]).decode(),
        "publish_statement_sha256_hex": control["publish_statement_sha256"].hex(),
    }


@router.post("/v2/pending-deliveries/{delivery_id}/ack")
def ack_delivery_claim(
    delivery_id: uuid.UUID, payload: AckRequest, request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        ok = claim_service.ack_claim(
            db,
            delivery_id=delivery_id,
            account_user_id=principal.user_id,
            claim_sha256=bytes.fromhex(payload.claim_sha256_hex),
            envelope_sha256=bytes.fromhex(payload.envelope_sha256_hex),
        )
    except Exception as exc:
        return _map_error(exc)
    return {"acknowledged": ok}


@router.post("/v2/gift-lookups/{reference}/continue")
def lookup_continue(
    reference: uuid.UUID, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    """Authenticated continuation (frozen R7 DTO).

    - Owner -> {"next":"sync","capsule_id"}: ordinary sync/scan.
    - Genuinely unclaimed pending ->
      {"next":"proof","gift_reference","delivery_id","capsule_id",
       "delivery_target_id","channel","claim_expires_at",
       "publish_statement_b64","publish_signature_69_b64"}: everything
      the client needs for R8 (delivery_id), R10/R11 (S snapshot carries
      D/KC/expiry/service-key; H is its hash). S is sender-signed public
      verification material — no plaintext, keys, or destination.
    - Foreign already-owned (v1 recipient or another account's claim) ->
      generic GIFT_UNAVAILABLE, never a proof branch for someone else.
    The reference alone authorizes nothing."""
    from sqlalchemy import select as _select

    from remanence.capsules.models import Capsule
    from remanence.pending.claim_models import PendingDelivery
    from remanence.pending.models import GiftLocator

    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    locator = db.get(GiftLocator, reference)
    if locator is None or locator.state != "ACTIVE":
        return _problem("GIFT_UNAVAILABLE", 404)
    owner_hash = retire_service.owner_publication_hash(
        db, capsule_id=locator.capsule_id, account_user_id=principal.user_id
    )
    if owner_hash is not None:
        return {"next": "sync", "capsule_id": str(locator.capsule_id)}
    delivery = db.scalar(
        _select(PendingDelivery).where(PendingDelivery.capsule_id == locator.capsule_id)
    )
    if delivery is not None:
        if delivery.state == "PENDING":
            if (
                delivery.publish_statement is None
                or delivery.publish_signature is None
            ):
                return _problem("GIFT_UNAVAILABLE", 404)
            return {
                "next": "proof",
                "gift_reference": str(locator.id),
                "delivery_id": str(delivery.id),
                "capsule_id": str(delivery.capsule_id),
                "delivery_target_id": str(delivery.delivery_target_id),
                "channel": delivery.channel,
                "claim_expires_at": int(delivery.claim_expires_at.timestamp()),
                "publish_statement_b64": base64.b64encode(
                    bytes(delivery.publish_statement)
                ).decode(),
                "publish_signature_69_b64": base64.b64encode(
                    bytes(delivery.publish_signature)
                ).decode(),
            }
        return _problem("GIFT_UNAVAILABLE", 404)
    if db.get(Capsule, locator.capsule_id) is not None:
        # v1 capsule owned by someone else (owner branch above missed).
        return _problem("GIFT_UNAVAILABLE", 404)
    return _problem("GIFT_UNAVAILABLE", 404)


PENDING_BLOB_MAX_BYTES = LIMITS_V1.encrypted_photo_max_ciphertext_bytes


def _blob_key(delivery_id: uuid.UUID, blob_id: uuid.UUID) -> str:
    return f"pending/{delivery_id}/{blob_id}"


@router.put("/v2/pending-deliveries/{delivery_id}/blobs/{blob_id}")
async def upload_pending_blob(
    delivery_id: uuid.UUID,
    blob_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    blob_store=Depends(get_blob_store),
    ciphertext_stager=Depends(get_ciphertext_stager),
    upload_reservations=Depends(get_upload_reservations),
):
    """R4: sender streams exactly the declared bytes through the bounded
    ciphertext stager (incremental size/hash enforcement, never joined
    in memory). A per-account upload reservation bounds outstanding
    work; a fresh locked post-await recheck (still DRAFT, same sender,
    same declaration) guards the cancel/overwrite race; staged temps
    are always cleaned up."""
    from sqlalchemy import select as _select

    from remanence.capsules.upload_reservations import (
        UploadReservationError as _ReservationError,
    )
    from remanence.pending.claim_models import PendingDelivery as _DeliveryBlob
    from remanence.storage.staging import (
        InvalidStagingExpectationError as _BadExpectation,
    )
    from remanence.storage.staging import (
        StagingHashMismatchError as _HashMismatch,
    )
    from remanence.storage.staging import (
        StagingIOError as _StagingIO,
    )
    from remanence.storage.staging import (
        StagingSizeExceededError as _SizeExceeded,
    )
    from remanence.storage.staging import (
        StagingSizeTruncatedError as _Truncated,
    )

    ctx = _gate(request, "pending_sends_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    reservation = None
    staged = None
    try:
        def _load_declared_entry() -> tuple[dict | None, JSONResponse | None]:
            delivery = db.get(_DeliveryBlob, delivery_id)
            if (
                delivery is None
                or delivery.state != "DRAFT"
                or delivery.sender_user_id != principal.user_id
            ):
                db.rollback()
                return None, _problem("GIFT_UNAVAILABLE", 404)
            found = next(
                (e for e in (delivery.blob_declarations or []) if e["blob_id"] == str(blob_id)),
                None,
            )
            db.rollback()
            if found is None or found["ciphertext_size"] <= 0:
                return None, _problem("PROTOCOL_UNSUPPORTED", 404)
            return dict(found), None

        entry, err = await anyio.to_thread.run_sync(_load_declared_entry)
        if err is not None or entry is None:
            return err
        try:
            reservation = upload_reservations.reserve(
                owner_user_id=principal.user_id,
                token=(delivery_id, blob_id),
                size=entry["ciphertext_size"],
            )
        except _ReservationError:
            return _problem("RATE_LIMITED", 429)
        try:
            staged = await ciphertext_stager.stage(
                request.stream(),
                expected_size=entry["ciphertext_size"],
                expected_sha256=entry["ciphertext_sha256_hex"],
                max_bytes=PENDING_BLOB_MAX_BYTES,
            )
        except (_SizeExceeded, _Truncated):
            return _problem("VALIDATION_FAILED", 400)
        except _HashMismatch:
            return _problem("PROTOCOL_UNSUPPORTED", 404)
        except (_BadExpectation, _StagingIO):
            return _problem("PROVIDER_UNAVAILABLE", 503)

        def _recheck_and_store() -> JSONResponse | None:
            # Post-await recheck under a fresh row lock; commit/rollback releases lock cleanly.
            try:
                fresh = db.scalar(
                    _select(_DeliveryBlob)
                    .where(_DeliveryBlob.id == delivery_id)
                    .with_for_update()
                    .execution_options(populate_existing=True),
                )
                if (
                    fresh is None
                    or fresh.state != "DRAFT"
                    or fresh.sender_user_id != principal.user_id
                ):
                    return _problem("GIFT_UNAVAILABLE", 404)
                still_declared = next(
                    (e for e in (fresh.blob_declarations or []) if e["blob_id"] == str(blob_id)),
                    None,
                )
                if (
                    still_declared is None
                    or still_declared["ciphertext_size"] != entry["ciphertext_size"]
                    or still_declared["ciphertext_sha256_hex"] != entry["ciphertext_sha256_hex"]
                ):
                    return _problem("IDEMPOTENCY_CONFLICT", 409)
            finally:
                db.rollback()
            try:
                assert staged is not None
                with staged.open_reader() as reader:
                    blob_store.put(
                        _blob_key(delivery_id, blob_id),
                        reader,
                        expected_size=entry["ciphertext_size"],
                        expected_sha256=entry["ciphertext_sha256_hex"],
                    )
            except Exception:
                return _problem("PROVIDER_UNAVAILABLE", 503)
            return None

        store_err = await anyio.to_thread.run_sync(_recheck_and_store)
        if store_err is not None:
            return store_err
        return {"blob_id": str(blob_id), "size": entry["ciphertext_size"]}
    except Exception as exc:
        return _map_error(exc)
    finally:
        if staged is not None:
            try:
                staged.cleanup()
            except Exception:
                pass
        if reservation is not None:
            reservation.release()


@router.get("/v2/pending-deliveries/{delivery_id}/manifest")
def pending_manifest(
    delivery_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    """Owner-scoped artifact manifest (S bindings): sender anytime;
    recipient only after claim. No anonymous access."""
    from remanence.pending.claim_models import PendingClaim as _ClaimManifest
    from remanence.pending.claim_models import PendingDelivery as _DeliveryManifest

    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    delivery = db.get(_DeliveryManifest, delivery_id)
    if delivery is None:
        return _problem("GIFT_UNAVAILABLE", 404)
    if principal.user_id != delivery.sender_user_id:
        claim = db.get(_ClaimManifest, delivery.delivery_target_id)
        if claim is None or claim.account_user_id != principal.user_id:
            return _problem("GIFT_UNAVAILABLE", 404)
    if not delivery.blob_declarations:
        return _problem("GIFT_UNAVAILABLE", 404)
    return {"delivery_id": str(delivery.id), "artifacts": delivery.blob_declarations}


@router.get("/v2/pending-deliveries/{delivery_id}/blobs/{blob_id}")
def download_pending_blob(
    delivery_id: uuid.UUID,
    blob_id: uuid.UUID,
    request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    blob_store=Depends(get_blob_store),
):
    """Recipient transport: sender anytime; final recipient only after
    claim. Every other principal gets generic unavailable."""
    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    from remanence.pending.claim_models import PendingClaim as _ClaimBlob
    from remanence.pending.claim_models import PendingDelivery as _DeliveryBlob

    delivery = db.get(_DeliveryBlob, delivery_id)
    if delivery is None:
        return _problem("GIFT_UNAVAILABLE", 404)
    if principal.user_id != delivery.sender_user_id:
        claim = db.get(_ClaimBlob, delivery.delivery_target_id)
        if claim is None or claim.account_user_id != principal.user_id:
            return _problem("GIFT_UNAVAILABLE", 404)
    entry = next(
        (e for e in (delivery.blob_declarations or []) if e["blob_id"] == str(blob_id)),
        None,
    )
    if entry is None:
        return _problem("GIFT_UNAVAILABLE", 404)
    try:
        info = blob_store.stat(_blob_key(delivery_id, blob_id))
        if info.size != entry["ciphertext_size"]:
            return _problem("GIFT_UNAVAILABLE", 404)
    except Exception:
        return _problem("GIFT_UNAVAILABLE", 404)
    expected_size = entry["ciphertext_size"]
    expected_sha = entry["ciphertext_sha256_hex"]

    def _stream():
        import hashlib as _hashlib

        cumulative = 0
        digest = _hashlib.sha256()
        try:
            with blob_store.open_reader(_blob_key(delivery_id, blob_id)) as reader:
                while True:
                    piece = reader.read(65536)
                    if not piece:
                        break
                    cumulative += len(piece)
                    if cumulative > expected_size:
                        break
                    digest.update(piece)
                    yield piece
        except Exception:
            return
        if cumulative != expected_size or digest.hexdigest() != expected_sha:
            # Declared Content-Length lets the client detect truncation
            # instead of accepting corrupt bytes as complete.
            return

    from fastapi.responses import StreamingResponse as _Streaming

    return _Streaming(
        _stream(),
        media_type="application/octet-stream",
        headers={"Content-Length": str(expected_size)},
    )


@router.get("/v2/pending-incoming")
def list_pending_incoming(
    request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    cursor: str | None = None,
    limit: int = 50,
    media: str | None = None,
):
    """Independent claim-time cursor owned feed (frozen DTO). v1 incoming
    never returns v2 records: separate route, separate cursor, separate
    table. Per-owner rows only (foreign accounts see an empty page, no
    oracle); no address-to-gifts index exists. Completion metadata
    survives retirement/reinstall; envelope stays fetchable via R12."""
    import base64 as _base64
    import json as _json
    from datetime import datetime as _datetime

    from sqlalchemy import select as _select

    from remanence.pending.claim_models import LocatorOpenCompletion as _Completion
    from remanence.pending.claim_models import PendingClaim as _FeedClaim
    from remanence.pending.claim_models import PendingDelivery as _FeedDelivery
    from remanence.pending.claim_models import PendingIncoming as _Feed

    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    # ADR-021, as on the v1 incoming list: media=voice reads voice notes,
    # media=video voice notes and video squares; other clients never see them.
    if media not in (None, "voice", "video"):
        return _problem("VALIDATION_FAILED", 400)
    readable = {None: set(), "voice": {4}, "video": {4, 5}}[media]
    limit = max(1, min(limit, 200))
    from remanence.users.models import User as _FeedUser

    owner = db.get(_FeedUser, principal.user_id)
    if owner is None or owner.disabled_at is not None:
        return {"items": [], "next_cursor": None}
    last_at: _datetime | None = None
    last_id: uuid.UUID | None = None
    if cursor:
        try:
            state = _json.loads(_base64.urlsafe_b64decode(cursor.encode()).decode())
            last_at = _datetime.fromisoformat(state["last_available_at"])
            last_id = uuid.UUID(state["last_id"])
        except Exception:
            return _problem("VALIDATION_FAILED", 400)
    query = (
        _select(_Feed)
        .where(_Feed.recipient_user_id == principal.user_id)
        .order_by(_Feed.available_at, _Feed.id)
        .limit(limit + 1)
    )
    if last_at is not None and last_id is not None:
        query = query.where(
            (_Feed.available_at > last_at)
            | ((_Feed.available_at == last_at) & (_Feed.id > last_id))
        )
    rows = db.scalars(query).all()
    page, has_more = rows[:limit], len(rows) > limit
    # Batch-load deliveries, claims, and completions to avoid an N+1 query storm (up to 601 queries).
    delivery_ids = [row.delivery_id for row in page]
    capsule_ids = [row.capsule_id for row in page]
    deliveries_by_id = (
        {
            d.id: d
            for d in db.scalars(_select(_FeedDelivery).where(_FeedDelivery.id.in_(delivery_ids))).all()
        }
        if delivery_ids
        else {}
    )
    target_ids = [d.delivery_target_id for d in deliveries_by_id.values()]
    claims_by_target = (
        {
            c.delivery_target_id: c
            for c in db.scalars(
                _select(_FeedClaim).where(_FeedClaim.delivery_target_id.in_(target_ids))
            ).all()
        }
        if target_ids
        else {}
    )
    completions_by_capsule = (
        {
            comp.capsule_id: comp
            for comp in db.scalars(
                _select(_Completion).where(_Completion.capsule_id.in_(capsule_ids))
            ).all()
        }
        if capsule_ids
        else {}
    )
    items: list[dict] = []
    for row in page:
        delivery = deliveries_by_id.get(row.delivery_id)
        if delivery is None:
            continue
        claim = claims_by_target.get(delivery.delivery_target_id)
        if claim is None or claim.account_user_id != principal.user_id:
            continue
        if not publication_service.declared_media(delivery.blob_declarations) <= readable:
            continue
        completion = completions_by_capsule.get(row.capsule_id)
        blobs = delivery.blob_declarations or []
        items.append(
            {
                "capsule_id": str(row.capsule_id),
                "delivery_id": str(row.delivery_id),
                "delivery_target_id": str(delivery.delivery_target_id),
                "claim_id": str(claim.claim_id),
                "available_at": int(row.available_at.timestamp()),
                "envelope_ref": f"/v2/pending-deliveries/{row.delivery_id}/claim",
                "manifest_ref": f"/v2/pending-deliveries/{row.delivery_id}/manifest",
                "blob_refs": [
                    f"/v2/pending-deliveries/{row.delivery_id}/blobs/{b['blob_id']}"
                    for b in blobs
                ],
                "completion": (
                    None
                    if completion is None
                    else {"completed_at": int(completion.completed_at.timestamp())}
                ),
            }
        )
    next_cursor = None
    if has_more and page:
        tail = page[-1]
        next_cursor = _base64.urlsafe_b64encode(
            _json.dumps(
                {"last_available_at": tail.available_at.isoformat(), "last_id": str(tail.id)}
            ).encode()
        ).decode()
    return {"items": items, "next_cursor": next_cursor}


def _gift_dto(db: Session, delivery, attempt, ctx) -> dict:
    """Released only after phone proof. Holds the server half: useless without
    the code that is on the card and never reached this server."""
    statement = publication_service.parse_statement(bytes(delivery.publish_statement))
    aad = claim_service.build_escrow_aad(
        capsule_id=delivery.capsule_id.bytes,
        delivery_target_id=delivery.delivery_target_id.bytes,
        sender_user_id=delivery.sender_user_id.bytes,
        publish_statement_sha256=bytes(delivery.publish_statement_sha256),
        address_commitment=bytes(delivery.address_commitment),
        key_commitment=bytes(delivery.key_commitment),
        claim_policy_version=1,
        claim_expires_at_epoch_seconds=statement.claim_expires_at_epoch_seconds,
    )
    seal = ctx["vault"].open_seal(
        claim_service.SealedHandle(
            vault=delivery.vault_name or "",
            key_id=delivery.vault_key_id or "",
            ciphertext=bytes(delivery.vault_ciphertext or b""),
            binding_digest_hex=delivery.vault_binding_hex or "",
        ),
        aad,
    )
    return {
        "delivery_id": str(delivery.id),
        "capsule_id": str(delivery.capsule_id),
        "delivery_target_id": str(delivery.delivery_target_id),
        "proof_id": str(attempt.id),
        "claim_expires_at": int(delivery.claim_expires_at.timestamp()),
        "publish_statement_b64": base64.b64encode(bytes(delivery.publish_statement)).decode(),
        "publish_signature_69_b64": base64.b64encode(bytes(delivery.publish_signature)).decode(),
        "card_seal_b64": base64.b64encode(seal.SerializeToString(deterministic=True)).decode(),
    }


@router.post("/v2/phone-proofs")
def start_phone_proof(
    payload: PhoneProofRequest, request: Request, background: BackgroundTasks,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    """Same answer whether or not the number has a gift (ADR-020)."""
    import time as _time

    from remanence.pending.normalize import NormalizationError, normalize_phone_destination

    ctx = _gate(request, "pending_claims_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    if payload.sms_text_version != SMS_CONSENT_TEXT_VERSION:
        return _problem("VALIDATION_FAILED", 400)
    try:
        normalized = normalize_phone_destination(payload.phone)
    except NormalizationError:
        return _problem("VALIDATION_FAILED", 400)
    if not _phone_limiter(request).check(principal.user_id, now_ts=_time.time()):
        return _problem("RATE_LIMITED", 429)
    settings = request.app.state.settings
    try:
        started = phone_proof.start_phone_proof(
            db,
            normalized_phone=normalized,
            account_user_id=principal.user_id,
            session_id=principal.session_id,
            registry_hmac_key=ctx["hmac_key"],
            destination_tag_key=ctx["hmac_key"],
            otp_key=ctx["otp_key"],
            proof_mac_key=ctx["proof_mac_key"],
            now=datetime.now(timezone.utc),
            allowed_prefixes=settings.pending_sms_country_prefixes,
            daily_sms_cap=settings.pending_sms_daily_cap,
            sms_host=settings.recovery_rp_id,
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    if started.dispatch_to is not None:
        background.add_task(
            _dispatch_sms,
            ctx.get("sms_sender"),
            attempt_id=str(started.proof_id),
            to_e164=started.dispatch_to,
            text=started.dispatch_text,
        )
    return {"proof_id": str(started.proof_id), "expires_at": int(started.expires_at.timestamp())}


@router.post("/v2/phone-proofs/{proof_id}/check")
def check_phone_proof(
    proof_id: uuid.UUID, payload: PhoneProofCheckRequest, request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_claims_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        verified = phone_proof.check_phone_proof(
            db,
            proof_id=proof_id,
            account_user_id=principal.user_id,
            session_id=principal.session_id,
            code=payload.code.strip(),
            otp_key=ctx["otp_key"],
            proof_mac_key=ctx["proof_mac_key"],
            destination_tag_key=ctx["hmac_key"],
            now=datetime.now(timezone.utc),
        )
        gifts = [_gift_dto(db, delivery, attempt, ctx) for delivery, attempt in verified]
        db.commit()
    except ProofError as exc:
        if exc.commit_counters:
            try:
                db.commit()
            except Exception:
                db.rollback()
        else:
            db.rollback()
        return _map_error(exc)
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return JSONResponse({"gifts": gifts}, headers={"Cache-Control": "no-store"})


@router.post("/v2/gift-lookups")
def gift_lookup(payload: GiftLookupRequest, request: Request, db: Session = Depends(get_db_session)):
    import time as _time

    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    if isinstance(ctx.get("vault"), card_seal.CardSealVault):
        # ADR-020: no public lookup in the card flow, gifts are found by proven phone.
        return _problem("PROTOCOL_UNSUPPORTED", 404)
    from remanence.api.rate_limit import normalize_client_key as _norm_client_key

    client_host = _norm_client_key(request.client.host if request.client is not None else None)
    if not _lookup_limiter(request).check(client_host, now_ts=_time.time()):
        return _problem("RATE_LIMITED", 429)
    try:
        canonical = normalize_code(payload.code)
    except Exception:
        return _problem("GIFT_UNAVAILABLE", 404)
    from remanence.pending.locator_store import code_hmac as _hmac

    row = locator_store.resolve_active(db, tag=_hmac(canonical, ctx["hmac_key"]))
    if row is None:
        return _problem("GIFT_UNAVAILABLE", 404)
    # Real channel from the owning delivery (ACTIVE locator always has
    # one); unknown only if storage is inconsistent (never guessed).
    from sqlalchemy import select as _select
    from remanence.pending.claim_models import PendingDelivery as _DeliveryByCapsule

    delivery = db.scalar(
        _select(_DeliveryByCapsule).where(_DeliveryByCapsule.capsule_id == row.capsule_id)
    )
    channel = delivery.channel if delivery is not None else "unknown"
    return {"gift_reference": str(row.id), "channel": channel, "hint": row.hint_mask}


@router.post("/v2/me/handle")
def set_handle(
    payload: HandleRequest, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        user = profile_service.set_first_handle(
            db, user_id=principal.user_id, handle=payload.handle
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        return _problem("HANDLE_UNAVAILABLE", 409)
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    return {"user_id": str(user.id), "handle": user.handle_normalized}


@router.post("/v2/capsules/{capsule_id}/locator-open-completion")
def locator_completion(
    capsule_id: uuid.UUID, payload: LocatorCompletionRequest, request: Request,
    db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    """Frozen R15: request {publication_sha256_hex, operation_id};
    response {capsule_id, completion:true, locator_state:'RETIRED_OPEN'}.
    Admission is read from the DB; no client readiness fields."""
    ctx = _gate(request, "pending_claims_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    try:
        pubhash = bytes.fromhex(payload.publication_sha256_hex)
    except ValueError:
        return _problem("GIFT_UNAVAILABLE", 404)
    try:
        from remanence.pending.models import GiftLocator

        locator = db.scalar(select(GiftLocator).where(GiftLocator.capsule_id == capsule_id))
        completion = retire_service.complete_locator_open(
            db,
            capsule_id=capsule_id,
            account_user_id=principal.user_id,
            publication_sha256=pubhash,
            locator_id=locator.id if locator is not None else None,
            now=datetime.now(timezone.utc),
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        return _map_error(exc)
    _ = completion
    return {"capsule_id": str(capsule_id), "completion": True, "locator_state": "RETIRED_OPEN"}


@router.get("/v2/capsules/{capsule_id}/locator-open-completion")
def locator_completion_get(
    capsule_id: uuid.UUID, request: Request, db: Session = Depends(get_db_session),
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
):
    ctx = _gate(request, "pending_protocol_enabled")
    if isinstance(ctx, JSONResponse):
        return ctx
    row = retire_service.get_completion(
        db, capsule_id=capsule_id, account_user_id=principal.user_id
    )
    if row is None:
        return _problem("GIFT_UNAVAILABLE", 404)
    return {"capsule_id": str(capsule_id), "completion": True, "locator_state": "RETIRED_OPEN"}
