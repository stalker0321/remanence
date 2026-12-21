"""Session endpoints: refresh and logout.

Accounts are created only through Google + passkey atomic registration; the
legacy password /v1/auth/login and /v1/auth/register routes were removed.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request, Response
from pydantic import SecretStr
from sqlalchemy.orm import Session

from remanence.api.rate_limit import refresh_limit
from remanence.api.auth_schemas import RefreshRequest, RefreshResponse
from remanence.api.dependencies import get_access_bearer_token, get_db_session
from remanence.api.problems import problem_response
from remanence.auth.logout import LogoutService
from remanence.auth.session_repository import AuthSessionRepository
from remanence.auth.session_rotation import (
    RefreshRotationStatus,
    SessionRotationService,
)

router = APIRouter()


@router.post("/v1/auth/logout", status_code=204)
def logout(
    token: SecretStr = Depends(get_access_bearer_token),
    session: Session = Depends(get_db_session),
) -> Response:
    with session.begin():
        LogoutService(AuthSessionRepository(session)).logout(
            token.get_secret_value(), datetime.now(timezone.utc)
        )
    return Response(status_code=204)


@router.post(
    "/v1/auth/refresh", dependencies=[Depends(refresh_limit)],
    response_model=RefreshResponse,
    status_code=200,
)
def refresh(
    payload: RefreshRequest,
    request: Request,
    session: Session = Depends(get_db_session),
) -> RefreshResponse:
    with session.begin():
        result = SessionRotationService(AuthSessionRepository(session)).rotate(
            payload.refresh_token.get_secret_value(),
            datetime.now(timezone.utc),
        )
    if result.status is RefreshRotationStatus.INVALID:
        return problem_response(request, "AUTH_INVALID")
    if result.status is RefreshRotationStatus.REPLAYED:
        return problem_response(request, "SESSION_REPLAYED")
    return RefreshResponse(
        session_id=result.session_id,
        access_token=result.access_token,
        refresh_token=result.refresh_token,
        access_expires_at=result.access_expires_at,
        refresh_expires_at=result.refresh_expires_at,
    )
