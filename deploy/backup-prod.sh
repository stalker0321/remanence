#!/usr/bin/env bash
# Nightly encrypted backup of Remanence production. Run by remanence-backup.timer;
# safe to run by hand (a lock prevents overlapping runs).
#
# What is stored, locally in $local_dir and offsite in $remote:$remote_dir:
#   db-<stamp>.dump.<ext>        daily snapshot, kept 7 days locally / 30 days offsite
#   server-env-<stamp>.env.<ext> daily snapshot, same retention
#   blobs-mirror/<key>.<ext>     ONE encrypted copy of each blob, added once
#   blobs-mirror/<key>.<ext>.deleted-YYYYMMDD
#                                empty tombstone: the blob vanished from production
#                                on that date; both files are pruned after 30 days
#
# Why blobs are mirrored rather than archived nightly: LocalFileBlobStore publishes
# each key once and never overwrites it, so a nightly full tarball only repeats data.
# Blobs are already E2EE ciphertext, but they are encrypted again here because
# docs/security.md requires operationally encrypted object-store backups. File names
# (capsule/blob UUIDs) and sizes ARE visible to the archive host.
#
# Mandatory encryption (fail-closed; plaintext is never uploaded). Configure ONE of:
#   REMANENCE_BACKUP_AGE_RECIPIENT   - age public recipient (age1...)
#   REMANENCE_BACKUP_GPG_RECIPIENT   - GPG key id / fingerprint
#   REMANENCE_BACKUP_PASSPHRASE_FILE - path to chmod 600 symmetric passphrase file
# Existing mirror files are not re-encrypted when the key changes: keep the old key,
# or move blobs-mirror/ aside on BOTH hosts so the next run builds a fresh one.
#
# EMERGENCY RESTORE (needs the age identity file, which must not live only on this host)
#   1. Stop the API and remanence-maintenance.timer. If this host was lost, fetch the
#      archive:  rsync -a <remote>:<remote_dir>/ /restore/
#   2. Settings:  age -d -i KEY -o server.env server-env-<stamp>.env.age
#   3. Database:  age -d -i KEY -o db.dump db-<stamp>.dump.age
#                 docker exec -i <pg_container> pg_restore -U remanence -d remanence \
#                   --clean --if-exists < db.dump
#   4. Blobs: set MIRROR (blobs-mirror dir), DEST (e.g. /var/lib/remanence/blobs),
#      IDENTITY (age key file) and SINCE (YYYYMMDD of the chosen dump), then run the
#      block below in bash as the service user. Blobs deleted before SINCE are skipped.
#      deploy/test-backup-prod.sh executes this exact block.
# >>> restore-blobs
# set -euo pipefail; umask 077
# find "$MIRROR" -type f \( -name '*.age' -o -name '*.gpg' \) -printf '%P\0' |
# while IFS= read -r -d '' f; do
#   for m in "$MIRROR/$f".deleted-*; do
#     if [ -e "$m" ] && [[ "${m##*.deleted-}" < "$SINCE" ]]; then continue 2; fi
#   done
#   out="$DEST/${f%.*}"
#   if [ -e "$out" ]; then continue; fi
#   mkdir -p "$(dirname "$out")"
#   case "$f" in
#     *.age) age -d -i "$IDENTITY" -o "$out.part" "$MIRROR/$f" ;;
#     *.gpg) gpg --batch --yes ${PASSPHRASE_FILE:+--pinentry-mode loopback --passphrase-file "$PASSPHRASE_FILE"} \
#              --output "$out.part" --decrypt "$MIRROR/$f" ;;
#   esac
#   mv "$out.part" "$out"
# done
# <<< restore-blobs
#      (For gpg, set PASSPHRASE_FILE instead of IDENTITY, or neither for a keyring key.)
#   5. Restart the API and check /readyz.
#   If only the local mirror was lost, copy blobs-mirror/ back from the archive before
#   the next run; otherwise offsite tombstones are forgotten and never pruned.
#   Legacy blobs-<stamp>.tgz[.age|.gpg] archives: decrypt, then tar -xzf into
#   /var/lib/remanence.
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
grace_days=30
ssh_opts=(-i "$ssh_key" -o BatchMode=yes -o StrictHostKeyChecking=yes)
rsync_rsh="ssh -i '$ssh_key' -o BatchMode=yes -o StrictHostKeyChecking=yes"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
today=${stamp%%T*}
blob_src="$blob_base/blobs"
mirror="$local_dir/blobs-mirror"
remote_mirror="$remote_dir/blobs-mirror"

die() {
  echo "$*" >&2
  exit 1
}

umask 077
mkdir -p "$local_dir"

# Fail closed before touching DB or blobs if no encryption backend is configured.
if [ -n "${REMANENCE_BACKUP_AGE_RECIPIENT:-}" ]; then
  command -v age >/dev/null 2>&1 || die "age binary not found"
  enc_mode="age"
  enc_ext=".age"
elif [ -n "${REMANENCE_BACKUP_GPG_RECIPIENT:-}" ]; then
  command -v gpg >/dev/null 2>&1 || die "gpg binary not found"
  enc_mode="gpg-pubkey"
  enc_ext=".gpg"
elif [ -n "${REMANENCE_BACKUP_PASSPHRASE_FILE:-}" ]; then
  command -v gpg >/dev/null 2>&1 || die "gpg binary not found"
  [ -r "$REMANENCE_BACKUP_PASSPHRASE_FILE" ] ||
    die "passphrase file unreadable: $REMANENCE_BACKUP_PASSPHRASE_FILE"
  enc_mode="gpg-sym"
  enc_ext=".gpg"
else
  die "refusing unencrypted backup: set REMANENCE_BACKUP_AGE_RECIPIENT, REMANENCE_BACKUP_GPG_RECIPIENT, or REMANENCE_BACKUP_PASSPHRASE_FILE"
fi
command -v rsync >/dev/null 2>&1 || die "rsync binary not found"

exec 9>"$local_dir/.backup.lock"
flock -n 9 || die "another backup run is in progress"

work_dir=$(mktemp -d "${local_dir}/.work-${stamp}.XXXXXX")
cleanup() {
  rm -rf "$work_dir"
}
trap cleanup EXIT

# Publishes $2 only once complete and flushed. Explicit returns: set -e is inactive
# inside a function called from a condition.
encrypt_file() {
  local src=$1
  local dst=$2
  local tmp="$work_dir/encrypting"
  case "$enc_mode" in
    age)
      age -r "$REMANENCE_BACKUP_AGE_RECIPIENT" -o "$tmp" "$src" || return 1
      ;;
    gpg-pubkey)
      gpg --batch --yes --trust-model always --encrypt \
        --recipient "$REMANENCE_BACKUP_GPG_RECIPIENT" \
        --output "$tmp" "$src" || return 1
      ;;
    gpg-sym)
      gpg --batch --yes --pinentry-mode loopback --symmetric --cipher-algo AES256 \
        --passphrase-file "$REMANENCE_BACKUP_PASSPHRASE_FILE" \
        --output "$tmp" "$src" || return 1
      ;;
  esac
  sync "$tmp" || return 1
  mv "$tmp" "$dst" || return 1
}

# 1. Dump PostgreSQL in custom format and verify archive readability via pg_restore --list.
# The dump precedes the blob pass, so every blob it references gets mirrored below.
db_plain="$work_dir/db-$stamp.dump"
db_enc="$local_dir/db-$stamp.dump$enc_ext"
snapshot_files=("$db_enc")
docker exec "$pg_container" pg_dump -U "$pg_user" -Fc "$pg_db" > "$db_plain"
docker exec -i "$pg_container" pg_restore --list < "$db_plain" >/dev/null
encrypt_file "$db_plain" "$db_enc"
rm -f "$db_plain"

# 2. Optionally back up server.env encrypted (never copied in plaintext to backup dir).
if [ -r "$server_env" ]; then
  env_enc="$local_dir/server-env-$stamp.env$enc_ext"
  encrypt_file "$server_env" "$env_enc"
  snapshot_files+=("$env_enc")
fi

# 3. Encrypt blobs that are not in the mirror yet. Dot-names are skipped at any depth:
# .staging and in-flight .remanence-* temp files (valid keys never start with a dot).
# The listing goes through a file so that a failing find aborts the run instead of
# making unreadable blobs look deleted.
[ -d "$blob_src" ] || die "blob directory missing: $blob_src"
mkdir -p "$mirror"
find "$blob_src" -ignore_readdir_race -mindepth 1 -name '.*' -prune -o \
  -type f -printf '%P\0' > "$work_dir/source.lst"
find "$mirror" -type f \( -name '*.age' -o -name '*.gpg' \) -printf '%P\0' > "$work_dir/mirror.lst"
if [ ! -s "$work_dir/source.lst" ] && [ -s "$work_dir/mirror.lst" ] &&
  [ "${REMANENCE_BACKUP_ALLOW_EMPTY_BLOBS:-}" != 1 ]; then
  die "no blobs in $blob_src but the mirror has some; unmounted? If intended, set REMANENCE_BACKUP_ALLOW_EMPTY_BLOBS=1"
fi

added=0
while IFS= read -r -d '' rel; do
  enc="$mirror/$rel$enc_ext"
  if [ -e "$enc" ]; then
    # Keys are write-once; keep the backed-up version rather than trust a rewrite.
    if [ "$blob_src/$rel" -nt "$enc" ]; then
      echo "warning: $rel is newer than its backup; keeping the existing backup" >&2
    fi
    continue
  fi
  mkdir -p "$(dirname "$enc")"
  if ! encrypt_file "$blob_src/$rel" "$enc"; then
    [ ! -e "$blob_src/$rel" ] || die "failed to encrypt blob $rel"
    continue # deleted by maintenance while this run was in progress
  fi
  added=$((added + 1))
done < "$work_dir/source.lst"

# 4. Tombstone blobs that vanished, forget tombstones of blobs that came back, and list
# those past the grace window. Nothing is removed until the offsite sync has succeeded.
cutoff=$(date -u -d "$today -$grace_days days" +%Y%m%d)
tombstoned=0
expired=0
: > "$work_dir/remove.lst"
while IFS= read -r -d '' enc_rel; do
  marker=""
  for m in "$mirror/$enc_rel".deleted-*; do
    [ ! -e "$m" ] || marker=${m##*.deleted-}
  done
  if [ -e "$blob_src/${enc_rel%.*}" ]; then
    [ -z "$marker" ] || printf '%s\0' "$enc_rel.deleted-$marker" >> "$work_dir/remove.lst"
  elif [ -z "$marker" ]; then
    : > "$mirror/$enc_rel.deleted-$today"
    tombstoned=$((tombstoned + 1))
  elif [[ "$marker" < "$cutoff" ]]; then
    printf '%s\0' "$enc_rel" "$enc_rel.deleted-$marker" >> "$work_dir/remove.lst"
    expired=$((expired + 1))
  fi
done < "$work_dir/mirror.lst"

# 5. Upload offsite BEFORE pruning anything. The mirror sync deliberately has no
# --delete, so losing the local mirror cannot wipe the archive, and --ignore-existing,
# so an archived blob is never overwritten (rsync renames only complete files into place).
ssh "${ssh_opts[@]}" "$remote" \
  "command -v rsync >/dev/null || { echo 'rsync missing on archive host' >&2; exit 1; }; umask 077; mkdir -p '$remote_mirror'"
rsync -t -e "$rsync_rsh" "${snapshot_files[@]}" "$remote:$remote_dir/"
rsync -rtm --ignore-existing -e "$rsync_rsh" "$mirror/" "$remote:$remote_mirror/"

# 6. Prune. Offsite first: if that fails, the local list survives and is retried.
if [ -s "$work_dir/remove.lst" ]; then
  prune_cmd="xargs -0 -r rm -f -- && find . -mindepth 1 -type d -empty -delete"
  ssh "${ssh_opts[@]}" "$remote" "cd '$remote_mirror' && $prune_cmd" < "$work_dir/remove.lst"
  (cd "$mirror" && eval "$prune_cmd") < "$work_dir/remove.lst"
fi
# Daily snapshots, plus legacy full blob tarballs, which age out on their old schedule.
find "$local_dir" -maxdepth 1 -type f \
  \( -name 'db-*.dump*' -o -name 'blobs-*.tgz*' -o -name 'server-env-*.env*' \) \
  -mtime +7 -delete
ssh "${ssh_opts[@]}" "$remote" \
  "find '$remote_dir' -maxdepth 1 -type f \( -name 'db-*.dump*' -o -name 'blobs-*.tgz*' -o -name 'server-env-*.env*' \) -mtime +30 -delete"

echo "backed up ($enc_mode) $stamp: $(du -h "$db_enc" | cut -f1) db; blobs: $added new, $tombstoned newly deleted, $expired expired, mirror $(du -sh "$mirror" | cut -f1)"
