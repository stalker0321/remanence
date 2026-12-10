"""Regression tests for Block 1 (Crypto & Pending First Gifts):
- H-Crypto-1: per-kind size caps (kinds 1..5), positive sizes, total capsule budget,
  unique blob IDs, per-kind counts, and contiguous photo ordinals in both
  `validate_declarations` and `parse_statement`.
- H-Crypto-2: `execute_claim` inspects `statement.sender_key_bundle_id` and rejects
  a delivery signed by a REVOKED bundle even when the sender has a newer ACTIVE bundle.
"""

from __future__ import annotations

import hashlib
import io
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import tink
from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"
from tink import aead, cleartext_keyset_handle, hybrid, signature, tink_config

from remanence.db.base import Base
from remanence.pending import domains
from remanence.pending.claim import ClaimError, claim_options, execute_claim
from remanence.pending.proof import check_verification, start_verification
from remanence.protocol.delivery_v2 import delivery_v2_pb2 as dv2
from remanence.pending.publication import (
    PublicationError,
    create_draft,
    finalize_delivery,
    parse_statement,
    validate_declarations,
)
from remanence.pending.routing import decide_for_send, freeze_route
from remanence.pending.vault import DevSealedVault
from remanence.users.key_models import KeyBundleStatus, UserKeyBundle
from remanence.users.models import User

tink_config.register()

NOW = datetime(2026, 11, 20, 12, 0, tzinfo=timezone.utc)
HMAC_KEY = b"\x11" * 32
EVIDENCE_KEY = b"\x22" * 32
DEST_KEY = b"\x33" * 32
DEV_VAULT_KEY = b"\x44" * 32
LOCATOR_CODE_KEY = b"\x55" * 32
ADDRESS = "recipient@example.com"


class _Keyring:
    def __init__(self) -> None:
        self.sign_handle = tink.new_keyset_handle(signature.signature_key_templates.ED25519)
        self.hpke_handle = tink.new_keyset_handle(
            hybrid.hybrid_key_templates.DHKEM_X25519_HKDF_SHA256_HKDF_SHA256_AES_256_GCM
        )
        sb = io.BytesIO()
        self.sign_handle.public_keyset_handle().write_no_secret(tink.BinaryKeysetWriter(sb))
        self.sign_pub = sb.getvalue()
        hb = io.BytesIO()
        self.hpke_handle.public_keyset_handle().write_no_secret(tink.BinaryKeysetWriter(hb))
        self.hpke_pub = hb.getvalue()

    def sign69(self, data: bytes) -> bytes:
        return self.sign_handle.primitive(signature.PublicKeySign).sign(data)

    def open_hpke(self, info: bytes, ct: bytes) -> bytes:
        return self.hpke_handle.primitive(hybrid.HybridDecrypt).decrypt(ct, info)


def _sqlite_session_factory():
    from sqlalchemy import event, inspect as sa_inspect
    from sqlalchemy.orm import Session

    import remanence.capsules.models  # noqa: F401
    import remanence.pending.claim_models  # noqa: F401
    import remanence.pending.models  # noqa: F401
    import remanence.users.key_models  # noqa: F401
    import remanence.users.models  # noqa: F401
    import remanence.users.safety_models  # noqa: F401

    engine = create_engine("sqlite+pysqlite:///:memory:", future=True)

    @event.listens_for(engine, "connect")
    def _register_pg_compat(dbapi_conn, _record):
        dbapi_conn.create_function("btrim", 1, lambda s: s.strip() if s is not None else None)
        dbapi_conn.create_function("octet_length", 1, lambda b: len(b) if b is not None else None)
        dbapi_conn.create_function("char_length", 1, lambda s: len(s) if s is not None else None)

    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.exec_driver_sql("DROP INDEX IF EXISTS uq_user_key_bundles_one_active_per_user")
        conn.exec_driver_sql(
            "CREATE UNIQUE INDEX uq_user_key_bundles_one_active_per_user "
            "ON user_key_bundles (user_id) WHERE status = 'ACTIVE'"
        )
    factory = sessionmaker(bind=engine, future=True, expire_on_commit=False)

    @event.listens_for(Base, "load", propagate=True)
    @event.listens_for(Base, "refresh", propagate=True)
    def _utc_datetimes(target, *_args):
        for col in sa_inspect(target.__class__).mapper.column_attrs:
            val = getattr(target, col.key, None)
            if isinstance(val, datetime) and val.tzinfo is None:
                setattr(target, col.key, val.replace(tzinfo=timezone.utc))

    return factory


def _make_user(session, handle: str) -> User:
    user = User(
        id=uuid.uuid4(),
        email_normalized=f"{handle}@example.com",
        handle_normalized=handle,
        handle_display=handle,
    )
    session.add(user)
    session.flush()
    return user


def _make_bundle(session, user: User, ring: _Keyring, status: KeyBundleStatus = KeyBundleStatus.ACTIVE) -> UserKeyBundle:
    bundle = UserKeyBundle(
        id=uuid.uuid4(),
        user_id=user.id,
        suite="HPKE_X25519_HKDF_SHA256_AES256GCM__ED25519",
        protocol_version=1,
        encryption_public_keyset=ring.hpke_pub,
        signing_public_keyset=ring.sign_pub,
        status=status,
    )
    session.add(bundle)
    session.flush()
    return bundle


def _make_statement(
    *,
    capsule_id: uuid.UUID,
    target_id: uuid.UUID,
    sender_id: uuid.UUID,
    sender_bundle_id: uuid.UUID,
    service_key_id: uuid.UUID,
    artifacts: list[dict],
    claim_expires_at: datetime,
) -> tuple[bytes, bytes]:
    k_handle = tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM)
    kb = io.BytesIO()
    cleartext_keyset_handle.write(tink.BinaryKeysetWriter(kb), k_handle)
    k_bytes = kb.getvalue()
    opening = dv2.AddressOpening(
        normalization_version=1,
        channel=1,
        normalized_destination=ADDRESS,
        salt=b"\xaa" * 32,
    )
    d = hashlib.sha256(
        domains.domain_prefix(domains.DELIVERY_ADDRESS_DOMAIN)
        + opening.SerializeToString(deterministic=True)
    ).digest()
    kc = hashlib.sha256(
        domains.domain_prefix(domains.DELIVERY_KEY_DOMAIN)
        + dv2.KeyCommitmentInput(
            version=1,
            capsule_id=capsule_id.bytes,
            delivery_target_id=target_id.bytes,
            capsule_aead_keyset=k_bytes,
        ).SerializeToString(deterministic=True)
    ).digest()
    stmt = dv2.PendingPublishStatementV2(
        protocol_version=2,
        capsule_id=capsule_id.bytes,
        sender_user_id=sender_id.bytes,
        sender_key_bundle_id=sender_bundle_id.bytes,
        delivery_target_id=target_id.bytes,
        address_commitment=d,
        key_commitment=kc,
        created_at_epoch_seconds=int(NOW.timestamp()),
        claim_expires_at_epoch_seconds=int(claim_expires_at.timestamp()),
        claim_policy_version=1,
        claim_signing_key_id=service_key_id.bytes,
        artifacts=[
            dv2.ArtifactBindingV2(
                blob_id=uuid.UUID(a["blob_id"]).bytes,
                kind=a["kind"],
                ordinal=a["ordinal"],
                ciphertext_size=a["ciphertext_size"],
                ciphertext_sha256=bytes.fromhex(a["ciphertext_sha256_hex"]),
            )
            for a in artifacts
        ],
    )
    stmt_raw = stmt.SerializeToString(deterministic=True)
    escrow = dv2.PendingEscrowPlaintextV1(
        escrow_version=1,
        capsule_protocol_version=2,
        capsule_id=capsule_id.bytes,
        delivery_target_id=target_id.bytes,
        sender_user_id=sender_id.bytes,
        publish_statement_sha256=hashlib.sha256(stmt_raw).digest(),
        address_commitment=d,
        key_commitment=kc,
        claim_expires_at_epoch_seconds=int(claim_expires_at.timestamp()),
        capsule_aead_keyset=k_bytes,
        address_opening=opening,
    ).SerializeToString(deterministic=True)
    return stmt_raw, escrow


def test_h_crypto_1_parse_statement_and_declarations_enforce_all_caps() -> None:
    def make_stmt_with(artifacts: list[dict]) -> bytes:
        stmt_raw, _ = _make_statement(
            capsule_id=uuid.uuid4(),
            target_id=uuid.uuid4(),
            sender_id=uuid.uuid4(),
            sender_bundle_id=uuid.uuid4(),
            service_key_id=uuid.uuid4(),
            artifacts=artifacts,
            claim_expires_at=NOW + timedelta(days=30),
        )
        return stmt_raw

    def entry(kind: int, ordinal: int = -1, size: int = 128, blob_id: str | None = None) -> dict:
        return {
            "blob_id": blob_id or str(uuid.uuid4()),
            "kind": kind,
            "ordinal": ordinal,
            "ciphertext_size": size,
            "ciphertext_sha256_hex": "ab" * 32,
        }

    # Valid canonical layout passes both validate_declarations and parse_statement
    valid = [entry(1), entry(2), entry(3, 0), entry(3, 1), entry(3, 2)]
    assert len(validate_declarations(valid)) == 5
    assert len(parse_statement(make_stmt_with(valid)).artifacts) == 5

    # Invalid cases must be rejected by both validate_declarations and parse_statement
    dup_id = str(uuid.uuid4())
    invalid_sets = [
        [entry(1, size=1_048_577)],  # recognition manifest > 1 MiB
        [entry(2, size=65_537)],  # content manifest > 64 KiB
        [entry(3, 0, size=8_388_642)],  # photo > 8 MiB + 33
        [entry(3, 0, size=0)],  # zero-byte blob
        [entry(1, blob_id=dup_id), entry(2, blob_id=dup_id)],  # duplicate blob_id
        [entry(3, 0), entry(3, 0)],  # duplicate photo ordinal
        [
            entry(3, 0, size=8_388_641),
            entry(3, 1, size=8_388_641),
            entry(3, 2, size=8_388_641),
            entry(3, 3, size=8_388_641),
            entry(3, 4, size=8_388_641),
            entry(5, size=6_291_489),  # exceeds 44_040_192 total capsule budget
        ],
    ]
    for bad in invalid_sets:
        with pytest.raises(PublicationError):
            validate_declarations(bad)
        with pytest.raises(PublicationError):
            parse_statement(make_stmt_with(bad))


def test_h_crypto_2_execute_claim_rejects_revoked_sender_bundle_with_newer_active() -> None:
    session_factory = _sqlite_session_factory()
    service_ring = _Keyring()
    service_key_id = uuid.uuid4()
    with session_factory() as session:
        sender = _make_user(session, "senderrev")
        old_ring = _Keyring()
        old_bundle = _make_bundle(session, sender, old_ring)
        recipient = _make_user(session, "recrev")
        rec_ring = _Keyring()
        rec_bundle = _make_bundle(session, recipient, rec_ring)
        session.commit()

        decision = decide_for_send(
            session, destination_kind="email", normalized_destination=ADDRESS,
            active_bundle_id=None, hmac_key=HMAC_KEY,
            evidence_key=EVIDENCE_KEY, sender_user_id=sender.id,
        )
        route = freeze_route(
            session, sender_user_id=sender.id, capsule_id=uuid.uuid4(),
            destination_kind="email", normalized_destination=ADDRESS,
            destination_key_32=DEST_KEY, destination_key_mode="test", hmac_key=HMAC_KEY,
            decision=decision, now=NOW, pending_sends_enabled=True,
        )
        declarations = [
            {"blob_id": str(uuid.uuid4()), "kind": 1, "ordinal": -1, "ciphertext_size": 100, "ciphertext_sha256_hex": "ab" * 32},
            {"blob_id": str(uuid.uuid4()), "kind": 2, "ordinal": -1, "ciphertext_size": 100, "ciphertext_sha256_hex": "cd" * 32},
            {"blob_id": str(uuid.uuid4()), "kind": 3, "ordinal": 0, "ciphertext_size": 100, "ciphertext_sha256_hex": "ef" * 32},
        ]
        expires = NOW + timedelta(days=180)
        delivery = create_draft(
            session, sender_user_id=sender.id, capsule_id=route.capsule_id,
            delivery_target_id=decision.delivery_target_id, route_id=route.id,
            channel="email", claim_expires_at=expires,
            declarations=declarations, now=NOW, pending_sends_enabled=True,
        )
        session.commit()
        delivery_id = delivery.id
        capsule_id = delivery.capsule_id
        target_id = delivery.delivery_target_id
        session.expunge_all()
        stmt_raw, escrow_raw = _make_statement(
            capsule_id=capsule_id, target_id=target_id,
            sender_id=sender.id, sender_bundle_id=old_bundle.id,
            service_key_id=service_key_id, artifacts=declarations,
            claim_expires_at=expires.replace(microsecond=0),
        )
        sig = old_ring.sign69(domains.domain_prefix(domains.PENDING_PUBLISH_DOMAIN) + stmt_raw)
        vault = DevSealedVault(mode="test", key_id="rev-test", key_32=DEV_VAULT_KEY)
        finalize_delivery(
            session, delivery_id=delivery_id, principal_user_id=sender.id,
            statement_raw=stmt_raw, signature_69=sig, escrow_payload_raw=escrow_raw,
            vault=vault, expected_service_key_id=service_key_id, locator_hmac_key=HMAC_KEY,
            locator_code_key_32=LOCATOR_CODE_KEY, locator_code_key_mode="test",
            hint_mask="r***@example.com", now=NOW, clock=lambda: NOW,
        )
        # Revoke the bundle that signed the delivery and create a brand-new ACTIVE bundle.
        revoked_bundle = session.get(UserKeyBundle, old_bundle.id)
        assert revoked_bundle is not None
        revoked_bundle.status = KeyBundleStatus.REVOKED
        session.flush()
        _make_bundle(session, sender, _Keyring(), status=KeyBundleStatus.ACTIVE)
        session.commit()
        session.expunge_all()

        rec_session_id = uuid.uuid4()
        attempt_id = uuid.uuid4()
        sent_codes: list[str] = []

        class _CaptureEmailSender:
            def send(self, *, attempt_id: str, stored_destination: str, code: str, locale: str) -> str:
                sent_codes.append(code)
                return f"msg-{attempt_id}"

        attempt = start_verification(
            session, delivery_id=delivery_id, account_user_id=recipient.id,
            session_id=rec_session_id, confirm_destination=ADDRESS,
            destination_key_32=DEST_KEY, destination_tag_key=HMAC_KEY,
            registry_hmac_key=HMAC_KEY, otp_key=HMAC_KEY, proof_mac_key=EVIDENCE_KEY,
            email_sender=_CaptureEmailSender(), sms_provider=None, locale="en",
            now=NOW, attempt_id=attempt_id, code_supplier=lambda: "123456",
        )
        proof = check_verification(
            session, attempt_id=attempt.id, delivery_id=delivery_id,
            account_user_id=recipient.id, session_id=rec_session_id,
            code=sent_codes[0], otp_key=HMAC_KEY, sms_provider=None,
            proof_mac_key=EVIDENCE_KEY, now=NOW,
        )
        challenge, hpke_ct, challenge_bytes = claim_options(
            session, delivery_id=delivery_id, account_user_id=recipient.id,
            session_id=rec_session_id, attempt_id=proof.id, now=NOW,
            service_key_id=service_key_id,
        )
        nonce = rec_ring.open_hpke(
            domains.domain_prefix(domains.CLAIM_CHALLENGE_DOMAIN) + challenge_bytes,
            hpke_ct,
        )
        op_id = uuid.uuid4()
        intent = dv2.ClaimIntentV2(
            intent_version=1, operation_id=op_id.bytes,
            capsule_id=capsule_id.bytes,
            delivery_target_id=target_id.bytes,
            publish_statement_sha256=hashlib.sha256(stmt_raw).digest(),
            proof_id=proof.id.bytes, challenge_id=challenge.id.bytes,
            recipient_user_id=recipient.id.bytes,
            recipient_key_bundle_id=rec_bundle.id.bytes,
            session_id=rec_session_id.bytes,
            nonce=nonce, nonce_sha256=hashlib.sha256(nonce).digest(),
            bind_alias=True,
        ).SerializeToString(deterministic=True)
        intent_sig = rec_ring.sign69(domains.domain_prefix(domains.CLAIM_INTENT_DOMAIN) + intent)

        with pytest.raises(ClaimError) as exc_info:
            execute_claim(
                session, delivery_id=delivery_id,
                intent_raw=intent, intent_signature_69=intent_sig,
                operation_id=op_id, principal_account_id=recipient.id,
                principal_session_id=rec_session_id,
                vault=vault, service_signer=service_ring.sign_handle,
                service_key_id=service_key_id,
                alias_evidence_key=EVIDENCE_KEY, alias_evidence_method="email_otp",
                proof_mac_key=EVIDENCE_KEY, now=NOW, clock=lambda: NOW,
            )
        assert exc_info.value.code == "ADDRESS_UNAVAILABLE"
