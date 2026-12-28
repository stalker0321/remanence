"""Stamp balance, promo codes and reply-stamp vouchers under /stamps/v1."""

import uuid
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from sqlalchemy.orm import Session

from remanence.api.dependencies import AuthenticatedPrincipal, get_authenticated_principal, get_db_session
from remanence.api.problems import problem_response
from remanence.api.rate_limit import check_promo_account, promo_limit
from remanence.stamps import ledger, promo, vouchers
from remanence.stamps.ledger import StampError

_NO_STORE = {"Cache-Control": "no-store"}


def _no_store(response: Response) -> None:
    response.headers.update(_NO_STORE)


router = APIRouter(prefix="/stamps/v1", dependencies=[Depends(_no_store)])


class _Wire(BaseModel):
    model_config = ConfigDict(
        extra="forbid", hide_input_in_errors=True, alias_generator=to_camel, populate_by_name=True)


class LedgerEntryResponse(_Wire):
    delta: int
    reason: str
    ref_id: str
    created_at: datetime


class BalanceResponse(_Wire):
    balance: int
    recent_entries: list[LedgerEntryResponse]


class PromoRedeemRequest(_Wire):
    code: str = Field(min_length=1, max_length=64)


class PromoRedeemResponse(_Wire):
    stamps_added: int
    balance: int


class AttachRequest(_Wire):
    capsule_id: uuid.UUID
    idempotency_key: Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{8,128}$")]


class AttachResponse(_Wire):
    voucher_id: uuid.UUID
    capsule_id: uuid.UUID
    status: Literal["pending"] = "pending"
    balance: int


class VoucherResponse(_Wire):
    voucher_id: uuid.UUID
    status: Literal["pending", "claimed", "cancelled", "expired"]


class ClaimResponse(_Wire):
    voucher_id: uuid.UUID
    status: Literal["claimed"] = "claimed"
    stamps_added: int
    balance: int


class CancelResponse(_Wire):
    voucher_id: uuid.UUID
    status: Literal["cancelled"] = "cancelled"
    stamps_refunded: int
    balance: int


def _run[T](request: Request, session: Session, work: Callable[[], T]) -> T | JSONResponse:
    """One transaction per request; any refusal rolls all of it back."""
    try:
        with session.begin():
            return work()
    except StampError as exc:
        return problem_response(request, exc.code, extra_headers=_NO_STORE)


@router.get("/balance", response_model=BalanceResponse)
def balance(
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    session: Session = Depends(get_db_session),
):
    return BalanceResponse(
        balance=ledger.read_balance(session, principal.user_id),
        recent_entries=[
            LedgerEntryResponse(delta=e.delta, reason=e.reason, ref_id=e.ref_id, created_at=e.created_at)
            for e in ledger.recent_entries(session, principal.user_id)
        ],
    )


@router.post("/promo/redeem", response_model=PromoRedeemResponse, dependencies=[Depends(promo_limit)])
def redeem_promo(
    payload: PromoRedeemRequest,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    session: Session = Depends(get_db_session),
):
    check_promo_account(request, principal.user_id)

    def work():
        entry = promo.redeem(
            session, user_id=principal.user_id, code=payload.code, now=datetime.now(timezone.utc)).entry
        return PromoRedeemResponse(stamps_added=entry.delta, balance=entry.balance_after)

    return _run(request, session, work)


@router.post("/reply-vouchers", response_model=AttachResponse)
def attach_voucher(
    payload: AttachRequest,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    session: Session = Depends(get_db_session),
):
    def work():
        entry = vouchers.attach(
            session, sender_id=principal.user_id, capsule_id=payload.capsule_id,
            idempotency_key=payload.idempotency_key).entry
        return AttachResponse(
            voucher_id=uuid.UUID(entry.ref_id), capsule_id=payload.capsule_id, balance=entry.balance_after)

    return _run(request, session, work)


@router.get("/reply-vouchers/for-capsule/{capsule_id}", response_model=VoucherResponse,
            responses={204: {"description": "No voucher to show"}})
def voucher_for_capsule(
    capsule_id: uuid.UUID,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    session: Session = Depends(get_db_session),
):
    def work():
        voucher = vouchers.for_capsule(session, recipient_id=principal.user_id, capsule_id=capsule_id)
        if voucher is None:
            return Response(status_code=204, headers=_NO_STORE)
        return VoucherResponse(voucher_id=voucher.id, status=voucher.status)

    return _run(request, session, work)


@router.post("/reply-vouchers/{voucher_id}/claim", response_model=ClaimResponse)
def claim_voucher(
    voucher_id: uuid.UUID,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    session: Session = Depends(get_db_session),
):
    def work():
        entry = vouchers.claim(
            session, recipient_id=principal.user_id, voucher_id=voucher_id, now=datetime.now(timezone.utc)).entry
        return ClaimResponse(voucher_id=voucher_id, stamps_added=entry.delta, balance=entry.balance_after)

    return _run(request, session, work)


@router.post("/reply-vouchers/{voucher_id}/cancel", response_model=CancelResponse)
def cancel_voucher(
    voucher_id: uuid.UUID,
    request: Request,
    principal: AuthenticatedPrincipal = Depends(get_authenticated_principal),
    session: Session = Depends(get_db_session),
):
    def work():
        entry = vouchers.cancel(
            session, sender_id=principal.user_id, voucher_id=voucher_id, now=datetime.now(timezone.utc)).entry
        return CancelResponse(voucher_id=voucher_id, stamps_refunded=entry.delta, balance=entry.balance_after)

    return _run(request, session, work)
