"""First openings of the postcards one account sent. Metadata only.

A direct capsule carries ``first_opened_at``. A phone gift has no v1 capsule
row: its opening is the claimant's completion (``pending.retire``).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import literal, select, union_all
from sqlalchemy.orm import Session

from remanence.capsules.models import Capsule
from remanence.pending.claim_models import LocatorOpenCompletion, PendingClaim, PendingDelivery
from remanence.users.models import User

MAX_EVENTS = 50


def opened_events(session: Session, *, sender: uuid.UUID, since: datetime | None = None) -> list[dict]:
    """At most ``MAX_EVENTS``, newest first, opened strictly after ``since``. Never a postcard to oneself."""
    direct = select(
        Capsule.id.label("capsule_id"), User.handle_normalized.label("handle"),
        Capsule.first_opened_at.label("opened_at"), literal("direct").label("kind"),
    ).join(User, User.id == Capsule.recipient_user_id).where(
        Capsule.sender_user_id == sender, Capsule.recipient_user_id != sender,
        Capsule.first_opened_at.is_not(None),
    )
    pending = select(
        PendingDelivery.capsule_id, User.handle_normalized,
        LocatorOpenCompletion.completed_at, literal("pending"),
    ).join(PendingClaim, PendingClaim.delivery_target_id == PendingDelivery.delivery_target_id).join(
        User, User.id == PendingClaim.account_user_id,
    ).join(LocatorOpenCompletion, LocatorOpenCompletion.capsule_id == PendingDelivery.capsule_id).where(
        PendingDelivery.sender_user_id == sender, PendingClaim.account_user_id != sender,
        PendingDelivery.state == "CLAIMED",
    )
    feed = union_all(direct, pending).subquery()
    query = select(feed).order_by(feed.c.opened_at.desc(), feed.c.capsule_id.desc()).limit(MAX_EVENTS)
    if since is not None:
        query = query.where(feed.c.opened_at > since)
    return [{
        "capsuleId": str(row.capsule_id), "recipientHandle": row.handle,
        "openedAt": row.opened_at.astimezone(timezone.utc).isoformat(), "kind": row.kind,
    } for row in session.execute(query)]
