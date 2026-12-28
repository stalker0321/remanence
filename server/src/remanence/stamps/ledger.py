"""The only writer of stamp balances. Callers own the transaction.

Lock order everywhere: capsule -> voucher -> stamp account -> promo code.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from remanence.stamps.models import StampAccount, StampLedgerEntry


class StampError(Exception):
    """Stable problem code for the HTTP boundary."""

    def __init__(self, code: str) -> None:
        self.code = code
        super().__init__("stamp operation refused")


@dataclass(frozen=True, slots=True)
class Posting:
    entry: StampLedgerEntry
    is_replay: bool


def lock_account(session: Session, user_id: uuid.UUID) -> None:
    """Serialise every stamp movement of one account, creating it at zero."""
    session.execute(insert(StampAccount).values(user_id=user_id).on_conflict_do_nothing())
    session.execute(select(StampAccount.user_id).where(StampAccount.user_id == user_id).with_for_update())


def find_entry(session: Session, idempotency_key: str) -> StampLedgerEntry | None:
    return session.scalar(select(StampLedgerEntry).where(StampLedgerEntry.idempotency_key == idempotency_key))


def post(
    session: Session, *, user_id: uuid.UUID, delta: int, reason: str, idempotency_key: str, ref_id: str
) -> Posting:
    """Move ``delta`` stamps exactly once per ``idempotency_key``."""
    lock_account(session, user_id)
    # Only after the lock: two concurrent retries could otherwise both miss it.
    existing = find_entry(session, idempotency_key)
    if existing is not None:
        if (existing.user_id, existing.delta, existing.reason, existing.ref_id) != (user_id, delta, reason, ref_id):
            raise StampError("IDEMPOTENCY_CONFLICT")
        return Posting(existing, True)
    balance = session.scalar(
        update(StampAccount)
        .where(StampAccount.user_id == user_id, StampAccount.balance + delta >= 0)
        .values(balance=StampAccount.balance + delta, updated_at=func.now())
        .returning(StampAccount.balance)
        .execution_options(synchronize_session=False)
    )
    if balance is None:
        raise StampError("INSUFFICIENT_STAMPS")
    entry = StampLedgerEntry(
        user_id=user_id, delta=delta, balance_after=balance, reason=reason,
        idempotency_key=idempotency_key, ref_id=ref_id,
    )
    session.add(entry)
    session.flush()
    return Posting(entry, False)


def read_balance(session: Session, user_id: uuid.UUID) -> int:
    return session.scalar(select(StampAccount.balance).where(StampAccount.user_id == user_id)) or 0


def recent_entries(session: Session, user_id: uuid.UUID, limit: int = 20) -> list[StampLedgerEntry]:
    return list(session.scalars(
        select(StampLedgerEntry).where(StampLedgerEntry.user_id == user_id)
        .order_by(StampLedgerEntry.id.desc()).limit(limit)
    ))
