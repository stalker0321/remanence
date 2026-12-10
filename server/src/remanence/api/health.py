"""Liveness (/healthz) and readiness (/readyz) routes."""

from __future__ import annotations

from pathlib import Path
from typing import Literal

import anyio
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text


class HealthResponse(BaseModel):
    status: Literal["ok"]


class ReadinessChecks(BaseModel):
    db: Literal["ok", "unready"]
    storage: Literal["ok", "unready"]
    pending_registry: Literal["ok", "unready"]


class ReadinessResponse(BaseModel):
    status: Literal["ok", "unready"]
    checks: ReadinessChecks


router = APIRouter()


@router.get("/healthz", response_model=HealthResponse)
def healthz() -> HealthResponse:
    return HealthResponse(status="ok")


def _check_readiness_sync(app_state: object) -> ReadinessChecks:
    # 1. Database connectivity
    db_status: Literal["ok", "unready"] = "unready"
    session_factory = getattr(app_state, "session_factory", None)
    if session_factory is not None:
        try:
            with session_factory() as session:
                session.execute(text("SELECT 1"))
            db_status = "ok"
        except Exception:
            db_status = "unready"

    # 2. Blob storage availability
    storage_status: Literal["ok", "unready"] = "unready"
    blob_store = getattr(app_state, "blob_store", None)
    if blob_store is not None:
        root = getattr(blob_store, "root", None)
        if root is None:
            storage_status = "ok"
        else:
            try:
                if Path(root).is_dir():
                    storage_status = "ok"
            except OSError:
                storage_status = "unready"

    # 3. Pending registry bootstrap (only required when pending protocol is enabled)
    settings = getattr(app_state, "settings", None)
    pending_enabled = bool(getattr(settings, "pending_protocol_enabled", False))
    if not pending_enabled:
        pending_status: Literal["ok", "unready"] = "ok"
    elif bool(getattr(app_state, "pending_registry_ready", False)):
        pending_status = "ok"
    else:
        pending_status = "unready"

    return ReadinessChecks(
        db=db_status,
        storage=storage_status,
        pending_registry=pending_status,
    )


@router.get("/readyz", response_model=ReadinessResponse)
async def readyz(request: Request) -> JSONResponse:
    checks = await anyio.to_thread.run_sync(_check_readiness_sync, request.app.state)
    all_ok = (
        checks.db == "ok"
        and checks.storage == "ok"
        and checks.pending_registry == "ok"
    )
    payload = ReadinessResponse(
        status="ok" if all_ok else "unready",
        checks=checks,
    )
    return JSONResponse(
        status_code=200 if all_ok else 503,
        content=payload.model_dump(),
        headers={"Cache-Control": "no-store"},
    )
