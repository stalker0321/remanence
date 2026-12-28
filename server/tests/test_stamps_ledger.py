"""Stamp ledger, promo codes and reply-stamp vouchers on real PostgreSQL."""

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError

pytest_plugins = ("account_seed",)

from account_seed import _ALEMBIC_INI
from remanence.main import create_app
from remanence.settings import AppMode, Settings
from remanence.stamps import ledger, promo, vouchers
from remanence.stamps.ledger import StampError
from remanence.stamps.models import (
    ReplyStampVoucher, StampAccount, StampLedgerEntry, StampPromoCode, StampPromoRedemption,
)
from test_capsule_draft_endpoint import _assert_problem, _register
from test_capsule_revoke_endpoint import _make_ready, _revoke

N = 20
BASE = "/stamps/v1"


@pytest.fixture()
def env(client_factory):
    client, factory = client_factory
    client.app.state.rate_limits_disabled = True
    yield client, factory
    # Every scenario must leave balances equal to the ledger and never negative.
    with factory() as db:
        sums = dict(db.execute(
            select(StampLedgerEntry.user_id, func.sum(StampLedgerEntry.delta)).group_by(StampLedgerEntry.user_id)
        ).all())
        for account in db.scalars(select(StampAccount)):
            assert account.balance == sums.get(account.user_id, 0) >= 0


def user(client, name):
    return _register(client, email=f"{name}@example.com", handle=name)


def uid(account):
    return UUID(account["user"]["user_id"])


def auth(account):
    return {"Authorization": f"Bearer {account['access_token']}"}


def grant(factory, account, stamps=1):
    with factory() as db, db.begin():
        ledger.post(db, user_id=uid(account), delta=stamps, reason="admin_grant",
                    idempotency_key=f"admin_grant:{uuid4()}", ref_id="test")


def add_code(factory, code, stamps=3, cap=100, **extra):
    with factory() as db, db.begin():
        db.add(StampPromoCode(code=code, stamps_amount=stamps, max_redemptions=cap, **extra))


def capsule(client, factory, sender, recipient):
    return _make_ready(client, factory, sender, recipient, ready_at=datetime.now(timezone.utc))


def open_capsule(client, recipient, capsule_id):
    response = client.post(f"/v1/capsules/{capsule_id}/first-open", headers=auth(recipient))
    assert response.status_code == 200, response.text


def attach(client, sender, capsule_id, key=None):
    return client.post(f"{BASE}/reply-vouchers", headers=auth(sender),
                       json={"capsuleId": capsule_id, "idempotencyKey": key or str(uuid4())})


def settle(client, account, voucher_id, action):
    return client.post(f"{BASE}/reply-vouchers/{voucher_id}/{action}", headers=auth(account))


def view(client, account, capsule_id):
    return client.get(f"{BASE}/reply-vouchers/for-capsule/{capsule_id}", headers=auth(account))


def redeem(client, account, code):
    return client.post(f"{BASE}/promo/redeem", headers=auth(account), json={"code": code})


def balance(client, account):
    response = client.get(f"{BASE}/balance", headers=auth(account))
    assert response.status_code == 200, response.text
    return response.json()["balance"]


def count(factory, model, *where):
    with factory() as db:
        return db.scalar(select(func.count()).select_from(model).where(*where))


def race(calls):
    """Run every call at once, released together by a barrier."""
    barrier = Barrier(len(calls))

    def run(call):
        barrier.wait(timeout=30)
        return call()

    with ThreadPoolExecutor(len(calls)) as pool:
        return list(pool.map(run, calls))


def codes(responses):
    return Counter((r.status_code, r.json().get("code")) for r in responses)


def pending_voucher(client, factory, sender, recipient, *, opened=True):
    grant(factory, sender)
    capsule_id = capsule(client, factory, sender, recipient)
    response = attach(client, sender, capsule_id)
    assert response.status_code == 200, response.text
    if opened:
        open_capsule(client, recipient, capsule_id)
    return capsule_id, response.json()["voucherId"]


# --- concurrency -----------------------------------------------------------


def test_20_direct_debits_on_balance_1_spend_once(env):
    client, factory = env
    alice = user(client, "alice")
    grant(factory, alice)

    def debit():
        try:
            with factory() as db, db.begin():
                ledger.post(db, user_id=uid(alice), delta=-1, reason="print_order_debit",
                            idempotency_key=f"print:{uuid4()}", ref_id="order")
            return "ok"
        except StampError as exc:
            return exc.code

    assert Counter(race([debit] * N)) == {"ok": 1, "INSUFFICIENT_STAMPS": N - 1}
    assert balance(client, alice) == 0


def test_20_reservations_for_different_capsules_on_balance_1(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    grant(factory, alice)
    capsules = [capsule(client, factory, alice, bob) for _ in range(N)]
    results = race([lambda c=c: attach(client, alice, c) for c in capsules])
    assert codes(results) == {(200, None): 1, (402, "INSUFFICIENT_STAMPS"): N - 1}
    assert balance(client, alice) == 0
    assert count(factory, ReplyStampVoucher) == 1


def test_20_reservations_for_one_capsule(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    grant(factory, alice, 5)
    capsule_id = capsule(client, factory, alice, bob)
    results = race([lambda: attach(client, alice, capsule_id)] * N)
    assert codes(results) == {(200, None): 1, (409, "REPLY_VOUCHER_EXISTS"): N - 1}
    assert balance(client, alice) == 4


def test_20_retries_with_one_key_debit_once(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    grant(factory, alice, 5)
    capsule_id = capsule(client, factory, alice, bob)
    results = race([lambda: attach(client, alice, capsule_id, "same-key-1")] * N)
    assert codes(results) == {(200, None): N}
    assert len({r.text for r in results}) == 1
    assert balance(client, alice) == 4


def test_20_claims_credit_exactly_once(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    _, voucher_id = pending_voucher(client, factory, alice, bob)

    def claim():
        with factory() as db, db.begin():
            return vouchers.claim(db, recipient_id=uid(bob), voucher_id=UUID(voucher_id),
                                  now=datetime.now(timezone.utc)).is_replay

    # One call performs the claim; the other 19 only read back its result.
    assert Counter(race([claim] * N)) == {False: 1, True: N - 1}
    assert balance(client, bob) == 1
    assert count(factory, StampLedgerEntry, StampLedgerEntry.reason == "reply_voucher_claim") == 1


def test_20_http_claims_credit_exactly_once(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    _, voucher_id = pending_voucher(client, factory, alice, bob)
    results = race([lambda: settle(client, bob, voucher_id, "claim")] * N)
    assert codes(results) == {(200, None): N}
    assert len({r.text for r in results}) == 1
    assert balance(client, bob) == 1


def test_claim_racing_cancel_settles_one_way(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    _, voucher_id = pending_voucher(client, factory, alice, bob)
    calls = [lambda: ("claim", settle(client, bob, voucher_id, "claim")),
             lambda: ("cancel", settle(client, alice, voucher_id, "cancel"))] * (N // 2)
    winners = {action for action, r in race(calls) if r.status_code == 200}
    assert len(winners) == 1
    assert balance(client, alice) + balance(client, bob) == 1
    assert balance(client, bob) == (1 if winners == {"claim"} else 0)


def test_20_users_on_a_single_use_code(env):
    client, factory = env
    users = [user(client, f"user{i}") for i in range(N)]
    add_code(factory, "ONCE", stamps=2, cap=1)
    results = race([lambda u=u: redeem(client, u, "once") for u in users])
    assert codes(results) == {(200, None): 1, (404, "PROMO_CODE_INVALID"): N - 1}
    assert sum(balance(client, u) for u in users) == 2
    assert count(factory, StampPromoRedemption) == 1
    with factory() as db:
        assert db.get(StampPromoCode, "ONCE").redeemed_count == 1


def test_20_redemptions_by_one_user_credit_once(env):
    client, factory = env
    alice = user(client, "alice")
    add_code(factory, "MANY", stamps=3)
    results = race([lambda: redeem(client, alice, "MANY")] * N)
    assert codes(results) == {(200, None): N}
    assert balance(client, alice) == 3
    with factory() as db:
        assert db.get(StampPromoCode, "MANY").redeemed_count == 1


# --- idempotency -----------------------------------------------------------


def test_retries_return_the_original_result_after_later_movements(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    add_code(factory, "WELCOME", stamps=2, cap=1)
    redeemed = redeem(client, alice, " welcome ")
    assert redeemed.json() == {"stampsAdded": 2, "balance": 2}
    first, second = (capsule(client, factory, alice, bob) for _ in range(2))
    attached = attach(client, alice, first, "attach-key-1")
    assert attached.json() == {"voucherId": attached.json()["voucherId"], "capsuleId": first,
                               "status": "pending", "balance": 1}
    voucher_id = attached.json()["voucherId"]
    open_capsule(client, bob, first)
    claimed = settle(client, bob, voucher_id, "claim")
    assert claimed.json() == {"voucherId": voucher_id, "status": "claimed", "stampsAdded": 1, "balance": 1}
    other_id = attach(client, alice, second).json()["voucherId"]
    cancelled = settle(client, alice, other_id, "cancel")
    assert cancelled.json() == {"voucherId": other_id, "status": "cancelled", "stampsRefunded": 1, "balance": 1}
    grant(factory, alice, 7)
    grant(factory, bob, 7)

    # Even though balances, the voucher and the promo cap have all moved on.
    assert redeem(client, alice, "WELCOME").json() == redeemed.json()
    assert attach(client, alice, first, "attach-key-1").json() == attached.json()
    assert settle(client, bob, voucher_id, "claim").json() == claimed.json()
    assert settle(client, alice, other_id, "cancel").json() == cancelled.json()
    assert (balance(client, alice), balance(client, bob)) == (8, 8)


def test_key_reuse_for_another_capsule_conflicts_and_keys_are_per_user(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    grant(factory, alice, 2)
    grant(factory, bob)
    first, second = (capsule(client, factory, alice, bob) for _ in range(2))
    assert attach(client, alice, first, "shared-key").status_code == 200
    _assert_problem(attach(client, alice, second, "shared-key"), status=409, code="IDEMPOTENCY_CONFLICT")
    assert balance(client, alice) == 1
    back = capsule(client, factory, bob, alice)
    assert attach(client, bob, back, "shared-key").status_code == 200


def test_ledger_key_with_other_facts_conflicts(env):
    client, factory = env
    alice = user(client, "alice")
    facts = dict(user_id=uid(alice), delta=1, reason="admin_grant", idempotency_key="k", ref_id="r")
    with factory() as db, db.begin():
        assert ledger.post(db, **facts).is_replay is False
        assert ledger.post(db, **facts).is_replay is True
        with pytest.raises(StampError, match="refused") as refused:
            ledger.post(db, **{**facts, "delta": 2})
        assert refused.value.code == "IDEMPOTENCY_CONFLICT"
    assert balance(client, alice) == 1


# --- authorization and state -----------------------------------------------


def test_authorization_matrix(env):
    client, factory = env
    alice, bob, eve = (user(client, n) for n in ("alice", "bob", "eve"))
    grant(factory, eve, 5)
    grant(factory, bob, 5)
    grant(factory, alice)
    capsule_id = capsule(client, factory, alice, bob)
    for outsider in (eve, bob):
        _assert_problem(attach(client, outsider, capsule_id), status=404, code="CAPSULE_NOT_FOUND")
    _assert_problem(attach(client, alice, str(uuid4())), status=404, code="CAPSULE_NOT_FOUND")
    voucher_id = attach(client, alice, capsule_id).json()["voucherId"]
    open_capsule(client, bob, capsule_id)
    for outsider in (eve, alice):
        _assert_problem(view(client, outsider, capsule_id), status=404, code="CAPSULE_NOT_FOUND")
        _assert_problem(settle(client, outsider, voucher_id, "claim"), status=404, code="REPLY_VOUCHER_NOT_FOUND")
    for outsider in (eve, bob):
        _assert_problem(settle(client, outsider, voucher_id, "cancel"), status=404, code="REPLY_VOUCHER_NOT_FOUND")
    assert view(client, bob, capsule_id).json() == {"voucherId": voucher_id, "status": "pending"}
    assert (balance(client, alice), balance(client, bob), balance(client, eve)) == (0, 5, 5)


def test_claimed_stamp_is_real_and_cancel_after_claim_conflicts(env):
    client, factory = env
    alice, bob, carol = (user(client, n) for n in ("alice", "bob", "carol"))
    capsule_id, voucher_id = pending_voucher(client, factory, alice, bob)
    assert settle(client, bob, voucher_id, "claim").json()["balance"] == 1
    _assert_problem(settle(client, alice, voucher_id, "cancel"), status=409, code="REPLY_VOUCHER_NOT_PENDING")
    assert balance(client, alice) == 0
    assert view(client, bob, capsule_id).json()["status"] == "claimed"
    onward = capsule(client, factory, bob, carol)
    passed_on = attach(client, bob, onward)
    assert passed_on.status_code == 200 and passed_on.json()["balance"] == 0
    open_capsule(client, carol, onward)
    assert settle(client, carol, passed_on.json()["voucherId"], "claim").json()["balance"] == 1


def test_claim_after_cancel_conflicts_and_capsule_takes_one_voucher(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    capsule_id, voucher_id = pending_voucher(client, factory, alice, bob, opened=False)
    assert settle(client, alice, voucher_id, "cancel").json()["balance"] == 1
    _assert_problem(attach(client, alice, capsule_id), status=409, code="REPLY_VOUCHER_EXISTS")
    open_capsule(client, bob, capsule_id)
    _assert_problem(settle(client, bob, voucher_id, "claim"), status=409, code="REPLY_VOUCHER_NOT_PENDING")
    assert (balance(client, alice), balance(client, bob)) == (1, 0)


def test_voucher_stays_hidden_until_the_capsule_is_opened(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    capsule_id, voucher_id = pending_voucher(client, factory, alice, bob, opened=False)
    hidden = view(client, bob, capsule_id)
    assert hidden.status_code == 204 and hidden.content == b""
    _assert_problem(settle(client, bob, voucher_id, "claim"), status=409, code="CAPSULE_STATE_INVALID")
    open_capsule(client, bob, capsule_id)
    assert view(client, bob, capsule_id).json()["voucherId"] == voucher_id
    assert settle(client, bob, voucher_id, "claim").status_code == 200


def test_attach_refuses_self_send_opened_and_revoked_capsules(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    grant(factory, alice, 3)
    own = capsule(client, factory, alice, alice)
    _assert_problem(attach(client, alice, own), status=409, code="REPLY_VOUCHER_SELF_SEND")
    opened, revoked = (capsule(client, factory, alice, bob) for _ in range(2))
    open_capsule(client, bob, opened)
    assert _revoke(client, alice["access_token"], revoked).status_code == 200
    for capsule_id in (opened, revoked):
        _assert_problem(attach(client, alice, capsule_id), status=409, code="CAPSULE_STATE_INVALID")
    assert view(client, bob, opened).status_code == 204
    assert balance(client, alice) == 3


def test_sender_can_take_the_stamp_back_from_a_revoked_capsule(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    capsule_id, voucher_id = pending_voucher(client, factory, alice, bob, opened=False)
    assert _revoke(client, alice["access_token"], capsule_id).status_code == 200
    assert settle(client, alice, voucher_id, "cancel").json()["balance"] == 1


# --- promo codes, balance, wire contract -----------------------------------


def test_unusable_codes_share_one_answer(env):
    client, factory = env
    alice = user(client, "alice")
    add_code(factory, "OFF", active=False)
    add_code(factory, "OLD", expires_at=datetime.now(timezone.utc) - timedelta(seconds=1))
    add_code(factory, "FULL", cap=1, redeemed_count=1)
    for code in ("OFF", "OLD", "FULL", "MISSING", "bad code!", "nul\x00"):
        _assert_problem(redeem(client, alice, code), status=404, code="PROMO_CODE_INVALID")
    assert balance(client, alice) == 0


def test_promo_guessing_is_limited_per_account(env):
    client, factory = env
    client.app.state.rate_limits_disabled = False
    alice, bob = user(client, "alice"), user(client, "bob")
    assert [redeem(client, alice, f"GUESS{i}").status_code for i in range(11)] == [404] * 10 + [429]
    limited = redeem(client, alice, "GUESS")
    assert int(limited.headers["Retry-After"]) > 60
    assert redeem(client, bob, "GUESS").status_code == 404


def test_balance_lists_recent_entries_newest_first(env):
    client, factory = env
    alice, bob = user(client, "alice"), user(client, "bob")
    empty = client.get(f"{BASE}/balance", headers=auth(alice))
    assert empty.json() == {"balance": 0, "recentEntries": []}
    assert empty.headers["cache-control"] == "no-store"
    for _ in range(21):
        grant(factory, alice)
    voucher_id = attach(client, alice, capsule(client, factory, alice, bob)).json()["voucherId"]
    body = client.get(f"{BASE}/balance", headers=auth(alice)).json()
    assert body["balance"] == 20 and len(body["recentEntries"]) == 20
    newest = body["recentEntries"][0]
    assert set(newest) == {"delta", "reason", "refId", "createdAt"}
    assert (newest["delta"], newest["reason"], newest["refId"]) == (-1, "reply_voucher_reserve", voucher_id)
    assert client.get(f"{BASE}/balance", headers=auth(bob)).json() == {"balance": 0, "recentEntries": []}


def test_malformed_requests_are_rejected(env):
    client, _ = env
    alice = user(client, "alice")
    for body in ({}, {"capsuleId": "x", "idempotencyKey": "long-enough"},
                 {"capsuleId": str(uuid4()), "idempotencyKey": "short"},
                 {"capsuleId": str(uuid4()), "idempotencyKey": "long-enough", "content": "secret"}):
        response = client.post(f"{BASE}/reply-vouchers", headers=auth(alice), json=body)
        _assert_problem(response, status=422, code="VALIDATION_FAILED")


def test_database_itself_refuses_bad_rows(env):
    client, factory = env
    alice = user(client, "alice")
    grant(factory, alice)
    for statement in ("UPDATE stamp_ledger_entries SET delta = 99", "DELETE FROM stamp_ledger_entries"):
        with factory() as db, pytest.raises(DBAPIError, match="append-only"):
            db.execute(text(statement))
    with factory() as db, pytest.raises(IntegrityError, match="balance_nonnegative"):
        db.execute(text("UPDATE stamp_accounts SET balance = -1"))
    for code in ("lower", " PADDED", ""):
        with pytest.raises(IntegrityError, match="promo_codes_normalized"):
            add_code(factory, code)
    assert not {"content", "message", "photo", "key"} & set(ReplyStampVoucher.__table__.columns.keys())


def test_migration_matches_models_and_downgrade_protects_history(env):
    client, factory = env
    config = Config(str(_ALEMBIC_INI))
    config.set_main_option("path_separator", "os")
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from remanence.db.base import Base

    with factory() as db:
        diffs = compare_metadata(MigrationContext.configure(db.connection()), Base.metadata)
    assert [d for d in diffs if "stamp" in repr(d)] == []
    command.downgrade(config, "0022_video_blob_kind")
    command.upgrade(config, "head")
    grant(factory, user(client, "alice"))
    with pytest.raises(RuntimeError, match="stamp ledger"):
        command.downgrade(config, "0022_video_blob_kind")


def test_every_route_requires_a_session_without_database():
    client = TestClient(create_app(settings=Settings(mode=AppMode.TEST), session_factory=lambda: _NoDatabase()))
    some = uuid4()
    for method, path in (
        ("GET", "/balance"), ("POST", "/promo/redeem"), ("POST", "/reply-vouchers"),
        ("GET", f"/reply-vouchers/for-capsule/{some}"),
        ("POST", f"/reply-vouchers/{some}/claim"), ("POST", f"/reply-vouchers/{some}/cancel"),
    ):
        _assert_problem(client.request(method, BASE + path), status=401, code="AUTH_INVALID")


def test_code_normalization():
    assert promo.normalize_code("  hold-2026 ") == "HOLD-2026"
    for raw in ("", " ", "a b", "ß!", "x" * 65):
        with pytest.raises(StampError):
            promo.normalize_code(raw)


class _NoDatabase:
    def close(self):
        pass
