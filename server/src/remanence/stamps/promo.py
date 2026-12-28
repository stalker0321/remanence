"""Promo code redemption: once per account, never past the code's cap."""

import re
import uuid
from datetime import datetime

from sqlalchemy import or_, update
from sqlalchemy.orm import Session

from remanence.stamps.ledger import Posting, StampError, find_entry, lock_account, post
from remanence.stamps.models import StampPromoCode, StampPromoRedemption

_CODE_RE = re.compile(r"[A-Z0-9_-]{1,64}")


def normalize_code(raw: str) -> str:
    code = raw.strip().upper()
    if _CODE_RE.fullmatch(code) is None:
        raise StampError("PROMO_CODE_INVALID")
    return code


def redeem(session: Session, *, user_id: uuid.UUID, code: str, now: datetime) -> Posting:
    code = normalize_code(code)
    key = f"promo_redeem:{code}:{user_id}"
    lock_account(session, user_id)
    existing = find_entry(session, key)
    if existing is not None:
        return Posting(existing, True)
    # Unknown, inactive, expired and used-up codes are deliberately one answer.
    stamps = session.scalar(
        update(StampPromoCode)
        .where(
            StampPromoCode.code == code,
            StampPromoCode.active,
            or_(StampPromoCode.expires_at.is_(None), StampPromoCode.expires_at > now),
            StampPromoCode.redeemed_count < StampPromoCode.max_redemptions,
        )
        .values(redeemed_count=StampPromoCode.redeemed_count + 1)
        .returning(StampPromoCode.stamps_amount)
        .execution_options(synchronize_session=False)
    )
    if stamps is None:
        raise StampError("PROMO_CODE_INVALID")
    session.add(StampPromoRedemption(code=code, user_id=user_id))
    return post(session, user_id=user_id, delta=stamps, reason="promo_redeem", idempotency_key=key, ref_id=code)
