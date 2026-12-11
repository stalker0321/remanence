"""Regression tests for Block 6: IPv6 /64 rate limiting, recovery 422 validation, and maintenance housekeeping."""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from pydantic import ValidationError
from sqlalchemy import create_engine, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker

from remanence import maintenance
from remanence.api.rate_limit import TokenBucketLimiter, normalize_client_key
from remanence.api.recovery import VerifyRequest
from remanence.auth.google_models import GoogleFlow
from remanence.db.base import Base
from remanence.recovery.models import RecoveryChallenge
from remanence.telemetry.models import AnonymousTelemetryReport


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_type, _compiler, **_kw):
    return "JSON"


def test_ipv6_addresses_in_same_64_share_rate_limit_bucket() -> None:
    k1 = normalize_client_key("2001:db8:abcd:0012::1")
    k2 = normalize_client_key("2001:db8:abcd:12:ffff:ffff:ffff:ffff")
    k_other = normalize_client_key("2001:db8:abcd:13::1")
    assert k1 == k2 == "2001:db8:abcd:12::/64"
    assert k1 != k_other
    assert normalize_client_key("::ffff:192.0.2.10") == "192.0.2.10"
    assert normalize_client_key("192.0.2.10") == "192.0.2.10"
    assert normalize_client_key("testclient") == "testclient"
    assert normalize_client_key(None) == "unknown"

    limiter = TokenBucketLimiter(per_minute=10, burst=2, clock=lambda: 100.0)
    assert limiter.check(("recovery", k1))[0] is True
    assert limiter.check(("recovery", k2))[0] is True
    assert limiter.check(("recovery", k2))[0] is False  # same /64 exhausted
    assert limiter.check(("recovery", k_other))[0] is True  # different /64 unaffected


def test_recovery_verify_request_rejects_missing_or_non_dict_client_data_as_validation_error() -> None:
    with pytest.raises(ValidationError):
        VerifyRequest(
            flow="flow-1",
            response={
                "id": "AAAA",
                "rawId": "AAAA",
                "type": "public-key",
                "clientExtensionResults": {},
                "response": {},
            },
        )
    # Valid base64url for JSON array "[]" -> must raise ValidationError, not AttributeError
    with pytest.raises(ValidationError):
        VerifyRequest(
            flow="flow-1",
            response={
                "id": "AAAA",
                "rawId": "AAAA",
                "type": "public-key",
                "clientExtensionResults": {},
                "response": {"clientDataJSON": "W10"},
            },
        )


def test_maintenance_housekeeping_cleans_staging_ceremonies_and_telemetry(tmp_path: Path) -> None:
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(
        engine,
        tables=[
            GoogleFlow.__table__,
            RecoveryChallenge.__table__,
            AnonymousTelemetryReport.__table__,
        ],
    )
    factory = sessionmaker(bind=engine)
    now = datetime(2026, 12, 11, 20, 0, tzinfo=timezone.utc)

    # 1. Seed stale vs fresh staging files + unrelated file + symlink
    staging = tmp_path / ".staging"
    staging.mkdir()
    old_file = staging / ".remanence-staging-old"
    old_file.write_bytes(b"stale")
    old_ts = (now - timedelta(hours=25)).timestamp()
    os.utime(old_file, (old_ts, old_ts))

    fresh_file = staging / ".remanence-staging-fresh"
    fresh_file.write_bytes(b"fresh")
    fresh_ts = (now - timedelta(hours=1)).timestamp()
    os.utime(fresh_file, (fresh_ts, fresh_ts))

    unrelated = staging / "keep.txt"
    unrelated.write_bytes(b"keep")
    os.utime(unrelated, (old_ts, old_ts))

    target = tmp_path / "outside.txt"
    target.write_bytes(b"outside")
    symlink = staging / ".remanence-staging-link"
    symlink.symlink_to(target)

    # 2. Seed old vs active GoogleFlow & RecoveryChallenge, plus 12 telemetry rows (target=5)
    old_flow_id = uuid.uuid4()
    fresh_flow_id = uuid.uuid4()
    old_chal_id = uuid.uuid4()
    fresh_chal_id = uuid.uuid4()
    with factory() as s:
        s.add(
            GoogleFlow(
                id=old_flow_id,
                purpose="login",
                secret_hash=b"\x01" * 32,
                expires_at=now - timedelta(hours=30),
            )
        )
        s.add(
            GoogleFlow(
                id=fresh_flow_id,
                purpose="login",
                secret_hash=b"\x02" * 32,
                expires_at=now + timedelta(minutes=5),
            )
        )
        s.add(
            RecoveryChallenge(
                id=old_chal_id,
                purpose="login",
                challenge=b"\x03" * 32,
                expires_at=now - timedelta(hours=30),
            )
        )
        s.add(
            RecoveryChallenge(
                id=fresh_chal_id,
                purpose="login",
                challenge=b"\x04" * 32,
                expires_at=now + timedelta(minutes=5),
            )
        )
        for i in range(12):
            s.add(AnonymousTelemetryReport(payload={"seq": i}))
        s.commit()

    emitted: list[str] = []
    report = maintenance.run_housekeeping(
        factory,
        staging,
        now=now,
        emit=emitted.append,
        telemetry_target_rows=5,
    )

    assert report.exit_code == maintenance.EXIT_OK
    assert not old_file.exists()
    assert fresh_file.exists()
    assert unrelated.exists()
    assert symlink.is_symlink() and target.exists()

    with factory() as s:
        assert s.get(GoogleFlow, old_flow_id) is None
        assert s.get(GoogleFlow, fresh_flow_id) is not None
        assert s.get(RecoveryChallenge, old_chal_id) is None
        assert s.get(RecoveryChallenge, fresh_chal_id) is not None
        assert s.scalar(select(func.count()).select_from(AnonymousTelemetryReport)) == 5

    engine.dispose()
