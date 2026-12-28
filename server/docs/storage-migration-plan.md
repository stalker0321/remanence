# Blob storage migration: VPS disk to Hetzner Object Storage, with a Backblaze B2 copy

Status: plan, nothing implemented. Written 2026-12-28 against `e2ae5804`.

**Decision.** Primary copy in Hetzner Object Storage (Germany), offsite copy in Backblaze B2
(EU Central, Amsterdam). PostgreSQL and upload staging stay on the VPS. Clients and the HTTP API do not change.

**Three things to know first**

1. Free disk is the limit, not blob count. "30 GB or 10k capsules" is too late for this server (section 2).
2. In `dual` mode new blobs exist only in S3, where `deploy/backup-prod.sh` cannot see them. The B2 job must run
   *before* the switch (section 5).
3. The API has no range reads today, and this plan does not add them (section 1).

## 1. What exists today

Code: `src/remanence/storage/` (`base.py` contract, `local.py` disk adapter, `staging.py` upload staging).

| Path under `REMANENCE_BLOB_ROOT` (`/var/lib/remanence/blobs`) | Written by |
|---|---|
| `capsules/<capsule_id>/<blob_id>.blob` | `capsules/draft_service.py`, stored in `capsule_blobs.object_key` |
| `pending/<delivery_id>/<blob_id>` | `pending/api.py::_blob_key`, not stored as a column |
| `.staging/.remanence-staging-*` | `CiphertextStager`, removed after each request |

Keys are reused unchanged as S3 keys, so there is no database migration.

Upload: request stream → `CiphertextStager` (bounded, hashed, fsynced) → `BlobStore.put` → row marked `STORED`.
Download: `stat` → compare with the database → `open_reader` → 64 KiB chunks.

### Invariants the S3 adapter must keep

| Invariant | On disk | On S3 |
|---|---|---|
| Nothing visible until size and SHA-256 match | temp file, verify, then `os.link` | verify a local spool, then one `PutObject` |
| Publish is atomic | `os.link` | a single PUT is all-or-nothing. The largest blob is 8,388,641 bytes, so never use multipart |
| Write-once | `FileExistsError` | `If-None-Match: *`, 412 means the key exists |
| Same bytes again succeed, different bytes raise `BlobConflictError` | `stat` and compare | same, after a 412 |
| Read starts at the current source position | sequential `read` | same |
| Bounded memory | 64 KiB chunks | same; the spool is on disk because the unit has `MemoryMax=1G` |
| Missing key: `BlobNotFoundError` on read, no-op on delete | yes | yes |
| Outage is never reported as "not found" | `BlobStoreError` | same; only a 404 becomes `BlobNotFoundError` |
| Errors carry no keys or provider text | generic messages | same, `raise ... from None` |

**Range requests.** `GET /v1/capsules/{id}/blobs/{id}` deliberately rejects `Range` and `Content-Range` with 422
(`_reject_range_headers`, covered by `test_capsule_blob_download_endpoint.py`). `BlobStore` has no offset argument.
Keep both: blobs are at most 8 MB and AES-GCM needs the whole blob before anything can be trusted.
If ranges are ever needed, add `open_range(key, start, length)` as a separate change.

### One deliberate change: `stat`

On disk, `stat` re-reads and hashes the whole file. A literal port would download every blob twice per request and
up to nine blobs inside the finalize transaction. The S3 adapter uses `HEAD` and returns the SHA-256 saved as object
metadata at upload, after the bytes were verified. Without that metadata it falls back to a full read and hash.

The cost: `stat` no longer notices corruption at rest. Clients still do (AEAD tag), and the full audit in section 4
runs monthly to find it on our side.

### Existing gaps to fix in the same change

- `maintenance.py` builds `LocalFileBlobStore` itself. Left alone, it would never delete aborted blobs from S3.
  `main.py` and `maintenance.py` must share one `build_blob_store(settings)`.
- `/readyz` looks for `blob_store.root`, which `LocalFileBlobStore` does not have, so storage always reports `ok`.
  Add a real `check()`.
- I found no code that deletes `pending/` blobs. They accumulate on any backend.

## 2. When to move

Measured on the live server, 2026-12-28:

| | |
|---|---|
| Blobs | 175 files, 66 MB, 27 capsules |
| Average capsule | 2.46 MB measured; 5.1 MB in the cautious model in the unit economics report |
| VPS disk | 75 GB, 91% used, **7.2 GB free** |
| Largest neighbours | `/home` 35 GB, `/var/lib/remanence/music` 12 GB |

`backup-prod.sh` keeps an encrypted mirror on the same disk, so **1 GB of blobs takes about 2 GB**.
Thirty GB of blobs would need about 60 GB, and 10,000 capsules (25–51 GB) would need 50–100 GB.

| Trigger, whichever comes first | Action |
|---|---|
| Free disk under 10 GB (**true today**) | Free space now: old worktrees, npm cache, old APK/AAB files |
| Blobs reach 1 GB (200–400 capsules) | Build the adapter, run the provider probe, start B2 |
| Blobs reach 5 GB (1,000–2,000 capsules), or free disk < 4 GB + 2 × expected blob growth over 60 days | Migrate |
| A second API server is needed | Migrate first; local disk cannot be shared |

At today's free space, keeping 4 GB in reserve leaves room for about 1.6 GB of blobs: roughly 310–650 capsules.
The growth plan could reach that in its first quarter. The 5 GB threshold assumes the cleanup has happened.

## 3. Adapter

Add `boto3` to `pyproject.toml`. Move key and expectation validation out of `local.py` into `storage/validation.py`,
so both adapters accept exactly the same keys.

### `storage/s3.py`

```python
"""S3-compatible BlobStore. One verified, conditional PutObject per blob; no multipart."""

import base64
import hashlib
import re
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import BinaryIO

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from remanence.storage.base import (
    BlobConflictError, BlobInfo, BlobIntegrityError, BlobNotFoundError, BlobStoreError,
)
from remanence.storage.validation import validate_expectations, validate_key

_CHUNK = 64 * 1024
_SHA256_HEX = re.compile(r"[0-9a-f]{64}")


def build_s3_client(*, endpoint: str, region: str, access_key: str, secret_key: str):
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        region_name=region,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        config=Config(
            signature_version="s3v4",
            # put() runs inside a database transaction: fail fast.
            connect_timeout=2,
            read_timeout=10,
            retries={"total_max_attempts": 2, "mode": "standard"},
            max_pool_connections=32,
            # Newer botocore adds CRC trailers that some S3-compatible services reject.
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )


def _status(error: ClientError) -> int:
    return error.response.get("ResponseMetadata", {}).get("HTTPStatusCode", 0)


class S3BlobStore:
    def __init__(self, client, bucket: str, spool_dir: Path) -> None:
        self._s3 = client
        self._bucket = bucket
        self._spool_dir = spool_dir
        spool_dir.mkdir(mode=0o700, parents=True, exist_ok=True)

    def check(self) -> None:
        try:
            self._s3.head_bucket(Bucket=self._bucket)
        except (ClientError, BotoCoreError):
            raise BlobStoreError("blob store unavailable") from None

    def put(self, key: str, source: BinaryIO, *, expected_size: int, expected_sha256: str) -> BlobInfo:
        validate_expectations(expected_size, expected_sha256)
        validate_key(key)
        with tempfile.TemporaryFile(dir=self._spool_dir) as spool:
            sha256, md5, size = hashlib.sha256(), hashlib.md5(usedforsecurity=False), 0
            while chunk := source.read(_CHUNK):
                size += len(chunk)
                if size > expected_size:
                    break
                sha256.update(chunk)
                md5.update(chunk)
                spool.write(chunk)
            if size != expected_size or sha256.hexdigest() != expected_sha256:
                raise BlobIntegrityError("blob integrity check failed")
            spool.seek(0)
            info = BlobInfo(key=key, size=size, sha256_hex=expected_sha256)
            try:
                self._s3.put_object(
                    Bucket=self._bucket,
                    Key=key,
                    Body=spool,
                    ContentLength=size,
                    ContentMD5=base64.b64encode(md5.digest()).decode(),
                    ContentType="application/octet-stream",
                    Metadata={"sha256": expected_sha256},
                    IfNoneMatch="*",
                )
            except ClientError as error:
                if _status(error) != 412:
                    raise BlobStoreError("blob write failed") from None
            except BotoCoreError:
                raise BlobStoreError("blob write failed") from None
            else:
                return info
        # 412: the key exists. Also reached when a retry follows a PUT whose reply was lost.
        if self.stat(key) != info:
            raise BlobConflictError("blob already exists")
        return info

    @contextmanager
    def open_reader(self, key: str) -> Iterator[BinaryIO]:
        validate_key(key)
        try:
            body = self._s3.get_object(Bucket=self._bucket, Key=key)["Body"]
        except ClientError as error:
            if _status(error) == 404:
                raise BlobNotFoundError(key) from None
            raise BlobStoreError("blob read failed") from None
        except BotoCoreError:
            raise BlobStoreError("blob read failed") from None
        try:
            yield body
        finally:
            body.close()

    def stat(self, key: str) -> BlobInfo:
        validate_key(key)
        try:
            head = self._s3.head_object(Bucket=self._bucket, Key=key)
        except ClientError as error:
            if _status(error) == 404:
                raise BlobNotFoundError(key) from None
            raise BlobStoreError("blob stat failed") from None
        except BotoCoreError:
            raise BlobStoreError("blob stat failed") from None
        saved = head.get("Metadata", {}).get("sha256", "")
        if _SHA256_HEX.fullmatch(saved):
            return BlobInfo(key=key, size=head["ContentLength"], sha256_hex=saved)
        return self.stat_full(key)  # for example, restored by a plain rclone copy

    def stat_full(self, key: str) -> BlobInfo:
        """Read and hash the stored bytes. Used by the audit."""
        digest, size = hashlib.sha256(), 0
        with self.open_reader(key) as reader:
            try:
                while chunk := reader.read(_CHUNK):
                    size += len(chunk)
                    digest.update(chunk)
            except Exception:
                raise BlobStoreError("blob read failed") from None
        return BlobInfo(key=key, size=size, sha256_hex=digest.hexdigest())

    def delete(self, key: str) -> None:
        validate_key(key)
        try:
            self._s3.delete_object(Bucket=self._bucket, Key=key)
        except (ClientError, BotoCoreError):
            raise BlobStoreError("blob delete failed") from None
```

A missing *bucket* also answers 404. `check()` in `/readyz` and at startup catches that, so a config typo cannot
look like lost blobs.

### `storage/dual.py`

```python
"""Migration mode: write to S3; read S3 first, then the old disk."""

from collections.abc import Callable, Iterator
from contextlib import ExitStack, contextmanager
from typing import BinaryIO

from remanence.storage.base import (
    BlobConflictError, BlobInfo, BlobNotFoundError, BlobStore, BlobStoreError, InvalidBlobKeyError,
)


class DualReadBlobStore:
    def __init__(self, new: BlobStore, old: BlobStore, on_fallback: Callable[[], None]) -> None:
        self._new, self._old, self._on_fallback = new, old, on_fallback

    def check(self) -> None:
        self._new.check()

    def put(self, key: str, source: BinaryIO, *, expected_size: int, expected_sha256: str) -> BlobInfo:
        try:
            old = self._old.stat(key)
        except BlobNotFoundError:
            pass
        else:
            if (old.size, old.sha256_hex) != (expected_size, expected_sha256):
                raise BlobConflictError("blob already exists")
        return self._new.put(key, source, expected_size=expected_size, expected_sha256=expected_sha256)

    def _fallback(self, error: BlobStoreError, read_old):
        if isinstance(error, InvalidBlobKeyError):
            raise error
        try:
            result = read_old()
        except BlobNotFoundError:
            raise error from None  # an S3 outage stays an outage, not a 404
        self._on_fallback()
        return result

    def stat(self, key: str) -> BlobInfo:
        try:
            return self._new.stat(key)
        except BlobStoreError as error:
            return self._fallback(error, lambda: self._old.stat(key))

    @contextmanager
    def open_reader(self, key: str) -> Iterator[BinaryIO]:
        with ExitStack() as stack:
            try:
                reader = stack.enter_context(self._new.open_reader(key))
            except BlobStoreError as error:
                reader = self._fallback(
                    error, lambda: stack.enter_context(self._old.open_reader(key))
                )
            yield reader

    def delete(self, key: str) -> None:
        # Disk first. The copy job re-checks the disk after each upload, so this
        # order leaves no window in which it can bring a deleted blob back.
        try:
            self._old.delete(key)
        finally:
            self._new.delete(key)
```

### Settings and wiring

| Variable | Value |
|---|---|
| `REMANENCE_BLOB_BACKEND` | `local` (default), `dual`, `s3` |
| `REMANENCE_S3_ENDPOINT` / `_REGION` / `_BUCKET` | `https://fsn1.your-objectstorage.com` / `fsn1` / bucket name |
| `REMANENCE_S3_ACCESS_KEY` / `_SECRET_KEY` | `SecretStr`; required for `dual` and `s3`, otherwise refuse to start |

`REMANENCE_BLOB_ROOT` stays required: staging and the spool live in `<root>/.staging`. The spool uses unlinked
temporary files, so a crash leaves nothing behind.

`put` runs while the request holds a database connection (pool 10 + 20 overflow). With the timeouts above, a dead S3
endpoint can hold one for roughly 25 seconds. If the probe shows slow uploads, move `put` outside the transaction first.

### Tests

Run the existing `test_local_blob_put.py` and reader cases against both adapters through one parametrised fixture. Add:
lost PUT reply followed by a retry, 403/500/timeout never become `BlobNotFoundError`, missing `sha256` metadata,
`dual` fallback, S3 outage with the blob absent on disk, delete during copy.

## 4. Buckets and provider probe

| | Hetzner (primary) | Backblaze B2 (offsite) |
|---|---|---|
| Location | `fsn1`, Falkenstein. The VPS is in Nuremberg, so the database and blobs are not on one site | EU Central, Amsterdam. **The region is fixed when the account is created and cannot be changed** |
| Bucket | private, **versioning off** | private, versions kept, lifecycle `daysFromHidingToDeleting: 30` |
| Why | Hetzner does not support conditional PUT on versioned buckets, and write-once depends on it | keeps a 30-day undo, like the current backup |
| Access | a separate Hetzner project: by default a key opens every bucket in its project | a key limited to this bucket |

Versioning off also means no Object Lock on the primary. B2 is the protection against accidental deletion.

Hetzner's documentation excludes conditional PUT only for versioned buckets. That is not proof it works on ordinary
ones, so **probe before writing production code**, using a throwaway bucket:

1. Two PUTs of one key with `If-None-Match: *`: the second returns 412.
2. Twenty parallel PUTs of different bytes to one key: exactly one succeeds.
3. A wrong `Content-MD5` is rejected and the key stays absent.
4. `x-amz-meta-sha256` comes back from HEAD.
5. p50/p95 from the VPS for HEAD, and for PUT and GET of 1 MB and 8 MB.

If 1 or 2 fails, stop. A HEAD followed by a plain PUT is not a safe substitute; use a database lock per key instead.

## 5. Migration

There is no maintenance window. Each mode change restarts the single `remanence-backend` process, so expect a few
seconds of refused connections; clients can retry because uploads are idempotent.

| Step | Do | Go on when |
|---|---|---|
| 0 | Create buckets, run the probe, sign both data processing agreements | probe passes |
| 1 | Deploy the adapter with `BACKEND=local` | tests pass, `/readyz` uses `check()` |
| 2 | Start the B2 job (below) and its failure alert | a test object was restored from B2 |
| 3 | `BACKEND=dual` for API and maintenance | a new upload is in Hetzner, then in B2 |
| 4 | Run `migrate_blobs.py copy`, then `verify` | 0 errors, `rclone check` clean |
| 5 | Wait 7 days | 0 fallback reads |
| 6 | Remove the blob part of `backup-prod.sh`, **then** `BACKEND=s3` | a restore into an empty directory works |
| 7 | Keep the old files 30 days, then delete them | a second `verify` against the database |

**Why step 6 has that order.** `backup-prod.sh` treats a blob missing from disk as deleted and prunes its backup after
30 days. Its guard only covers a completely empty directory. Cleaning up old files while it still runs would slowly
erase the old backups.

### `scripts/migrate_blobs.py`

`rclone copy` or `aws s3 sync` would move the bytes but not set the `sha256` metadata, and neither knows which hash the
database expects. The copy therefore goes through the adapter. It can be stopped and repeated safely.

```python
"""copy: disk -> S3.  verify: re-read every S3 object and compare with disk and database."""

import sys
from pathlib import Path

from sqlalchemy import select

from remanence.capsules.blob_models import CapsuleBlob, CapsuleBlobState
from remanence.pending.claim_models import PendingDelivery


def declared_hashes(session) -> dict[str, tuple[int, str]]:
    result = {
        blob.object_key: (blob.expected_ciphertext_size, blob.expected_ciphertext_sha256.hex())
        for blob in session.scalars(
            select(CapsuleBlob).where(CapsuleBlob.state == CapsuleBlobState.STORED)
        )
    }
    for delivery in session.scalars(select(PendingDelivery)):
        for entry in delivery.blob_declarations or []:
            key = f"pending/{delivery.id}/{entry['blob_id']}"
            result[key] = (entry["ciphertext_size"], entry["ciphertext_sha256_hex"])
    return result


def local_keys(root: Path):
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root)
        if path.is_file() and not any(part.startswith(".") for part in relative.parts):
            yield relative.as_posix()


def run(mode: str, root: Path, old, new, declared: dict[str, tuple[int, str]]) -> int:
    done = errors = 0
    for key in local_keys(root):
        try:
            disk = old.stat(key)
            if declared.get(key, (disk.size, disk.sha256_hex)) != (disk.size, disk.sha256_hex):
                raise ValueError("disk differs from database")
            if mode == "copy":
                with old.open_reader(key) as reader:
                    new.put(key, reader, expected_size=disk.size, expected_sha256=disk.sha256_hex)
                if not (root / key).exists():  # deleted while we were copying
                    new.delete(key)
            elif new.stat_full(key) != disk:
                raise ValueError("S3 differs from disk")
            done += 1
        except Exception as error:
            if not (root / key).exists():
                continue
            errors += 1
            print(f"ERROR {key}: {type(error).__name__}: {error}", file=sys.stderr)
    print(f"{mode}: {done} ok, {errors} errors")
    return 1 if errors else 0
```

The `main()` around it only builds settings, the session, `LocalFileBlobStore` and `S3BlobStore`. For step 7 and the
monthly audit, add a mode that walks `declared_hashes()` instead of the disk; blobs that a pending draft declared but
never uploaded are expected to be missing.

Independent check with a different tool, comparing MD5 with the S3 ETag:

```bash
rclone check /var/lib/remanence/blobs hetzner:remanence-blobs \
  --exclude '.staging/**' --exclude '.remanence-*' --one-way
# Slower, compares the actual bytes:
rclone check /var/lib/remanence/blobs hetzner:remanence-blobs \
  --exclude '.staging/**' --exclude '.remanence-*' --one-way --download
```

`--one-way` is required because newer blobs exist only in S3.

### Offsite copy to B2, hourly

`b2crypt:` is an rclone `crypt` remote over the B2 bucket. `docs/security.md` requires encrypted object-store backups,
and this also hides capsule IDs from the provider. **Keep the crypt password off the VPS as well**, next to the age key.

```bash
set -euo pipefail
count=$(rclone lsf -R --files-only hetzner:remanence-blobs | wc -l)
[ "$count" -gt 0 ] || { echo "primary is empty, refusing to sync" >&2; exit 1; }
rclone sync hetzner:remanence-blobs b2crypt: --size-only --immutable --max-delete 100
```

- `--immutable` refuses to replace an existing blob. `--size-only` is enough because keys are write-once.
- A deletion only hides the B2 file; the lifecycle rule removes it after 30 days, the same grace period as today.
- Check contents monthly with `rclone cryptcheck hetzner:remanence-blobs b2crypt: --one-way`.
- Up to one hour of new blobs can be lost if Hetzner fails. Senders may still have the originals; the server does not.
- PostgreSQL backups continue through `backup-prod.sh`. Blobs without the database are useless.

### Rollback

| From | How |
|---|---|
| `dual` | Stay in `dual` if possible. To return to `local`, first copy new blobs back: `rclone copy hetzner:remanence-blobs /var/lib/remanence/blobs --immutable`, then switch and run it once more |
| `s3`, old files kept | Switch to `dual` |
| Hetzner lost | `rclone copy b2crypt: <empty dir>`, then `migrate_blobs.py copy` into a new bucket |

Switching straight from `dual` to `local` makes every blob uploaded since step 3 unreadable.

## 6. Cost

Excluding VAT, at $1.09 per €1 and 730 hours per month.

| Blobs | Capsules (5.1–2.46 MB) | VPS disk needed (blobs + mirror) | Hetzner | B2 | **Total per month** |
|---|---|---|---|---|---|
| 5 GB | 1k–2k | 10 GB | €6.49 | €0.00 | **€6.49** |
| 30 GB | 6k–12k | 60 GB | €6.49 | €0.13 | **€6.62** |
| 100 GB | 20k–41k | 200 GB | €6.49 | €0.57 | **€7.06** |
| 1 TB | 196k–407k | 2 TB | €6.49 | €6.31 | **€12.80** |
| 3 TB | 588k–1.2M | 6 TB | €19.19 | €19.06 | **€38.25** |

**Local VPS.** €0 extra while blobs fit on the paid disk, which today means about 1.6 GB. After that you need a larger
server or a Hetzner Volume, at double the blob size. I could not read current prices for those, so compare them in
the Hetzner Console before deciding. S3 is not the cheapest option at 5 GB; it buys independence from the VPS disk.

Rates used:

- [Hetzner](https://www.hetzner.com/storage/object-storage/pricing/): €6.49 a month including 1 TB storage and about
  1 TB egress, then €0.0087 per TB-hour and €1 per TB egress. Requests, uploads and traffic inside `eu-central` are free,
  so API reads from the VPS cost nothing. Objects under 64 kB are billed as 64 kB.
- [Backblaze](https://www.backblaze.com/pricing.md): $6.95 per TB, first 10 GB free, egress free up to three times
  stored data. These are the published US West rates; **confirm the EU Central rate when creating the account**.

## 7. GDPR

- Both copies stay in the EU: Germany and the Netherlands. Keep `REGION` and endpoints under config review.
- EU *location* is not EU *jurisdiction*. Backblaze is a US company, so US legal process can reach it. It receives only
  double-encrypted data and no keys. If that is not acceptable, use a second Hetzner location; the trade-off is one
  vendor holding both copies.
- Payloads are ciphertext, but object names, sizes and times are still metadata linked to accounts.
- First gifts sent to a phone number are not end-to-end encrypted until claimed (`docs/pending-gifts-status.md`).
- Before step 3: accept both DPAs, and add both processors and the 30-day backup retention to the privacy policy.

## 8. Sources

Checked 2026-12-28: [Hetzner supported actions](https://docs.hetzner.com/storage/object-storage/supported-actions),
[Hetzner overview and limits](https://docs.hetzner.com/storage/object-storage/overview),
[Backblaze regions](https://www.backblaze.com/docs/cloud-storage-data-regions),
[Backblaze lifecycle rules](https://www.backblaze.com/docs/cloud-storage-lifecycle-rules).
Not measured: S3 latency from the VPS, and conditional PUT on a real Hetzner bucket.
