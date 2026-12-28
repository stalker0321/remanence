# Stamps, full version and printed postcards: engineering blueprint

Status: proposal, 28 December 2026. Nothing here is built. It replaces the
payment, print and address parts of `ordered-postcards-plan.md`. External facts
were checked on that date; what could not be confirmed is listed in section 8.

## 0. Where we start, and what must change

| Today | Consequence |
| --- | --- |
| `LocalLabPostcardBilling` (Android and web) keeps everything on the device: trial, full version, stamps, promo codes, reply stamps | Balances are fake money. **Never import them** to the server |
| `PostcardBilling.recordOwnCardSend`, `attachReplyStamp`, `detachReplyStamp`, `receiveReplyStamp` are synchronous | They become network calls: make them `suspend` / `Promise`, with loading and failure states. The "no UI change" note in the interface is too optimistic |
| The ordered flow never creates a capsule. `placePrintOrder` gets a cover id and an address, then shows "done" | Sealing, holding and linking a capsule is new work (section 3.5) |
| `PrintOrderRequest` has no image, no capsule id, and a free-text country | Needs a print file, a capsule id and an ISO 3166-1 alpha-2 country picker |
| The server already has `account_send_access`, `send_publications` and `grant_lifetime()` | Build the full version on these. Do not add a second entitlement system |
| Server free policy is **2 to yourself + 2 to others**. The app promises **3 own-card sends** | Must be reconciled before enforcement (section 1.3) |
| `SendAccessMode.ENFORCE` is refused outside test mode in `settings.py` | Lift only in PR 9 |
| `OrderedPostcardsFeature` is on for the `beta` build type, which is what Play gets | Build 73 users have the lab on their phones. Section 6 handles them |

## 1. Two products, two payment rails

| | Stamps | Full version |
| --- | --- | --- |
| What it is | Prepaid printing and postage: 1 stamp = 1 printed postcard, mailed | Unlimited sends with your own paper postcards after 3 free |
| Kind | Physical good | Digital feature |
| Android | **Stripe** Checkout. Play Billing *must not* be used for physical goods | **Google Play Billing**, one-time product `full_version` |
| Web | Stripe Checkout | Stripe Checkout |
| Fee | 1.5% + €0.25 on standard EEA cards, 1.9% + €0.25 on premium ones. No Play fee | Plan for 15% on Play, see below. Stripe rate on web |
| Server record | `stamp_ledger_entries` | `unlock_purchases` → `account_send_access` |

**Play fee.** Google split its fee on 30 June 2026 in the EEA, UK and US: a
service fee from 10% on the first $1M a year, plus 5% when Play Billing is used.
That matches the 15% we plan with, but Google's fee table also shows higher tiers
for some one-time purchases. Confirm our rate in Play Console before pricing.

**Stripe on small amounts.** €5 costs about €0.33 (6.5%); €20 costs €0.55 (2.8%).
The fixed part is why packs of 3 and 5 matter.

### 1.1 Rules that keep the separation real

1. The stamp booklet and the full-version offer are different screens with
   different buttons. Never one basket, bundle or shared price list.
2. **Stamps never unlock anything digital**: not the full version, not extra
   cover generations, not styles. Once they do, they become an in-app currency
   that has to be sold through Play Billing.
3. Cover generation stays free within an order, with a rate limit. Selling "more
   variants" would be a digital sale.
4. The Android app never mentions, links to or hints at the web price of the full
   version. Play forbids leading users to another payment method for digital goods.
5. Describe stamps to Play and Stripe as "prepaid printing and mailing of a
   physical postcard". Play has no explicit rule on prepaid credits that buy only
   physical goods. If a reviewer objects, the fallback is paying per order, with
   no stored balance. Checkout for one stamp already gives us that path.

### 1.2 Stamps through Stripe

- Use **hosted Checkout on both platforms** (a Custom Tab on Android). It covers
  iDEAL, 3-D Secure and wallets without a payment SDK in the app. PaymentSheet can
  come later; the server contract does not change.
- `POST /v1/stamps/checkout {pack: 1|3|5}` creates a `stamp_purchases` row and the
  Session. The amount comes only from the server, in **EUR** (the lab's `~$5`
  labels go away).
- Only the webhook credits stamps. The return URL just refreshes the balance.
- Handle `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`, `charge.refunded` and
  `charge.dispute.created`. Credit only when `payment_status = 'paid'`.
- An order with an empty balance buys a stamp first, then debits it. One path to a
  print order, not two.

### 1.3 Full version

**Android.** `launchBillingFlow` with `obfuscatedAccountId` = HMAC(account id).
The app sends the purchase token to `POST /v1/unlock/play`. The server calls the
Play Developer API, requires state `PURCHASED` (not `PENDING`), our package, our
product and a matching `obfuscatedAccountId`, grants, then acknowledges. Google
refunds purchases that are not acknowledged within three days, so a retry job
covers a crash between grant and acknowledge. On start the app also sends any
owned purchase, which repairs an interrupted one.

**Refunds.** Read real-time developer notifications and the voided purchases API.
A refund ends that purchase; the account stays unlocked if another is active.

**Across devices.** Both rails write to the same account, and every client reads
`GET /v1/me/billing`. A signed-in account that is already unlocked never sees the
offer. Play's published pages allow consumption of content paid for elsewhere but do
not spell out the case where the app also sells it; see section 8.

`grant_lifetime()` holds one grant forever and cannot be revoked, so keep the
purchases beside it:

```sql
CREATE TABLE unlock_purchases (
  id            uuid PRIMARY KEY,
  account_id    uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  provider      text NOT NULL CHECK (provider IN ('PLAY','STRIPE','GRANT')),
  provider_ref  text NOT NULL,          -- sha256(purchase token) | payment intent | grant id
  status        text NOT NULL CHECK (status IN ('ACTIVE','REFUNDED')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  refunded_at   timestamptz,
  UNIQUE (provider, provider_ref),
  CHECK ((status = 'REFUNDED') = (refunded_at IS NOT NULL))
);
```

`account_send_access.lifetime_*` becomes a projection of "has an ACTIVE purchase",
updated in the same transaction. Add `revoke_lifetime()` next to `grant_lifetime()`.

**Trial.** Add `policy_version = 2`: one bucket, `free_slot IN (1,2,3)`. The
constraints on `send_publications` and `admit()` change together. The receipt per
capsule already makes the count idempotent. A capsule that belongs to a print order
gets `funding = 'PRINT_ORDER'` and uses no free slot, which is what the app promises.

## 2. Stamp ledger

Two buckets. `PAID` can be refunded and gifted. `BONUS` (promo, referral, received
gifts) can only be spent on a print order. This stops promo stamps from being farmed
into other accounts.

```sql
CREATE TABLE stamp_accounts (
  account_id     uuid PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  paid_balance   integer NOT NULL DEFAULT 0 CHECK (paid_balance  >= 0),
  bonus_balance  integer NOT NULL DEFAULT 0 CHECK (bonus_balance >= 0),
  frozen_at      timestamptz,           -- open dispute: no spending or gifting
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stamp_ledger_entries (
  id                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id         uuid NOT NULL REFERENCES stamp_accounts(account_id) ON DELETE RESTRICT,
  bucket             text NOT NULL CHECK (bucket IN ('PAID','BONUS')),
  delta              integer NOT NULL CHECK (delta <> 0),
  kind               text NOT NULL,
  ref_id             text NOT NULL,     -- purchase, order, voucher or redemption id
  idempotency_key    text NOT NULL UNIQUE,
  reverses_entry_id  bigint UNIQUE REFERENCES stamp_ledger_entries(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_kind_sign CHECK (
    (kind IN ('PURCHASE','PROMO','REFERRAL','GIFT_CLAIM','PRINT_REFUND','GIFT_RETURN') AND delta > 0) OR
    (kind IN ('PRINT_DEBIT','GIFT_ATTACH','PURCHASE_REVERSAL') AND delta < 0)),
  CONSTRAINT ck_refund_links CHECK (
    (kind IN ('PRINT_REFUND','GIFT_RETURN')) = (reverses_entry_id IS NOT NULL))
);
CREATE INDEX ix_stamp_ledger_account ON stamp_ledger_entries (account_id, id DESC);

CREATE FUNCTION stamp_ledger_append_only() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'stamp ledger is append-only'; END $$;
CREATE TRIGGER stamp_ledger_append_only BEFORE UPDATE OR DELETE ON stamp_ledger_entries
  FOR EACH ROW EXECUTE FUNCTION stamp_ledger_append_only();

CREATE TABLE stamp_purchases (
  id                     uuid PRIMARY KEY,
  account_id             uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  stamps                 smallint NOT NULL CHECK (stamps IN (1,3,5)),
  amount_cents           integer NOT NULL CHECK (amount_cents > 0),
  currency               char(3) NOT NULL DEFAULT 'EUR',
  stripe_session_id      text UNIQUE,
  stripe_payment_intent  text UNIQUE,
  status                 text NOT NULL CHECK (status IN
                           ('CREATED','PAID','FAILED','REFUNDED','DISPUTED')),
  created_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE webhook_events (           -- shared by Stripe, Play and Print.one
  provider     text NOT NULL,
  event_id     text NOT NULL,           -- provider id, or sha256(body) if there is none
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  PRIMARY KEY (provider, event_id)
);
```

### 2.1 The one posting function

All changes go through `post()` in a new `remanence/stamps/ledger.py`, inside the
caller's transaction. No other code writes these tables.

```sql
-- 1. serialise everything for this account
SELECT paid_balance, bonus_balance, frozen_at
  FROM stamp_accounts WHERE account_id = :account FOR UPDATE;
-- 2. replay? same key and same facts: return it. Same key, other facts: fail loudly
SELECT * FROM stamp_ledger_entries WHERE idempotency_key = :key;
-- 3. guarded change: 0 rows means "no stamps", never a negative balance
UPDATE stamp_accounts SET paid_balance = paid_balance + :delta, updated_at = now()
 WHERE account_id = :account AND paid_balance + :delta >= 0;
-- 4. the record
INSERT INTO stamp_ledger_entries (...) VALUES (...);
```

The replay check must come **after** the lock, or two concurrent retries can both
miss it. The unique key stays as the last line of defence.

| Event | Key | Effect |
| --- | --- | --- |
| Stripe payment | `purchase:<purchase id>` | `+n` PAID |
| Promo | `promo:<campaign>:<account>` | `+n` BONUS |
| Referral | `referral:<referral id>:<referrer or referee>` | `+1` BONUS |
| Print order | `print:<order id>` | `-1`, BONUS first, then PAID |
| Print failed or cancelled | `print-refund:<order id>` | `+1` in the **same bucket** |
| Reply stamp attached | `gift:<voucher id>` | `-1` PAID |
| Reply stamp claimed | `gift-claim:<voucher id>` | `+1` BONUS for the recipient |
| Reply stamp returned | `gift-return:<voucher id>` | `+1` PAID for the sender |
| Stripe refund or dispute | `purchase-reversal:<purchase id>` | up to `-n` PAID |

Keys describe the business fact, not the webhook delivery, so two different Stripe
events about one payment still credit once.

**Chargeback after spending.** Take back what is left in PAID, set `frozen_at`,
record the shortfall on the purchase, tell the operator. The balance never goes
negative. Refunds that we issue cover unused PAID stamps only.

**Lock order everywhere:** capsule → voucher → print order → stamp account.

**Nightly check** in `remanence.maintenance`: both balances equal the ledger sums,
and every `FAILED` or `CANCELLED` order has exactly one refund. Alert, never auto-fix.

## 3. Printing with Print.one

### 3.1 What the server may see

| Data | Server | Print.one |
| --- | --- | --- |
| Capsule photos, video, voice, letter, song | Ciphertext only | Never |
| Printed front | **Yes, readable** | Yes |
| Recipient's name and postal address | Yes, encrypted at rest, short-lived | Yes |
| Printed back (fixed line, place, date) | Yes | Yes |

Two things need fixing in the product, not just the server:

- **"Your remanence" as a cover leaks the capsule.** `OwnCollageCover` draws the
  private photos and the note onto the front. Printed, it would be readable by us,
  Print.one and the postman, while the preview says "the photos, letter and song
  aren't printed". **Leave it out of the first release.** If it returns, it needs its
  own consent step that says exactly this.
- **"only the printer sees the address" will be false**, because it passes through
  our server. Replace with: "we use the address only to print and mail this postcard,
  then delete it". Both changes touch 25 languages on Android and web.

Cover prompts go to an image provider in plaintext. Say so near the field, and never
send the person's photos.

### 3.2 Print file

| | Value |
| --- | --- |
| Product | `POSTCARD_A6`, landscape, 148 × 105 mm, 350 gsm FSC, `MATTE` by default (less glare for scanning) |
| Full image with bleed | **1819 × 1311 px** at 300 DPI |
| Bleed | 35 px (3 mm) on every side; trimmed card is 1749 × 1241 px |
| Colour and size | sRGB, not CMYK; 10 MB limit per file |
| Back | The **right-hand part is reserved** for address, barcode and postage |

- The lab renders 2048 × 1366 (3:2). A6 with bleed is 1.39:1, so change `PRINT_W/H`
  on Android and the web twin. Do not stretch or crop the old size.
- Keep faces and text at least 5 mm inside the trim line.
- The client uploads a PNG or high-quality JPEG. The server decodes it, checks the
  exact size, strips metadata and re-encodes it. Print.one takes HTML pages and
  images, not a ready PDF; it renders the PDF itself.
- **Compute the recognition fingerprint from the trimmed 1749 × 1241 area**, not
  from the bleed image, because that is the card the recipient will photograph.
- The back is our fixed template: "scan this postcard in remanence to open what's
  inside", `remanence.to`, postmark. No free text in the first release: it would be
  plaintext and would need moderation.

### 3.3 Calling the API

Print.one labels v2 "legacy" and v3 "latest", but v3 is built around campaigns; single
orders exist only at `POST /v2/orders`. Use v2 behind a `PrintProvider` interface
with a fake for tests, and ask Print.one how long v2 stays.

1. `POST /v2/customfiles`: upload the front, named after the order id.
2. `POST /v2/orders`: `recipient`, `templateId` (one shared template),
   `finish`, `mergeVariables` (front file name, place, date), `billingId` = order id.
3. Delete the custom file after dispatch. The account has 250 MB by default.

Send `Idempotency-Key: <order id>`. It is remembered for only **24 hours**. After an
unclear timeout older than that, look the order up by `billingId` before retrying.
A LIVE key prints immediately; a TEST key never prints. Refuse to start if the key
type does not match `REMANENCE_MODE`.

### 3.4 Order states

```
draft ──► queued ──► printing ──► mailed ──► delivered
            │           │
            ├► cancelled├► failed        (both refund the stamp, once)
            └► failed   └► cancelled
```

| Our state | Set when |
| --- | --- |
| `draft` | Print file uploaded, nothing charged |
| `queued` | Order committed and stamp debited, in one transaction. Held for a **60-minute cancel window** |
| `printing` | Print.one accepted it: `order_created`, `order_pdf_created`, `order_pdf_queued`, `order_scheduled`, `order_pdf_delivered` |
| `mailed` | `friendlyStatus` is `Sent` |
| `delivered` | The recipient first opened the capsule. **Not reported by Print.one** |
| `failed` / `cancelled` | `order_failed` / `order_cancelled`, or cancelled by us |

Two traps:

- `order_pdf_delivered` appears to mean the *file* reached the printer, not that the
  card reached a mailbox. Never show it as delivered.
- Print.one offers no per-card tracking. We know the card arrived only when it is
  scanned. Until then History says "mailed, usually 5–9 days", never "delivered".

```sql
CREATE TABLE print_orders (
  id                 uuid PRIMARY KEY,  -- made by the client, doubles as its idempotency key
  account_id         uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  capsule_id         uuid NOT NULL UNIQUE REFERENCES capsules(id) ON DELETE RESTRICT,
  request_sha256     bytea NOT NULL CHECK (octet_length(request_sha256) = 32),
  state              text NOT NULL CHECK (state IN ('draft','queued','printing',
                       'mailed','delivered','failed','cancelled')),
  debit_entry_id     bigint UNIQUE REFERENCES stamp_ledger_entries(id),
  provider_order_id  text UNIQUE,
  front_object_key   text,
  failure_code       text,
  submit_after       timestamptz,
  queued_at          timestamptz,
  mailed_at          timestamptz,
  delivered_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CHECK (state = 'draft' OR debit_entry_id IS NOT NULL)
);
CREATE INDEX ix_print_orders_due ON print_orders (submit_after) WHERE state = 'queued';

CREATE TABLE print_order_addresses (    -- separate, so that deletion is one DELETE
  order_id    uuid PRIMARY KEY REFERENCES print_orders(id) ON DELETE CASCADE,
  key_id      text NOT NULL,
  ciphertext  bytea NOT NULL,           -- AEAD, order id as associated data
  created_at  timestamptz NOT NULL DEFAULT now()
);
```

**Webhook** `POST /v1/webhooks/print-one`. Check `X-Webhook-HMAC-SHA256` over the raw
body, record the event, then **fetch `GET /v2/orders/{id}` and act on that**. Events
can be repeated or arrive out of order, and the fetched state is the truth. Answer
within 30 seconds. Never log or store the body: it can contain the address.

**Reconciler**, every 15 minutes: submit due orders with `FOR UPDATE SKIP LOCKED`,
and poll orders with no change for 24 hours. Webhook retries are not documented, so
polling is required, not optional.

**Refunds** happen in the same transaction as the move to `failed` or `cancelled`.
A timeout is not a failure: do not refund until Print.one's state is known.

**Cancelling.** Inside the window it is purely ours and always works. Later, call
`POST /v2/orders/{id}/cancel`: 200 means cancel and refund; 412 means too late, and
the app says so. A card lost after `mailed` goes to support; reprints are a manual credit.

### 3.5 The capsule waits for the card

1. The client renders the front, fingerprints the trimmed area, seals the capsule for
   the recipient, uploads the ciphertext and creates the order.
2. The capsule is finalised but **held**: it is not offered to the recipient.
3. On `mailed` the hold is released. On `failed` or `cancelled` it is revoked.

**Assign `publication_sequence` at release, not at finalisation.** Recipients sync
with a cursor over that number. If a held capsule takes number 7 and number 8 is
synced first, the client moves past 7 and never sees the card. The delivery row should
therefore be created at release. This touches `finalize_service.py` and needs its own
concurrency test.

First release: recipients with an account only. First gifts by phone are a separate
protocol and can follow later.

### 3.6 History

Serve print status from a **new** endpoint, `GET /v1/me/print-orders`: `capsule_id`,
`state`, `updated_at`, `can_cancel`, `cancel_until`, `stamp_refunded`. The new clients
join it to History by `capsule_id`. Do not add fields to `GET /v1/capsules/outgoing`:
the web client checks its exact keys and would reject the whole page.

### 3.7 Address retention

| Data | Deleted |
| --- | --- |
| Address, delivered or mailed order | 30 days after `mailed_at` |
| Address, failed or cancelled order | 7 days after the final state |
| Address or front from an abandoned draft | 24 hours |
| Front image, ours and Print.one's copy | 30 days after `mailed_at` |
| Kept | State, times, country, amounts. No name, no street |

- **Print.one keeps personal data for 90 days by default**, or less on written
  instruction. Get 30 days in writing before promising it in the policy.
- The address key lives outside the database and outside its backups. Set the backup
  retention so that the total stays within what the policy says.
- Deletion runs in `remanence.maintenance` and reports failures. Test it with a clock.
- The recipient is often not our user and did not give us the address. The privacy
  policy must cover this (GDPR Article 14); Print.one becomes a named processor.
- Payment records have their own legal retention (seven years in the Netherlands).
  Account deletion anonymises them; it does not remove them.

## 4. Reply stamp ("положить марку на ответ")

The stamp is a server record beside the capsule, **not inside it**. The person adds it
after sending, when the capsule is already sealed and signed, so it cannot go inside
without breaking that. End-to-end encryption is unaffected. The server does learn that
this capsule carries a stamp, which it must in order to move value.

```sql
CREATE TABLE reply_stamps (
  id                 uuid PRIMARY KEY,  -- voucher id, random
  capsule_id         uuid NOT NULL UNIQUE REFERENCES capsules(id) ON DELETE RESTRICT,
  sender_id          uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  recipient_id       uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  attach_entry_id    bigint NOT NULL UNIQUE REFERENCES stamp_ledger_entries(id),
  state              text NOT NULL CHECK (state IN ('ATTACHED','CLAIMED','RETURNED')),
  expires_at         timestamptz NOT NULL,
  settled_at         timestamptz,
  CHECK (sender_id <> recipient_id),
  CHECK ((state = 'ATTACHED') = (settled_at IS NULL))
);
```

| Step | Call | Rule |
| --- | --- | --- |
| Attach | `PUT /v1/capsules/{id}/reply-stamp` | Sender only, capsule not opened or revoked, debits 1 PAID |
| Take it out | `DELETE` on the same path | While `ATTACHED`; returns 1 PAID |
| Reveal | `GET /v1/capsules/{id}/reply-stamp`, called after first open | Recipient only, 404 until `first_opened_at` is set, so the surprise is not spoiled |
| Claim | `POST /v1/reply-stamps/{id}/claim` when the stamp is tapped | Recipient only, and `first_opened_at` must be set |
| Cancelled capsule | Inside `revoke_service` | Same transaction returns the stamp |
| Expiry | Maintenance job, 180 days after the capsule is released | Returns the stamp; sender sees it in History |

The voucher id alone is worth nothing: a claim needs the recipient's signed-in
account. Claim, removal and expiry race safely because each starts with
`UPDATE ... SET state = ... WHERE id = :id AND state = 'ATTACHED'`; whoever changes
the row settles it, everyone else reads the result. A repeated claim returns success
without a second credit.

A claimed stamp is `BONUS`, so it can send a reply but not be passed on. The app
currently credits the stamp when the postcard opens; change it to the tap. Hide the
card for postcards to yourself.

## 5. Promo codes and referrals

```sql
CREATE TABLE promo_campaigns (
  id               uuid PRIMARY KEY,
  name             text NOT NULL,
  stamps           smallint NOT NULL CHECK (stamps BETWEEN 1 AND 5),
  max_redemptions  integer NOT NULL CHECK (max_redemptions > 0),
  redeemed         integer NOT NULL DEFAULT 0,
  starts_at        timestamptz NOT NULL,
  ends_at          timestamptz NOT NULL,
  CHECK (redeemed <= max_redemptions), CHECK (ends_at > starts_at)
);
CREATE TABLE promo_codes (
  code_hmac    bytea PRIMARY KEY,       -- keyed hash of the normalised code
  campaign_id  uuid NOT NULL REFERENCES promo_campaigns(id),
  single_use   boolean NOT NULL,
  used_at      timestamptz
);
CREATE TABLE promo_redemptions (
  campaign_id  uuid NOT NULL REFERENCES promo_campaigns(id),
  account_id   uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  redeemed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, account_id)
);
CREATE TABLE referrals (
  id           uuid PRIMARY KEY,
  referrer_id  uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  referee_id   uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  state        text NOT NULL CHECK (state IN ('PENDING','REWARDED','REJECTED')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  rewarded_at  timestamptz,
  CHECK (referrer_id <> referee_id)
);
```

**Promo codes.** Single-use codes carry at least 50 random bits; campaign codes are
readable words with a hard cap. One redemption per campaign and account. Ten attempts
an hour per account, plus a limit per IP. The current limiter is per process, so count
attempts in Postgres. Wrong, expired and used-up codes get one answer; only "you've
already used this code" is separate. Codes grant stamps only. A free full version on
Android goes through Play's own promo codes.

**Referrals.** The friend enters the code within 14 days of registering and before
their first order. Both get +1 BONUS when the friend's first printed card reaches
`mailed`, and only if:

- that card was paid with a **PAID** stamp, so each reward is backed by a real purchase;
- the referrer has had fewer than 5 rewards this month and 20 in total;
- the two accounts do not share a Stripe card fingerprint;
- the purchase is not refunded or disputed.

Anything suspicious is marked `REJECTED` for review and never silently reversed.
**Cost:** each referral gives away two printed cards against one sold. Work out the
margin with the real card price before choosing +1/+1, and keep a switch to stop it.

## 6. Rollout

### 6.1 Not breaking Build 73

- The server adds **new endpoints only**. Build 73 keeps its local lab and never calls
  them. Do not add fields to existing responses: Android's shared `NetworkJson` has
  `ignoreUnknownKeys = false`, and the web client compares exact keys.
- Lab balances, lab full version and lab promo use are ignored, not migrated. The
  screen already says "test mode". A one-off BONUS stamp for beta testers is a kind
  replacement and costs a known amount; it is an ordinary promo campaign.
- The new app deletes the lab preferences file once, after its first successful
  `GET /v1/me/billing`.
- That endpoint also returns server flags (`stamps_enabled`, `orders_enabled`,
  `unlock_enabled`). They replace the build-type check, so anything can be switched
  off without a release. No answer means the feature is hidden, never the lab.
- Do not enforce the trial while Build 73 is in use. It shows its own local count,
  and the server would refuse sends that it calls free.

### 6.2 Pull requests, in order

| # | PR | Done when |
| --- | --- | --- |
| 0 | **Test print, no product code.** One A6 matte card from the TEST then LIVE key, photographed and matched | Recognition works on the printed card. **If not, stop here** |
| 1 | Server: stamp ledger, `post()`, nightly check (migration 0023) | Concurrency tests pass: 1 stamp, 20 parallel debits, 1 success |
| 2 | Server: `GET /v1/me/billing` and flags, all off | Build 73 unaffected in production |
| 3 | Clients: async `PostcardBilling`, `RemoteBilling` behind flags, lab only in debug builds | Both apps run with every flag off and on |
| 4 | Server: Stripe Checkout and webhooks, in test mode | Replayed, reordered and forged webhooks tested |
| 5 | Server: print file intake, address encryption, `PrintProvider` with fake and TEST key, reconciler | Every state and both refund paths covered |
| 6 | Server: held capsules, sequence at release | Cursor test proves that no held card is lost |
| 7 | Clients: A6 size, ISO countries, order submission, History status, corrected texts in 25 languages | End to end with the TEST key |
| 8 | Reply stamps, promo codes, then referrals (separate flags) | Claim, removal and expiry races tested |
| 9 | Full version: Play Billing, web Stripe, trial policy v2, enforcement | License testers buy, restore and refund on both platforms |
| 10 | Privacy policy, terms, Play Data safety, live keys | Published in the **same** release that turns orders on |
| 11 | Remove the lab classes and old flags | No Build 73 traffic for 30 days |

Turn on in this order: own account → testers → Netherlands → more countries. PR 9 does
not depend on printing and can move ahead of PR 5 if the full version should earn first.

**Watch from day one:** ledger mismatch (must be 0), orders stuck in `queued` or
`printing`, refund rate, webhook signature failures, addresses past their deadline
(must be 0).

## 7. Decisions for the owner

1. Trial: 3 sends in total, as the app says, or 2 + 2, as the server says? This
   document assumes 3.
2. Beta testers were told that the full version "opens without payment" during the
   beta. Do they keep it?
3. EUR prices for 1, 3 and 5 stamps and for the full version, including VAT.
4. Launch countries, and one price for all of them or by region.
5. Do unused stamps expire? Simplest and safest: no.

## 8. To confirm before building

| Question | Who |
| --- | --- |
| Cost per A6 card with postage, per country. The pricing page showed no figure | Print.one |
| When `friendlyStatus` becomes `Sent`, and whether webhooks are retried | Print.one, TEST key |
| 30-day deletion instead of 90; how long v2 stays | Print.one, in writing |
| Our exact Play fee for a one-time product | Play Console |
| Prepaid stamps outside Play Billing; web-bought full version in an app that also sells it | Play developer support, in writing |
| Stripe live mode needs the company registration (KvK) | Owner |
| VAT on prepaid stamps (voucher rules, OSS), the 14-day withdrawal right on unused stamps, Article 14 notice | Accountant, lawyer |

## Sources

- Play: [Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738), [policy FAQ](https://support.google.com/googleplay/android-developer/answer/10281818), [service fees](https://support.google.com/googleplay/android-developer/answer/112622), [June 2026 fee change](https://android-developers.googleblog.com/2026/06/play-expanded-billing.html)
- Stripe: [Netherlands pricing](https://stripe.com/en-nl/payments/pricing), [EEA card rates](https://support.stripe.com/questions/pricing-updates-for-businesses-based-in-the-european-economic-area-(eea))
- Print.one: [API v2](https://docs.print.one/v2), [specifications](https://help.development.print.one/designs/specifications), [images](https://help.development.print.one/designs/images), [idempotency](https://help.development.print.one/api/idempotency), [webhooks](https://help.development.print.one/api/webhooks), [processing agreement](https://print.one/processing-agreement/)
