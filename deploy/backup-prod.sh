#!/usr/bin/env bash
# Nightly encrypted backup of Remanence production: database dump, blob
# directory (excluding transient .staging), and optionally server.env.
# Kept 7 days locally (pruned only after offsite upload succeeds) and 30 days
# on the archive host. Run by remanence-backup.timer; safe to run by hand.
#
# Mandatory encryption (fail-closed — plaintext dumps are never persisted or
# uploaded). Configure ONE of:
#   REMANENCE_BACKUP_AGE_RECIPIENT   - age public recipient (age1...)
#   REMANENCE_BACKUP_GPG_RECIPIENT   - GPG key id / fingerprint
#   REMANENCE_BACKUP_PASSPHRASE_FILE - path to chmod 600 symmetric passphrase file
set -euo pipefail

local_dir=${REMANENCE_BACKUP_DIR:-$HOME/remanence/backups/daily}
remote=${REMANENCE_BACKUP_REMOTE:-hryshyn_dev@34.147.53.61}
remote_dir=${REMANENCE_BACKUP_REMOTE_DIR:-/srv/remanence-archive/prod-backups}
ssh_key=${REMANENCE_BACKUP_SSH_KEY:-$HOME/.ssh/vuzol_workers}
pg_container=${REMANENCE_PG_CONTAINER:-remanence-prod-postgres-1}
pg_user=${REMANENCE_PG_USER:-remanence}
pg_db=${REMANENCE_PG_DB:-remanence}
blob_base=${REMANENCE_BLOB_BASE:-/var/lib/remanence}
server_env=${REMANENCE_SERVER_ENV:-$HOME/remanence/server.env}
ssh_opts=(-i "$ssh_key" -o BatchMode=yes -o StrictHostKeyChecking=yes)
stamp=$(date -u +%Y%m%dT%H%M%SZ)

umask 077
mkdir -p "$local_dir"

# Fail closed before touching DB or blobs if no encryption backend is configured.
enc_mode=""
enc_ext=""
if [ -n "${REMANENCE_BACKUP_AGE_RECIPIENT:-}" ]; then
  command -v age >/dev/null 2>&1 || { echo "age binary not found" >&2; exit 1; }
  enc_mode="age"
  enc_ext=".age"
elif [ -n "${REMANENCE_BACKUP_GPG_RECIPIENT:-}" ]; then
  command -v gpg >/dev/null 2>&1 || { echo "gpg binary not found" >&2; exit 1; }
  enc_mode="gpg-pubkey"
  enc_ext=".gpg"
elif [ -n "${REMANENCE_BACKUP_PASSPHRASE_FILE:-}" ]; then
  command -v gpg >/dev/null 2>&1 || { echo "gpg binary not found" >&2; exit 1; }
  [ -r "$REMANENCE_BACKUP_PASSPHRASE_FILE" ] || {
    echo "passphrase file unreadable: $REMANENCE_BACKUP_PASSPHRASE_FILE" >&2
    exit 1
  }
  enc_mode="gpg-sym"
  enc_ext=".gpg"
else
  echo "refusing unencrypted backup: set REMANENCE_BACKUP_AGE_RECIPIENT, REMANENCE_BACKUP_GPG_RECIPIENT, or REMANENCE_BACKUP_PASSPHRASE_FILE" >&2
  exit 1
fi

work_dir=$(mktemp -d "${local_dir}/.work-${stamp}.XXXXXX")
cleanup() {
  rm -rf "$work_dir"
}
trap cleanup EXIT

encrypt_file() {
  local src=$1
  local dst=$2
  case "$enc_mode" in
    age)
      age -r "$REMANENCE_BACKUP_AGE_RECIPIENT" -o "${dst}.partial" "$src"
      ;;
    gpg-pubkey)
      gpg --batch --yes --trust-model always --encrypt \
        --recipient "$REMANENCE_BACKUP_GPG_RECIPIENT" \
        --output "${dst}.partial" "$src"
      ;;
    gpg-sym)
      gpg --batch --yes --symmetric --cipher-algo AES256 \
        --passphrase-file "$REMANENCE_BACKUP_PASSPHRASE_FILE" \
        --output "${dst}.partial" "$src"
      ;;
  esac
  mv "${dst}.partial" "$dst"
}

db_plain="$work_dir/db-$stamp.dump"
blobs_plain="$work_dir/blobs-$stamp.tgz"

db_enc="$local_dir/db-$stamp.dump$enc_ext"
blobs_enc="$local_dir/blobs-$stamp.tgz$enc_ext"
upload_files=("$db_enc" "$blobs_enc")

# 1. Dump PostgreSQL in custom format and verify archive readability via pg_restore --list.
docker exec "$pg_container" pg_dump -U "$pg_user" -Fc "$pg_db" > "$db_plain"
docker exec -i "$pg_container" pg_restore --list < "$db_plain" >/dev/null
encrypt_file "$db_plain" "$db_enc"
rm -f "$db_plain"

# 2. Archive finalized blobs, excluding transient .staging uploads.
# GNU tar exits with code 1 when files change during read; fail on >= 2.
set +e
tar -C "$blob_base" --exclude='blobs/.staging' --warning=no-file-changed \
  -czf "$blobs_plain" blobs
tar_rc=$?
set -e
if [ "$tar_rc" -gt 1 ]; then
  echo "blob tar failed with exit code $tar_rc" >&2
  exit "$tar_rc"
fi
tar -tzf "$blobs_plain" >/dev/null
encrypt_file "$blobs_plain" "$blobs_enc"
rm -f "$blobs_plain"

# 3. Optionally back up server.env encrypted (never copied in plaintext to backup dir).
if [ -r "$server_env" ]; then
  env_enc="$local_dir/server-env-$stamp.env$enc_ext"
  encrypt_file "$server_env" "$env_enc"
  upload_files+=("$env_enc")
fi

# 4. Upload offsite BEFORE pruning local retention so a network/archive outage
# never deletes the last local copies.
ssh "${ssh_opts[@]}" "$remote" "mkdir -p '$remote_dir'"
scp -q "${ssh_opts[@]}" "${upload_files[@]}" "$remote:$remote_dir/"

find "$local_dir" -maxdepth 1 -type f \
  \( -name 'db-*.dump*' -o -name 'blobs-*.tgz*' -o -name 'server-env-*.env*' \) \
  -mtime +7 -delete
ssh "${ssh_opts[@]}" "$remote" \
  "find '$remote_dir' -maxdepth 1 -type f \( -name 'db-*.dump*' -o -name 'blobs-*.tgz*' -o -name 'server-env-*.env*' \) -mtime +30 -delete"

echo "backed up ($enc_mode) $stamp: $(du -h "$db_enc" | cut -f1) db, $(du -h "$blobs_enc" | cut -f1) blobs"
