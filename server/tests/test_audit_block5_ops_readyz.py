"""Regression tests for Block 5: /readyz readiness probe and repo ops hardening."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from remanence.main import create_app
from remanence.settings import AppMode, Settings
from remanence.storage import LocalFileBlobStore


REPO_ROOT = Path(__file__).resolve().parents[2]


class _BrokenSessionFactory:
    def __call__(self):
        raise RuntimeError("db connection refused: secret-dsn-should-not-leak")


def test_readyz_returns_200_when_db_and_storage_are_ready(tmp_path: Path) -> None:
    engine = create_engine("sqlite:///:memory:")
    factory = sessionmaker(bind=engine)
    blob_store = LocalFileBlobStore(tmp_path / "blobs")
    app = create_app(
        Settings(mode=AppMode.TEST),
        session_factory=factory,
        blob_store=blob_store,
    )
    with TestClient(app) as client:
        resp = client.get("/readyz")
    engine.dispose()

    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store"
    assert resp.json() == {
        "status": "ok",
        "checks": {"db": "ok", "storage": "ok", "pending_registry": "ok"},
    }


def test_readyz_returns_503_when_db_fails_without_leaking_error(tmp_path: Path) -> None:
    blob_store = LocalFileBlobStore(tmp_path / "blobs")
    app = create_app(
        Settings(mode=AppMode.TEST),
        session_factory=_BrokenSessionFactory(),
        blob_store=blob_store,
    )
    with TestClient(app) as client:
        resp = client.get("/readyz")

    assert resp.status_code == 503
    assert "secret-dsn" not in resp.text
    assert resp.json() == {
        "status": "unready",
        "checks": {"db": "unready", "storage": "ok", "pending_registry": "ok"},
    }


def test_readyz_returns_503_when_storage_missing_or_removed(tmp_path: Path) -> None:
    engine = create_engine("sqlite:///:memory:")
    factory = sessionmaker(bind=engine)
    app = create_app(Settings(mode=AppMode.TEST), session_factory=factory)
    with TestClient(app) as client:
        resp = client.get("/readyz")
    engine.dispose()

    assert resp.status_code == 503
    assert resp.json() == {
        "status": "unready",
        "checks": {"db": "ok", "storage": "unready", "pending_registry": "ok"},
    }


def test_readyz_returns_503_when_pending_enabled_but_registry_not_ready(tmp_path: Path) -> None:
    engine = create_engine("sqlite:///:memory:")
    factory = sessionmaker(bind=engine)
    blob_store = LocalFileBlobStore(tmp_path / "blobs")
    settings = Settings(mode=AppMode.TEST)
    app = create_app(settings, session_factory=factory, blob_store=blob_store)
    with TestClient(app) as client:
        # Simulate pending enabled with failed/incomplete registry backfill
        app.state.settings = Settings(
            mode=AppMode.TEST,
            pending_protocol_enabled=True,
            pending_hmac_secret="x" * 32,
        )
        app.state.pending_registry_ready = False
        resp_unready = client.get("/readyz")
        app.state.pending_registry_ready = True
        resp_ready = client.get("/readyz")
    engine.dispose()

    assert resp_unready.status_code == 503
    assert resp_unready.json()["checks"]["pending_registry"] == "unready"
    assert resp_ready.status_code == 200
    assert resp_ready.json()["checks"]["pending_registry"] == "ok"


def test_backup_script_syntax_and_fails_closed_without_encryption_config(tmp_path: Path) -> None:
    script = REPO_ROOT / "deploy" / "backup-prod.sh"
    syntax = subprocess.run(["bash", "-n", str(script)], capture_output=True, text=True, check=False)
    assert syntax.returncode == 0, syntax.stderr

    # Must fail closed immediately before invoking docker/tar/ssh when no encryption key is configured
    clean_env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": str(tmp_path),
        "REMANENCE_BACKUP_DIR": str(tmp_path / "daily"),
    }
    res = subprocess.run(["bash", str(script)], env=clean_env, capture_output=True, text=True, check=False)
    assert res.returncode != 0
    assert "refusing unencrypted backup" in res.stderr


def test_ops_files_compose_build_and_maintenance_systemd_units() -> None:
    compose = (REPO_ROOT / "compose.yaml").read_text(encoding="utf-8")
    migrate_section = compose.split("\n  migrate:\n", 1)[1].split("\n  api:\n", 1)[0]
    assert "build:" in migrate_section
    assert "context: ./server" in migrate_section
    assert "/readyz" in compose

    service = (REPO_ROOT / "deploy" / "remanence-maintenance.service").read_text(encoding="utf-8")
    timer = (REPO_ROOT / "deploy" / "remanence-maintenance.timer").read_text(encoding="utf-8")
    assert "python -m remanence.maintenance" in service
    assert "SuccessExitStatus=0 2" in service
    assert "ProtectSystem=strict" in service
    assert "OnCalendar=" in timer
    assert "Persistent=true" in timer
