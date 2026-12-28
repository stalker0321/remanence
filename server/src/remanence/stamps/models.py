"""Stamp tables. Vouchers name a capsule and two accounts, never any content."""

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Identity, Index,
    Integer, PrimaryKeyConstraint, String, UniqueConstraint, UUID, func, true,
)
from sqlalchemy.orm import Mapped, mapped_column

from remanence.capsules.models import Capsule as _Capsule
from remanence.db.base import Base
from remanence.users.models import User as _User


def _user_fk(name: str, target: str = "users.id") -> ForeignKey:
    return ForeignKey(target, name=name, ondelete="RESTRICT")


class StampAccount(Base):
    __tablename__ = "stamp_accounts"
    __table_args__ = (
        PrimaryKeyConstraint("user_id", name="pk_stamp_accounts"),
        CheckConstraint("balance >= 0", name="ck_stamp_accounts_balance_nonnegative"),
    )
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), _user_fk("fk_stamp_accounts_user"))
    balance: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class StampLedgerEntry(Base):
    """Append-only; a database trigger refuses UPDATE and DELETE."""

    __tablename__ = "stamp_ledger_entries"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_stamp_ledger_entries"),
        UniqueConstraint("idempotency_key", name="uq_stamp_ledger_entries_idempotency_key"),
        CheckConstraint("balance_after >= 0", name="ck_stamp_ledger_entries_balance_after"),
        CheckConstraint(
            "(delta > 0 AND reason IN ('promo_redeem','reply_voucher_claim','reply_voucher_refund',"
            "'admin_grant','stripe_purchase','print_order_refund')) OR "
            "(delta < 0 AND reason IN ('reply_voucher_reserve','print_order_debit'))",
            name="ck_stamp_ledger_entries_reason_sign",
        ),
        Index("ix_stamp_ledger_entries_user_id_id", "user_id", "id"),
    )
    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True))
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), _user_fk("fk_stamp_ledger_entries_account", "stamp_accounts.user_id"), nullable=False)
    delta: Mapped[int] = mapped_column(Integer, nullable=False)
    # Lets a retry return the original result even after later movements.
    balance_after: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(String(32), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(255), nullable=False)
    ref_id: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class StampPromoCode(Base):
    __tablename__ = "stamp_promo_codes"
    __table_args__ = (
        PrimaryKeyConstraint("code", name="pk_stamp_promo_codes"),
        CheckConstraint("code = upper(trim(code)) AND code <> ''", name="ck_stamp_promo_codes_normalized"),
        CheckConstraint("stamps_amount > 0", name="ck_stamp_promo_codes_amount"),
        CheckConstraint("max_redemptions > 0 AND redeemed_count BETWEEN 0 AND max_redemptions",
                        name="ck_stamp_promo_codes_redemptions"),
    )
    code: Mapped[str] = mapped_column(String(64))
    stamps_amount: Mapped[int] = mapped_column(Integer, nullable=False)
    max_redemptions: Mapped[int] = mapped_column(Integer, nullable=False)
    redeemed_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=true())
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class StampPromoRedemption(Base):
    __tablename__ = "stamp_promo_redemptions"
    __table_args__ = (PrimaryKeyConstraint("code", "user_id", name="pk_stamp_promo_redemptions"),)
    code: Mapped[str] = mapped_column(
        String(64), ForeignKey("stamp_promo_codes.code", name="fk_stamp_promo_redemptions_code", ondelete="RESTRICT"))
    user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), _user_fk("fk_stamp_promo_redemptions_user"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())


class ReplyStampVoucher(Base):
    __tablename__ = "reply_stamp_vouchers"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_reply_stamp_vouchers"),
        UniqueConstraint("capsule_id", name="uq_reply_stamp_vouchers_capsule_id"),
        CheckConstraint("sender_user_id <> recipient_user_id", name="ck_reply_stamp_vouchers_not_self"),
        CheckConstraint(
            "status IN ('pending','claimed','cancelled','expired') "
            "AND (status = 'claimed') = (claimed_at IS NOT NULL) "
            "AND (status = 'cancelled') = (cancelled_at IS NOT NULL)",
            name="ck_reply_stamp_vouchers_status_shape",
        ),
    )
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True))
    capsule_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("capsules.id", name="fk_reply_stamp_vouchers_capsule", ondelete="RESTRICT"),
        nullable=False)
    sender_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), _user_fk("fk_reply_stamp_vouchers_sender"), nullable=False)
    recipient_user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), _user_fk("fk_reply_stamp_vouchers_recipient"), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
