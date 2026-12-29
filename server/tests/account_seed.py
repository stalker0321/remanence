"""Direct test-account seeding.

Product accounts are created only through Google + passkey atomic
registration. Tests that just need a signed-in account seed one straight
through ``RegistrationService`` (the same domain service Google onboarding
uses) and get back a session, without any public password route.

Also a pytest plugin: ``pytest_plugins = ("account_seed",)`` provides the
``client_factory`` fixture (an app on a fresh migrated Postgres database).
"""

from __future__ import annotations

import base64
import os
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from psycopg import sql
from sqlalchemy.engine import make_url
from tink.proto import ed25519_pb2, hpke_pb2, tink_pb2

from remanence.api.auth_schemas import (
    RegistrationKeyBundleRequest,
    RegistrationUserResponse,
    normalize_email,
)
from remanence.auth.registration import RegistrationService
from remanence.db.session import build_engine, build_session_factory
from remanence.main import create_app
from remanence.settings import Settings
from remanence.users.handles import normalize_handle

_ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
_HPKE_KEY = bytes(range(32))
_ED_KEY = bytes(range(32, 64))


def _hpke_public_key() -> hpke_pb2.HpkePublicKey:
    return hpke_pb2.HpkePublicKey(
        version=0,
        params=hpke_pb2.HpkeParams(
            kem=hpke_pb2.DHKEM_X25519_HKDF_SHA256,
            kdf=hpke_pb2.HKDF_SHA256,
            aead=hpke_pb2.AES_256_GCM,
        ),
        public_key=_HPKE_KEY,
    )


def _ed25519_public_key() -> ed25519_pb2.Ed25519PublicKey:
    return ed25519_pb2.Ed25519PublicKey(version=0, key_value=_ED_KEY)


def _key_data(type_url: str, value: bytes) -> tink_pb2.KeyData:
    return tink_pb2.KeyData(
        type_url=type_url,
        value=value,
        key_material_type=tink_pb2.KeyData.ASYMMETRIC_PUBLIC,
    )


def _keyset(key_data: tink_pb2.KeyData) -> tink_pb2.Keyset:
    keyset = tink_pb2.Keyset(primary_key_id=1)
    keyset.key.append(
        tink_pb2.Keyset.Key(
            key_data=key_data,
            status=tink_pb2.ENABLED,
            key_id=1,
            output_prefix_type=tink_pb2.TINK,
        )
    )
    return keyset


def _b64(data: bytes) -> str:
    return base64.b64encode(data, altchars=b"-_").decode("ascii").rstrip("=")


def valid_account_payload() -> dict:
    """Wire-shaped account: email, handle and a valid Tink public key bundle."""
    encryption = _keyset(_key_data("type.googleapis.com/google.crypto.tink.HpkePublicKey", _hpke_public_key().SerializeToString()))
    signing = _keyset(_key_data("type.googleapis.com/google.crypto.tink.Ed25519PublicKey", _ed25519_public_key().SerializeToString()))
    return {
        "email": "alice@example.com",
        "handle": "alice",
        "key_bundle": {
            "key_bundle_id": "00010203-0405-0607-0809-0a0b0c0d0e0f",
            "suite": "HPKE_X25519_HKDF_SHA256_AES256GCM__ED25519",
            "protocol_version": 1,
            "encryption_public_keyset": _b64(encryption.SerializeToString()),
            "signing_public_keyset": _b64(signing.SerializeToString()),
        },
    }


@pytest.fixture()
def client_factory(monkeypatch: pytest.MonkeyPatch):
    source = os.environ.get("REMANENCE_TEST_DATABASE_URL")
    if not source:
        pytest.skip("REMANENCE_TEST_DATABASE_URL is not set")
    url = make_url(source)
    database = f"remanence_tmp_{uuid4().hex}"
    admin: psycopg.Connection | None = None
    created = False
    try:
        admin = psycopg.connect(host=url.host, port=url.port, user=url.username, password=url.password, dbname="postgres", autocommit=True)
        admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(database)))
        created = True
        for key in list(os.environ):
            if key.upper().startswith("REMANENCE_"):
                monkeypatch.delenv(key, raising=False)
        monkeypatch.setenv("REMANENCE_MODE", "dev")
        monkeypatch.setenv("REMANENCE_DATABASE_URL", url.set(database=database).render_as_string(hide_password=False))
        monkeypatch.setenv("REMANENCE_BLOB_ROOT", "var/test-blobs")
        config = Config(str(_ALEMBIC_INI))
        config.set_main_option("path_separator", "os")
        command.upgrade(config, "head")
        settings = Settings()
        engine = build_engine(settings)
        factory = build_session_factory(engine)
        try:
            app = create_app(settings=settings, session_factory=factory)
            with TestClient(app) as client:
                yield client, factory
        finally:
            engine.dispose()
    finally:
        if admin is not None:
            try:
                if created:
                    admin.execute("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s AND pid <> pg_backend_pid()", (database,))
                    admin.execute(sql.SQL("DROP DATABASE {}").format(sql.Identifier(database)))
            finally:
                admin.close()


def seed_account(client: TestClient, payload: dict) -> dict:
    """Create the account described by ``payload`` and open a session for it.

    ``payload`` carries ``email``, ``handle`` and a wire-format ``key_bundle``
    (base64url keysets). Returns the account and session as JSON:
    ``user``, ``active_key_bundle_id``, access/refresh tokens and expiries.
    """
    bundle = RegistrationKeyBundleRequest.model_validate(payload["key_bundle"])
    factory = client.app.state.session_factory
    with factory() as session, session.begin():
        result = RegistrationService(session).register(
            email_normalized=normalize_email(payload["email"]),
            handle_normalized=None if payload["handle"] is None else normalize_handle(payload["handle"]),
            key_bundle_id=bundle.key_bundle_id,
            suite=bundle.suite,
            protocol_version=bundle.protocol_version,
            encryption_public_keyset=bundle.encryption_public_keyset,
            signing_public_keyset=bundle.signing_public_keyset,
            now=datetime.now(timezone.utc),
        )
    user = RegistrationUserResponse(
        user_id=result.user_id,
        email=result.email,
        handle=result.handle,
        created_at=result.created_at,
    )
    return {
        "user": user.model_dump(mode="json"),
        "active_key_bundle_id": str(result.active_key_bundle_id),
        "session_id": str(result.session_id),
        "access_token": result.access_token,
        "access_expires_at": result.access_expires_at.isoformat(),
        "refresh_token": result.refresh_token,
        "refresh_expires_at": result.refresh_expires_at.isoformat(),
    }
