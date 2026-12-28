"""GET /capsules/v1/opened-events on real PostgreSQL."""

from __future__ import annotations

import hashlib
import uuid
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from tink import tink_config

pytest_plugins = ("account_seed", "test_session_repository_create")

import card_seal_client as device
from remanence.api.history import router as history_router
from remanence.capsules.models import Capsule
from remanence.main import create_app
from remanence.pending.claim_models import PendingClaim, PendingDelivery
from remanence.settings import AppMode, Settings
from test_capsule_draft_endpoint import _register
from test_capsule_revoke_endpoint import _make_ready
from test_pending_card_seal import World, _seal_of
from test_stamps_ledger import auth, open_capsule

PATH = "/capsules/v1/opened-events"


@pytest.fixture(scope="module", autouse=True)
def _register_tink() -> None:
    tink_config.register()


@pytest.fixture()
def env(client_factory):
    client, factory = client_factory
    client.app.state.rate_limits_disabled = True
    return client, factory


def user(client, name):
    return _register(client, email=f"{name}@example.com", handle=name)


def ready(client, factory, sender, recipient):
    return _make_ready(client, factory, sender, recipient, ready_at=datetime.now(timezone.utc))


def events(client, account=None, **query):
    response = client.get(PATH, headers=auth(account) if account else {}, params=query)
    assert response.headers["cache-control"] == "private, no-store"
    assert response.status_code == 200, response.text
    assert set(response.json()) == {"events"}
    return response.json()["events"]


def test_direct_opening_appears_only_for_its_sender(env):
    client, factory = env
    alice, bob, eve = (user(client, name) for name in ("alice", "bob", "eve"))
    capsule_id = ready(client, factory, alice, bob)
    assert events(client, alice) == []

    open_capsule(client, bob, capsule_id)
    with factory() as db:
        opened_at = db.get(Capsule, UUID(capsule_id)).first_opened_at
    expected = [{"capsuleId": capsule_id, "recipientHandle": "bob",
                 "openedAt": opened_at.astimezone(timezone.utc).isoformat(), "kind": "direct"}]
    assert events(client, alice) == expected
    # A second opening keeps the first time.
    open_capsule(client, bob, capsule_id)
    assert events(client, alice) == expected
    assert events(client, bob) == [] and events(client, eve) == []


def test_postcard_to_oneself_never_appears(env):
    client, factory = env
    alice = user(client, "alice")
    capsule_id = ready(client, factory, alice, alice)
    open_capsule(client, alice, capsule_id)
    with factory() as db:
        assert db.get(Capsule, UUID(capsule_id)).first_opened_at is not None
    assert events(client, alice) == []


def test_newest_first_since_and_bound(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    base = datetime(2026, 12, 1, 12, tzinfo=timezone.utc)
    ids = [ready(client, factory, alice, bob) for _ in range(3)]
    with factory() as db, db.begin():
        for minute, capsule_id in enumerate(ids):
            db.get(Capsule, UUID(capsule_id)).first_opened_at = base + timedelta(minutes=minute, microseconds=7)
    rows = events(client, alice)
    assert [row["capsuleId"] for row in rows] == ids[::-1]
    # Exclusive: the time of an event already seen returns only newer ones.
    assert [row["capsuleId"] for row in events(client, alice, since=rows[1]["openedAt"])] == [ids[2]]
    assert events(client, alice, since=rows[0]["openedAt"]) == []
    assert len(events(client, alice, since="2026-12-01T13:00:00+01:00")) == 3
    assert len(events(client, alice, since="2026-12-01T12:00:30Z")) == 2

    with factory() as db, db.begin():
        source = db.get(Capsule, UUID(ids[0]))
        columns = {c.key: getattr(source, c.key) for c in Capsule.__table__.columns}
        db.add_all(Capsule(**{**columns, "id": uuid4(), "first_opened_at": base + timedelta(days=1, seconds=n)})
                   for n in range(55))
    rows = events(client, alice)
    assert len(rows) == 50
    assert rows[0]["openedAt"] == (base + timedelta(days=1, seconds=54)).isoformat()
    assert rows == sorted(rows, key=lambda row: row["openedAt"], reverse=True)


@pytest.mark.parametrize("query", [
    "since=", "since=yesterday", "since=2026-12-01T12:00:00", "since=0001-01-01T00:00:00%2B14:00",
    "since=2026-12-01T12:00:00Z&since=2026-12-02T12:00:00Z", "limit=100",
])
def test_bad_query_is_refused(env, query):
    client, _ = env
    alice = user(client, "alice")
    response = client.get(f"{PATH}?{query}", headers=auth(alice))
    assert response.status_code in (400, 422) and response.json()["code"] == "VALIDATION_FAILED"
    assert response.headers["cache-control"] == "private, no-store"


def test_sign_in_is_required():
    with TestClient(create_app(settings=Settings(mode=AppMode.TEST), session_factory=lambda: None)) as client:
        response = client.get(PATH)
    assert response.status_code == 401
    assert response.headers["cache-control"] == "private, no-store"


def pending_events(client, **query):
    response = client.get(PATH, params=query)
    assert response.status_code == 200, response.text
    return response.json()["events"]


def complete(client, capsule_id, statement):
    return client.post(f"/v2/capsules/{capsule_id}/locator-open-completion", json={
        "publication_sha256_hex": hashlib.sha256(statement).hexdigest(), "operation_id": str(uuid4())})


def test_claimed_phone_gift_appears_once_opened(session_factory):
    world = World(session_factory)
    stranger = world.client(uuid.uuid4(), uuid.uuid4())
    for client in (world.as_sender, world.as_recipient, stranger):
        client.app.include_router(history_router)
    sent = world.send_gift()
    gifts, _ = world.prove()
    with session_factory() as db:
        capsule_id = str(db.get(PendingDelivery, sent["delivery_id"]).capsule_id)

    # Not claimed yet: nobody can complete it.
    assert complete(world.as_recipient, capsule_id, sent["statement"]).status_code == 404
    _, proof = device.open_seal(sent["secret"], _seal_of(gifts[0]))
    assert world.claim(gifts[0], proof=proof).status_code == 200
    # Claimed is not opened.
    assert pending_events(world.as_sender) == []
    # Only its owner, and only with the right publication.
    assert complete(world.as_sender, capsule_id, sent["statement"]).status_code == 404
    assert complete(stranger, capsule_id, sent["statement"]).status_code == 404
    assert complete(world.as_recipient, capsule_id, b"other").status_code == 404
    assert pending_events(world.as_sender) == []

    before = datetime.now(timezone.utc)
    done = complete(world.as_recipient, capsule_id, sent["statement"])
    # The answer Build 73 already parses.
    assert done.status_code == 200
    assert done.json() == {"capsule_id": capsule_id, "completion": True, "locator_state": "RETIRED_OPEN"}
    rows = pending_events(world.as_sender)
    assert len(rows) == 1
    opened_at = datetime.fromisoformat(rows[0].pop("openedAt"))
    assert before <= opened_at <= datetime.now(timezone.utc)
    assert rows[0] == {"capsuleId": capsule_id, "recipientHandle": world.recipient.handle_normalized, "kind": "pending"}
    # Replays keep the first time.
    assert complete(world.as_recipient, capsule_id, sent["statement"]).status_code == 200
    assert datetime.fromisoformat(pending_events(world.as_sender)[0]["openedAt"]) == opened_at
    assert pending_events(world.as_sender, since=opened_at.isoformat()) == []
    assert pending_events(world.as_recipient) == [] and pending_events(stranger) == []


def test_phone_gift_claimed_by_its_own_sender_never_appears(session_factory):
    world = World(session_factory)
    world.as_sender.app.include_router(history_router)
    sent = world.send_gift()
    gifts, _ = world.prove()
    _, proof = device.open_seal(sent["secret"], _seal_of(gifts[0]))
    assert world.claim(gifts[0], proof=proof).status_code == 200
    with session_factory() as db, db.begin():
        delivery = db.get(PendingDelivery, sent["delivery_id"])
        capsule_id = str(delivery.capsule_id)
        db.get(PendingClaim, delivery.delivery_target_id).account_user_id = world.sender_id
    assert complete(world.as_sender, capsule_id, sent["statement"]).status_code == 200
    assert pending_events(world.as_sender) == []
