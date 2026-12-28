"""Stamp ledger, promo codes and reply-stamp vouchers. New tables only."""

import sqlalchemy as sa
from alembic import op

revision = "0023_stamp_ledger"
down_revision = "0022_video_blob_kind"
branch_labels = None
depends_on = None


def _created_at():
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False)


def upgrade() -> None:
    op.create_table(
        "stamp_accounts",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("balance", sa.Integer(), server_default="0", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("user_id", name="pk_stamp_accounts"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_stamp_accounts_user", ondelete="RESTRICT"),
        sa.CheckConstraint("balance >= 0", name="ck_stamp_accounts_balance_nonnegative"),
    )
    op.create_table(
        "stamp_ledger_entries",
        sa.Column("id", sa.BigInteger(), sa.Identity(always=True), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("delta", sa.Integer(), nullable=False),
        sa.Column("balance_after", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(32), nullable=False),
        sa.Column("idempotency_key", sa.String(255), nullable=False),
        sa.Column("ref_id", sa.String(128), nullable=False),
        _created_at(),
        sa.PrimaryKeyConstraint("id", name="pk_stamp_ledger_entries"),
        sa.ForeignKeyConstraint(["user_id"], ["stamp_accounts.user_id"],
                                name="fk_stamp_ledger_entries_account", ondelete="RESTRICT"),
        sa.UniqueConstraint("idempotency_key", name="uq_stamp_ledger_entries_idempotency_key"),
        sa.CheckConstraint("balance_after >= 0", name="ck_stamp_ledger_entries_balance_after"),
        sa.CheckConstraint(
            "(delta > 0 AND reason IN ('promo_redeem','reply_voucher_claim','reply_voucher_refund',"
            "'admin_grant','stripe_purchase','print_order_refund')) OR "
            "(delta < 0 AND reason IN ('reply_voucher_reserve','print_order_debit'))",
            name="ck_stamp_ledger_entries_reason_sign",
        ),
    )
    op.create_index("ix_stamp_ledger_entries_user_id_id", "stamp_ledger_entries", ["user_id", "id"])
    op.execute(
        "CREATE FUNCTION stamp_ledger_append_only() RETURNS trigger LANGUAGE plpgsql AS "
        "$$ BEGIN RAISE EXCEPTION 'stamp ledger is append-only'; END $$"
    )
    op.execute(
        "CREATE TRIGGER stamp_ledger_append_only BEFORE UPDATE OR DELETE ON stamp_ledger_entries "
        "FOR EACH ROW EXECUTE FUNCTION stamp_ledger_append_only()"
    )
    op.create_table(
        "stamp_promo_codes",
        sa.Column("code", sa.String(64), nullable=False),
        sa.Column("stamps_amount", sa.Integer(), nullable=False),
        sa.Column("max_redemptions", sa.Integer(), nullable=False),
        sa.Column("redeemed_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("active", sa.Boolean(), server_default=sa.true(), nullable=False),
        _created_at(),
        sa.PrimaryKeyConstraint("code", name="pk_stamp_promo_codes"),
        sa.CheckConstraint("code = upper(trim(code)) AND code <> ''", name="ck_stamp_promo_codes_normalized"),
        sa.CheckConstraint("stamps_amount > 0", name="ck_stamp_promo_codes_amount"),
        sa.CheckConstraint("max_redemptions > 0 AND redeemed_count BETWEEN 0 AND max_redemptions",
                           name="ck_stamp_promo_codes_redemptions"),
    )
    op.create_table(
        "stamp_promo_redemptions",
        sa.Column("code", sa.String(64), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        _created_at(),
        # The key itself is the "once per user and code" rule.
        sa.PrimaryKeyConstraint("code", "user_id", name="pk_stamp_promo_redemptions"),
        sa.ForeignKeyConstraint(["code"], ["stamp_promo_codes.code"],
                                name="fk_stamp_promo_redemptions_code", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"],
                                name="fk_stamp_promo_redemptions_user", ondelete="RESTRICT"),
    )
    op.create_table(
        "reply_stamp_vouchers",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("capsule_id", sa.UUID(), nullable=False),
        sa.Column("sender_user_id", sa.UUID(), nullable=False),
        sa.Column("recipient_user_id", sa.UUID(), nullable=False),
        sa.Column("status", sa.String(16), server_default="pending", nullable=False),
        _created_at(),
        sa.Column("claimed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_reply_stamp_vouchers"),
        sa.UniqueConstraint("capsule_id", name="uq_reply_stamp_vouchers_capsule_id"),
        sa.ForeignKeyConstraint(["capsule_id"], ["capsules.id"],
                                name="fk_reply_stamp_vouchers_capsule", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["sender_user_id"], ["users.id"],
                                name="fk_reply_stamp_vouchers_sender", ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["recipient_user_id"], ["users.id"],
                                name="fk_reply_stamp_vouchers_recipient", ondelete="RESTRICT"),
        sa.CheckConstraint("sender_user_id <> recipient_user_id", name="ck_reply_stamp_vouchers_not_self"),
        sa.CheckConstraint(
            "status IN ('pending','claimed','cancelled','expired') "
            "AND (status = 'claimed') = (claimed_at IS NOT NULL) "
            "AND (status = 'cancelled') = (cancelled_at IS NOT NULL)",
            name="ck_reply_stamp_vouchers_status_shape",
        ),
    )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.scalar(sa.text("SELECT EXISTS (SELECT 1 FROM stamp_ledger_entries)")):
        raise RuntimeError("cannot downgrade the stamp ledger while entries exist")
    op.drop_table("reply_stamp_vouchers")
    op.drop_table("stamp_promo_redemptions")
    op.drop_table("stamp_promo_codes")
    op.drop_table("stamp_ledger_entries")
    op.execute("DROP FUNCTION stamp_ledger_append_only()")
    op.drop_table("stamp_accounts")
