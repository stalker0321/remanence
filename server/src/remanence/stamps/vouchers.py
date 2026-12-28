"""Reply-stamp vouchers: a sender's stamp waiting beside one capsule.

The voucher is a server record next to the capsule, never inside it, so
end-to-end encryption is untouched. A voucher id alone is worth nothing: every
step checks the signed-in account. Callers own the transaction.
"""

import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from remanence.capsules.locking import capsule_lock_key
from remanence.capsules.models import Capsule, CapsuleState
from remanence.stamps.ledger import Posting, StampError, find_entry, lock_account, post
from remanence.stamps.models import ReplyStampVoucher


def attach(
    session: Session, *, sender_id: uuid.UUID, capsule_id: uuid.UUID, idempotency_key: str
) -> Posting:
    """Reserve one stamp. The entry's ``ref_id`` is the voucher id."""
    # Same lock as revoke and first-open, so the capsule cannot change under us.
    session.execute(select(func.pg_advisory_xact_lock(capsule_lock_key(capsule_id))))
    capsule = session.get(Capsule, capsule_id, populate_existing=True)
    if capsule is None or capsule.sender_user_id != sender_id:
        raise StampError("CAPSULE_NOT_FOUND")
    key = f"reply_voucher_reserve:{sender_id}:{idempotency_key}"
    lock_account(session, sender_id)
    existing = find_entry(session, key)
    if existing is not None:
        original = session.get(ReplyStampVoucher, uuid.UUID(existing.ref_id))
        if original is None or original.capsule_id != capsule_id:
            raise StampError("IDEMPOTENCY_CONFLICT")
        return Posting(existing, True)
    if capsule.recipient_user_id == sender_id:
        raise StampError("REPLY_VOUCHER_SELF_SEND")
    if session.scalar(select(ReplyStampVoucher.id).where(ReplyStampVoucher.capsule_id == capsule_id)) is not None:
        raise StampError("REPLY_VOUCHER_EXISTS")
    if capsule.state is not CapsuleState.READY or capsule.first_opened_at is not None:
        raise StampError("CAPSULE_STATE_INVALID")
    voucher_id = uuid.uuid4()
    posting = post(session, user_id=sender_id, delta=-1, reason="reply_voucher_reserve",
                   idempotency_key=key, ref_id=str(voucher_id))
    session.add(ReplyStampVoucher(
        id=voucher_id, capsule_id=capsule_id, sender_user_id=sender_id,
        recipient_user_id=capsule.recipient_user_id, status="pending",
    ))
    session.flush()
    return posting


def for_capsule(
    session: Session, *, recipient_id: uuid.UUID, capsule_id: uuid.UUID
) -> ReplyStampVoucher | None:
    """Recipient's view; None until the capsule is opened, to keep the surprise."""
    capsule = session.get(Capsule, capsule_id)
    if capsule is None or capsule.recipient_user_id != recipient_id:
        raise StampError("CAPSULE_NOT_FOUND")
    if capsule.first_opened_at is None:
        return None
    return session.scalar(select(ReplyStampVoucher).where(ReplyStampVoucher.capsule_id == capsule_id))


def _lock_voucher(session: Session, voucher_id: uuid.UUID) -> ReplyStampVoucher | None:
    return session.get(ReplyStampVoucher, voucher_id, with_for_update=True, populate_existing=True)


def claim(session: Session, *, recipient_id: uuid.UUID, voucher_id: uuid.UUID, now: datetime) -> Posting:
    voucher = _lock_voucher(session, voucher_id)
    if voucher is None or voucher.recipient_user_id != recipient_id:
        raise StampError("REPLY_VOUCHER_NOT_FOUND")
    if voucher.status == "pending":
        opened_at = session.scalar(select(Capsule.first_opened_at).where(Capsule.id == voucher.capsule_id))
        if opened_at is None:
            raise StampError("CAPSULE_STATE_INVALID")
        voucher.status = "claimed"
        voucher.claimed_at = now
    elif voucher.status != "claimed":
        raise StampError("REPLY_VOUCHER_NOT_PENDING")
    # Already claimed: the same key returns the original entry, no second credit.
    return post(session, user_id=recipient_id, delta=1, reason="reply_voucher_claim",
                idempotency_key=f"reply_voucher_claim:{voucher_id}", ref_id=str(voucher_id))


def cancel(session: Session, *, sender_id: uuid.UUID, voucher_id: uuid.UUID, now: datetime) -> Posting:
    voucher = _lock_voucher(session, voucher_id)
    if voucher is None or voucher.sender_user_id != sender_id:
        raise StampError("REPLY_VOUCHER_NOT_FOUND")
    if voucher.status == "pending":
        voucher.status = "cancelled"
        voucher.cancelled_at = now
    elif voucher.status != "cancelled":
        raise StampError("REPLY_VOUCHER_NOT_PENDING")
    return post(session, user_id=sender_id, delta=1, reason="reply_voucher_refund",
                idempotency_key=f"reply_voucher_refund:{voucher_id}", ref_id=str(voucher_id))
