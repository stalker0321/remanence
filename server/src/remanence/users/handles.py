"""Canonical handle normalization."""

import re

_ALLOWED = re.compile(r"[a-z0-9_.]{3,30}")
_ASCII_LOWER_OFFSET = ord("a") - ord("A")
INVALID = "invalid handle"

# remanence.to/<nick> opens Create for that nick, so a nick cannot be a page,
# a file or a word the product may need. /c and /o are listed for completeness:
# a handle has at least three characters.
_ROUTES = frozenset("""
    about abuse account accounts admin administrator all alpha android anonymous api app
    apps appstore archive artwork assets auth balance beta billing blob blobs blog boot.js
    bot brand branding c callback capsule capsules card cards careers cdn ceo changelog
    checkout claim code codes confirm contact cookie cookies coupon coupons create credits
    debug delete delivery demo dev dmca docs download draft drafts email eula everyone
    export faq favicon.svg feed feedback fonts founder gallery gdpr gift gifts googleplay
    guest guide guides health healthz hello help history home how howto icons imprint
    inbox index.html install internal invite invites ios jobs kit landing learn legal
    letter letters login logout mail manifest.webmanifest media metrics mod moderator
    music myself news nobody none null o oauth official open opencv order ordered orders
    ort outbox owner pack packs partner partners passkey passkeys pay payment payments
    photo photos plan plans play plus postcard postcards premium press presskit preview
    pricing print printed printing privacy pro prod profile promo promos pwa readyz
    receive recovery redeem ref refer referral refund refunds register remanence
    remanence.to remanence_app reply report review roadmap robots.txt root scan security
    self send sent settings share shipping shop signin signup sitemap.xml staff staging
    stamp stamps static status store stories story style styles subscribe subscription
    support sw.js system team telemetry terms test testing tos track tracking trial
    undefined update updates user users verify video voice voucher vouchers wasm web
    webhook webhooks www
""".split())

# The people in our store screenshots, videos and previews. Nobody else may be them.
_DEMO_PEOPLE = frozenset("anya claire elena hanna lucas marco mila nina sanne sofia".split())

RESERVED = _ROUTES | _DEMO_PEOPLE


class HandleReserved(ValueError):
    """A well-formed handle nobody can claim; reported like a taken one."""


def ensure_claimable(handle_normalized: str) -> None:
    if handle_normalized in RESERVED:
        raise HandleReserved(INVALID)


def normalize_handle(raw: str) -> str:
    without_prefix = raw[1:] if raw.startswith("@") else raw
    folded = _ascii_fold(without_prefix)
    if _ALLOWED.fullmatch(folded) is None:
        raise ValueError(INVALID)
    return folded


def _ascii_fold(raw: str) -> str:
    chars = list(raw)
    changed = False
    for index, char in enumerate(chars):
        if "A" <= char <= "Z":
            chars[index] = chr(ord(char) + _ASCII_LOWER_OFFSET)
            changed = True
    return "".join(chars) if changed else raw
