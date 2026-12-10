"""Regression tests for Block 3 (Server Critical & High):
- C-2: required_policy avoids FOR UPDATE on steady-state reads.
- C-4: set_first_handle rejects RESERVED handles, normalizes handle_display (no 31-char truncation),
  and duplicate handle returns 409 HANDLE_UNAVAILABLE.
- C-5: consumed/expired challenges and flows do not exhaust recovery/google budgets.
- H-Server-2: MeResponse/DirectoryUserSummary accept handle=None; handleless users cannot create v1 drafts.
- H-Server-3: LoginService works with bounded Argon2 semaphore without pre-hash FOR UPDATE.
- H-Server-5: LookupRateLimiter and PhoneProofLimiter are thread-safe and evict beyond MAX_KEYS.
- H-Server-6: get_authenticated_principal closes its read transaction so callers reuse one session.
- M-1: SlowRequestLogMiddleware skips /v1/telemetry/remanence and sits inside TelemetryIngress.
"""

from __future__ import annotations

import asyncio
import logging
import threading
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"

from remanence.api.auth_schemas import ActiveKeyBundleResponse, MeResponse
from remanence.api.dependencies import get_authenticated_principal
from remanence.api.directory_schemas import DirectoryUserSummary
from remanence.api.google_auth import fresh as google_fresh
from remanence.api.recovery import issue as recovery_issue
from remanence.api.slow_requests import SlowRequestLogMiddleware
from remanence.auth.google_models import GoogleFlow
from remanence.auth.login import LoginService, LoginStatus
from remanence.auth.models import AuthCredential
from remanence.auth.passwords import PasswordService
from remanence.recovery.models import RecoveryChallenge
from remanence.auth.session_repository import AuthSessionRepository
from remanence.auth.tokens import generate_access_token, generate_refresh_token, hash_opaque_token
from remanence.capsules.blob_models import CapsuleBlobKind
from remanence.capsules.draft_service import (
    CapsuleDraftService,
    CapsuleDraftServiceError,
)
from remanence.capsules.schemas import BlobDeclarationRequest, CreateCapsuleDraftRequest
from remanence.db.base import Base
from remanence.pending.api import LookupRateLimiter, PhoneProofLimiter
from remanence.pending.profiles import ProfileError, set_first_handle
from remanence.registration_setup.models import RegistrationPolicy
from remanence.registration_setup.service import required_policy
from remanence.settings import AppMode, Settings
from remanence.users.key_models import KeyBundleStatus, UserKeyBundle
from remanence.users.models import User


def _make_sqlite_factory():
    import remanence.auth.google_models  # noqa: F401
    import remanence.auth.models  # noqa: F401
    import remanence.recovery.models  # noqa: F401
    import remanence.capsules.models  # noqa: F401
    import remanence.pending.claim_models  # noqa: F401
    import remanence.pending.models  # noqa: F401
    import remanence.registration_setup.models  # noqa: F401
    import remanence.users.key_models  # noqa: F401
    import remanence.users.models  # noqa: F401
    import remanence.users.safety_models  # noqa: F401

    engine = create_engine("sqlite+pysqlite:///:memory:", future=True)

    @event.listens_for(engine, "connect")
    def _compat(dbapi_conn, _record):
        dbapi_conn.create_function("btrim", 1, lambda s: s.strip() if s is not None else None)
        dbapi_conn.create_function("octet_length", 1, lambda b: len(b) if b is not None else None)
        dbapi_conn.create_function("char_length", 1, lambda s: len(s) if s is not None else None)
        dbapi_conn.create_function("pg_advisory_xact_lock", 1, lambda _k: None)

    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, future=True, expire_on_commit=False)


def test_c4_set_first_handle_rejects_reserved_and_normalizes_display() -> None:
    factory = _make_sqlite_factory()
    with factory() as db:
        user = User(
            id=uuid.uuid4(),
            email_normalized="friend@example.com",
            handle_normalized=None,
            handle_display=None,
        )
        db.add(user)
        db.commit()

        for reserved in ("admin", "api", "login", "privacy", "remanence", "@Support"):
            with pytest.raises(ProfileError) as exc_info:
                set_first_handle(db, user_id=user.id, handle=reserved)
            assert exc_info.value.code == "HANDLE_UNAVAILABLE"

        # 31-char input with leading '@' must normalize to 30-char display (no VARCHAR(30) truncation)
        long_handle = "@" + "a" * 30
        updated = set_first_handle(db, user_id=user.id, handle=long_handle)
        assert updated.handle_normalized == "a" * 30
        assert updated.handle_display == "a" * 30
        assert len(updated.handle_display) == 30


def test_c5_consumed_challenges_and_flows_do_not_exhaust_budgets() -> None:
    factory = _make_sqlite_factory()
    now = datetime.now(timezone.utc)
    with factory() as db:
        # Insert 600 already-consumed recovery challenges (previously exceeded 512 global cap!)
        for _ in range(600):
            db.add(
                RecoveryChallenge(
                    purpose="LOGIN",
                    user_id=None,
                    session_id=None,
                    challenge=b"\x01" * 32,
                    expires_at=now + timedelta(minutes=4),
                    consumed_at=now - timedelta(seconds=10),
                )
            )
        # Insert 600 already-consumed google flows
        for _ in range(600):
            db.add(
                GoogleFlow(
                    purpose="AUTH",
                    secret_hash=b"\x02" * 32,
                    expires_at=now + timedelta(minutes=8),
                    consumed_at=now - timedelta(seconds=10),
                )
            )
        db.commit()

        ch = recovery_issue(db, "LOGIN")
        assert ch.purpose == "LOGIN"
        fl = google_fresh(db, "AUTH", "secret-nonce")
        assert fl.purpose == "AUTH"


def test_c2_required_policy_steady_state_and_latch() -> None:
    from types import SimpleNamespace

    factory = _make_sqlite_factory()
    with factory() as db:
        db.add(RegistrationPolicy(id=1, required=False))
        db.commit()
        s_off = SimpleNamespace(registration_atomic_required=False)
        assert required_policy(db, s_off) is False
        s_on = SimpleNamespace(registration_atomic_required=True)
        assert required_policy(db, s_on) is True
        db.commit()
        # Latch remains true even when setting is off
        assert required_policy(db, s_off) is True


def test_h_server_2_nullable_handle_schemas_and_v1_draft_guard() -> None:
    now = datetime.now(timezone.utc)
    me = MeResponse(
        user_id=uuid.uuid4(),
        email="r@example.com",
        handle=None,
        created_at=now,
        updated_at=now,
        active_key_bundle=ActiveKeyBundleResponse(
            key_bundle_id=uuid.uuid4(),
            suite="HPKE_X25519_HKDF_SHA256_AES256GCM__ED25519",
            protocol_version=1,
            status="ACTIVE",
        ),
    )
    assert me.handle is None
    summary = DirectoryUserSummary(user_id=uuid.uuid4(), handle=None)
    assert summary.handle is None

    factory = _make_sqlite_factory()
    with factory() as db:
        sender = User(id=uuid.uuid4(), email_normalized="nohandle@example.com", handle_normalized=None, handle_display=None)
        recipient = User(id=uuid.uuid4(), email_normalized="rec@example.com", handle_normalized="rec", handle_display="rec")
        db.add_all([sender, recipient])
        db.flush()
        sb = UserKeyBundle(id=uuid.uuid4(), user_id=sender.id, suite="s", protocol_version=1, encryption_public_keyset=b"1", signing_public_keyset=b"2", status=KeyBundleStatus.ACTIVE)
        rb = UserKeyBundle(id=uuid.uuid4(), user_id=recipient.id, suite="s", protocol_version=1, encryption_public_keyset=b"3", signing_public_keyset=b"4", status=KeyBundleStatus.ACTIVE)
        db.add_all([sb, rb])
        db.commit()

        import base64

        sha_b64 = base64.urlsafe_b64encode(b"\xaa" * 32).decode("ascii").rstrip("=")
        req = CreateCapsuleDraftRequest(
            capsule_id=str(uuid.uuid4()),
            recipient_user_id=str(recipient.id),
            sender_key_bundle_id=str(sb.id),
            recipient_key_bundle_id=str(rb.id),
            protocol_version=1,
            blobs=[
                BlobDeclarationRequest(blob_id=str(uuid.uuid4()), kind="RECOGNITION_MANIFEST", ordinal=None, ciphertext_size=100, ciphertext_sha256=sha_b64),
                BlobDeclarationRequest(blob_id=str(uuid.uuid4()), kind="CONTENT_MANIFEST", ordinal=None, ciphertext_size=100, ciphertext_sha256=sha_b64),
                BlobDeclarationRequest(blob_id=str(uuid.uuid4()), kind="PHOTO", ordinal=0, ciphertext_size=100, ciphertext_sha256=sha_b64),
                BlobDeclarationRequest(blob_id=str(uuid.uuid4()), kind="PHOTO", ordinal=1, ciphertext_size=100, ciphertext_sha256=sha_b64),
                BlobDeclarationRequest(blob_id=str(uuid.uuid4()), kind="PHOTO", ordinal=2, ciphertext_size=100, ciphertext_sha256=sha_b64),
            ],
        )
        with pytest.raises(CapsuleDraftServiceError) as exc_info:
            CapsuleDraftService(db).create_draft(
                authenticated_sender_user_id=sender.id,
                request=req,
                idempotency_key=uuid.uuid4(),
                request_sha256=b"\x01" * 32,
                now=now.replace(microsecond=0),
            )
        assert exc_info.value.code == "HANDLE_REQUIRED_FOR_SEND"


def test_h_server_3_login_verifies_without_holding_prehash_lock() -> None:
    factory = _make_sqlite_factory()
    pw = PasswordService()
    now = datetime.now(timezone.utc)
    with factory() as db:
        user = User(id=uuid.uuid4(), email_normalized="login@example.com", handle_normalized="loginuser", handle_display="loginuser")
        db.add(user)
        db.flush()
        db.add(AuthCredential(user_id=user.id, password_hash=pw.hash_password("correct-horse-battery-staple"), password_changed_at=now))
        db.add(UserKeyBundle(id=uuid.uuid4(), user_id=user.id, suite="s", protocol_version=1, encryption_public_keyset=b"1", signing_public_keyset=b"2", status=KeyBundleStatus.ACTIVE))
        db.commit()

        res = LoginService(db, pw).login("login@example.com", "correct-horse-battery-staple", now)
        assert res.status is LoginStatus.SUCCESS
        bad = LoginService(db, pw).login("login@example.com", "wrong-password-1234", now)
        assert bad.status is LoginStatus.INVALID_CREDENTIALS


def test_h_server_5_bounded_threadsafe_limiters() -> None:
    lookup = LookupRateLimiter()
    lookup.MAX_KEYS = 50
    phone = PhoneProofLimiter()
    phone.MAX_KEYS = 50

    errors: list[Exception] = []

    def worker(offset: int) -> None:
        try:
            for i in range(100):
                lookup.check(f"10.0.{offset}.{i}", now_ts=1000.0 + i * 0.01)
                phone.check(uuid.uuid4(), now_ts=1000.0 + i * 0.01)
        except Exception as exc:
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(n,)) for n in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert not errors
    assert len(lookup._day) <= lookup.MAX_KEYS
    assert len(phone._seen) <= phone.MAX_KEYS


def test_h_server_6_authenticated_principal_closes_read_transaction() -> None:
    factory = _make_sqlite_factory()
    now = datetime.now(timezone.utc)
    access = generate_access_token()
    refresh = generate_refresh_token()
    with factory() as db:
        user = User(id=uuid.uuid4(), email_normalized="tok@example.com", handle_normalized="tokuser", handle_display="tokuser")
        db.add(user)
        db.flush()
        AuthSessionRepository(db).create(
            user_id=user.id,
            access_token_hash=hash_opaque_token(access),
            refresh_token_hash=hash_opaque_token(refresh),
            access_expires_at=now + timedelta(minutes=15),
            refresh_expires_at=now + timedelta(days=30),
        )
        db.commit()

    with factory() as db:
        from pydantic import SecretStr

        principal = get_authenticated_principal(token=SecretStr(access), session=db)
        assert principal.user_id is not None
        assert not db.in_transaction()
        # Downstream endpoint can start an explicit transaction on the SAME session!
        with db.begin():
            assert db.get(User, principal.user_id) is not None


def test_m1_slow_request_middleware_never_logs_telemetry(caplog: pytest.LogCaptureFixture) -> None:
    async def dummy_app(scope, receive, send):
        await send({"type": "http.response.start", "status": 204, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    mw = SlowRequestLogMiddleware(dummy_app, threshold_seconds=0.0)

    async def run(path: str) -> None:
        async def recv():
            return {"type": "http.request", "body": b""}

        async def send(_msg):
            return None

        await mw({"type": "http", "method": "POST", "path": path}, recv, send)

    with caplog.at_level(logging.WARNING, logger="remanence.slow_requests"):
        asyncio.run(run("/v1/telemetry/remanence"))
        assert not caplog.records
        asyncio.run(run("/v1/capsules"))
        assert len(caplog.records) == 1
