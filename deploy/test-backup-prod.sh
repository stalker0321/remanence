#!/usr/bin/env bash
# Self-contained test of the production backup script. Everything lives in a temp dir:
# docker and ssh are fakes, "remote" is a local directory, while rsync, age and gpg are
# real. Usage: deploy/test-backup-prod.sh [script]
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
default="$here/backup-prod.sh"
[ ! -e "$here/backup-prod.next.sh" ] || default="$here/backup-prod.next.sh"
script=$(realpath "${1:-$default}")

root=$(mktemp -d "${TMPDIR:-/tmp}/remanence-backup-test.XXXXXX")
trap 'gpgconf --homedir "$root/gnupg" --kill all 2>/dev/null || true; rm -rf "$root"' EXIT
checks=0
fail() { echo "FAIL [$backend]: $*" >&2; cat "$t/err" >&2; exit 1; }
check() { local what=$1; shift; "$@" || fail "$what"; checks=$((checks + 1)); echo "ok [$backend] $what"; }
lines() { if [ -e "$1" ]; then wc -l < "$1"; else echo 0; fi; }

bin="$root/bin"; mkdir -p "$bin" "$root/gnupg"; chmod 700 "$root/gnupg"
cat > "$bin/docker" <<'MOCK'
#!/usr/bin/env bash
case "$*" in
  *pg_dump*) cat "$T/prod.dump" ;;
  *"pg_restore --list"*) cmp -s - "$T/prod.dump" ;;
  *) exit 64 ;;
esac
MOCK
# Runs the remote command locally, so real rsync talks to a real rsync --server.
cat > "$bin/ssh" <<'MOCK'
#!/usr/bin/env bash
[ ! -e "$T/ssh-down" ] || { echo "mock: host down" >&2; exit 255; }
while [[ "$1" == -* ]]; do shift 2; done
shift
exec bash -c "$*"
MOCK
cat > "$bin/rsync" <<MOCK
#!/usr/bin/env bash
[ "\$1" = --server ] && exec $(command -v rsync) "\$@"
exec $(command -v rsync) --out-format='%i %n' "\$@" >> "\$T/transfers"
MOCK
for tool in age gpg; do
  printf '#!/usr/bin/env bash\necho x >> "$T/encryptions"\nexec %s "$@"\n' "$(command -v $tool)" > "$bin/$tool"
done
chmod +x "$bin"/*

age-keygen -o "$root/key.txt" 2>/dev/null
recipient=$(age-keygen -y "$root/key.txt")
echo "test passphrase" > "$root/pass"

run() { # env -i: real config and real paths cannot leak in
  rm -f "$t/encryptions" "$t/transfers"
  env -i PATH="$bin:$PATH" HOME="$t/home" GNUPGHOME="$root/gnupg" T="$t" \
    REMANENCE_BACKUP_DIR="$t/local" REMANENCE_BACKUP_REMOTE=user@fake.invalid \
    REMANENCE_BACKUP_REMOTE_DIR="$t/remote" REMANENCE_BACKUP_SSH_KEY="$t/no key" \
    REMANENCE_BLOB_BASE="$t/prod" REMANENCE_SERVER_ENV="$t/server.env" \
    "$@" bash "$script" > "$t/out" 2> "$t/err"
}
refuses() { ! run "$@"; }
sent_blobs() { grep -E '^<f' "$t/transfers" | grep -cE '(capsules|pending)/.*\.(age|gpg)$' || true; }
absent() { [ ! -e "$1" ]; }
mirror_sums() { (cd "$1/blobs-mirror" && find . -type f -name "*$ext" -exec sha256sum {} + | LC_ALL=C sort); }

for backend in age gpg-sym; do
  t="$root/$backend"; mkdir -p "$t/home" "$t/remote" "$t/local" "$t/prod/blobs/.staging"
  : > "$t/err"
  if [ $backend = age ]; then ext=.age; conf="REMANENCE_BACKUP_AGE_RECIPIENT=$recipient"
  else ext=.gpg; conf="REMANENCE_BACKUP_PASSPHRASE_FILE=$root/pass"; fi
  blobs="$t/prod/blobs"; lm="$t/local/blobs-mirror"; rm="$t/remote/blobs-mirror"
  head -c 50000 /dev/urandom > "$t/prod.dump"
  echo "SECRET=plaintext-canary" > "$t/server.env"
  for i in 1 2 3 4; do
    mkdir -p "$blobs/capsules/c$i"; head -c $((i * 30000)) /dev/urandom > "$blobs/capsules/c$i/b$i.blob"
  done
  mkdir -p "$blobs/pending/d1"; head -c 777 /dev/urandom > "$blobs/pending/d1/p1"
  echo staging > "$blobs/.staging/.remanence-staging-x"
  echo inflight > "$blobs/capsules/c1/.remanence-tmp"
  for d in local remote; do
    echo old > "$t/$d/blobs-20260101T000000Z.tgz$ext"; touch -d '-40 days' "$t/$d/blobs-20260101T000000Z.tgz$ext"
    echo recent > "$t/$d/blobs-recent.tgz$ext"; touch -d '-3 days' "$t/$d/blobs-recent.tgz$ext"
  done

  check "no encryption config fails closed" refuses
  check "nothing written without encryption" absent "$lm"

  touch "$t/ssh-down"
  check "offsite outage fails the run" refuses "$conf"
  check "outage prunes no legacy tarball" test -e "$t/local/blobs-20260101T000000Z.tgz$ext"
  rm -f "$t/ssh-down"; command rm -rf "$lm" "$t"/local/db-* "$t"/local/server-env-*

  cp -a "$blobs" "$t/original"
  check "run 1 succeeds" run "$conf"
  check "run 1 encrypts 5 blobs + db + env" test "$(lines "$t/encryptions")" = 7
  check "run 1 transfers 5 blobs" test "$(sent_blobs)" = 5
  check "local and remote mirrors match" diff -r "$lm" "$rm"
  check "staging and in-flight files skipped" test -z "$(find "$lm" "$rm" -name '.*')"
  check "no plaintext in any backup" test -z "$(grep -rl plaintext-canary "$t/local" "$t/remote")"
  check "old legacy tarballs pruned after sync" test -z "$(find "$t/local" "$t/remote" -name 'blobs-20260101*')"
  check "recent legacy tarballs kept" test -e "$t/local/blobs-recent.tgz$ext" -a -e "$t/remote/blobs-recent.tgz$ext"
  mirror_sums "$t/remote" > "$t/sums1"

  mkdir -p "$blobs/capsules/c5"; head -c 4242 /dev/urandom > "$blobs/capsules/c5/b5.blob"
  cp -a "$blobs/capsules/c5" "$t/original/capsules/"
  sleep 1 # distinct snapshot stamp
  check "run 2 succeeds" run "$conf"
  check "run 2 encrypts only the new blob + db + env" test "$(lines "$t/encryptions")" = 3
  check "run 2 transfers only the new blob" test "$(sent_blobs)" = 1
  mirror_sums "$t/remote" > "$t/sums2"
  check "existing ciphertexts untouched" test "$(LC_ALL=C comm -12 "$t/sums1" "$t/sums2" | wc -l)" = 5
  check "one copy per blob" test "$(wc -l < "$t/sums2")" = 6

  gone="capsules/c2/b2.blob$ext"; today=$(date -u +%Y%m%d)
  command rm "$blobs/capsules/c2/b2.blob"
  sleep 1
  check "run 3 (blob deleted) succeeds" run "$conf"
  check "deleted blob kept on both sides" test -e "$lm/$gone" -a -e "$rm/$gone"
  marker=$(cd "$rm" && ls "$gone".deleted-*)
  check "tombstone written on both sides" test -e "$lm/$marker" -a "${marker##*-}" -ge "$today"

  # Restore from the REMOTE copy with the exact block documented in the script.
  sed -n '/^# >>> restore-blobs/,/^# <<< restore-blobs/p' "$script" | sed '1d;$d;s/^# \{0,1\}//' > "$t/restore.sh"
  restore() {
    env PATH="$PATH" GNUPGHOME="$root/gnupg" MIRROR="$rm" DEST="$2" SINCE="$1" IDENTITY="$root/key.txt" \
      ${3:+PASSPHRASE_FILE="$3"} bash "$t/restore.sh" 2> "$t/err"
  }
  pass=""; [ $backend = age ] || pass="$root/pass"
  command rm -rf "$t/original/.staging" "$t/original/capsules/c1/.remanence-tmp"
  check "restore including grace-window blobs" restore 20000101 "$t/restored" "$pass"
  check "restored blobs identical, deleted one included" diff -r "$t/original" "$t/restored"
  check "restore as of the future" restore 29990101 "$t/restored-live" "$pass"
  check "tombstoned blob skipped after its date" absent "$t/restored-live/capsules/c2/b2.blob"
  decrypt() {
    if [ $backend = age ]; then age -d -i "$root/key.txt" "$1"
    else GNUPGHOME="$root/gnupg" gpg --batch -q --pinentry-mode loopback --passphrase-file "$root/pass" -d "$1" 2>/dev/null; fi
  }
  for f in "$t"/remote/db-*; do decrypt "$f" | cmp - "$t/prod.dump" || fail "db round trip"; done
  for f in "$t"/remote/server-env-*; do decrypt "$f" | cmp - "$t/server.env" || fail "env round trip"; done
  check "db dump and server.env round-trip" test "$(ls "$t"/remote/db-* | wc -l)" = 3

  backdate() { local old; old=$(date -u -d "$1" +%Y%m%d)
    for m in "$lm" "$rm"; do mv "$m/$gone".deleted-* "$m/$gone.deleted-$old"; done; }
  backdate '-29 days'; sleep 1
  check "run inside grace window" run "$conf"
  check "blob still recoverable at day 29" test -e "$lm/$gone" -a -e "$rm/$gone"
  cp "$t/original/capsules/c2/b2.blob" "$blobs/capsules/c2/b2.blob"; touch -d '-1 day' "$blobs/capsules/c2/b2.blob"
  sleep 1
  check "run after blob reappears" run "$conf"
  check "tombstone cleared, blob not re-encrypted" test -z "$(find "$lm" "$rm" -name '*.deleted-*')" -a "$(lines "$t/encryptions")" = 2
  command rm "$blobs/capsules/c2/b2.blob"; sleep 1
  check "run after second deletion" run "$conf"
  backdate '-31 days'; sleep 1
  check "run past grace window" run "$conf"
  check "expired blob, tombstone and empty dir pruned" absent "$lm/capsules/c2"
  check "expired blob pruned offsite" absent "$rm/capsules/c2"
  check "other blobs survive the prune" test "$(mirror_sums "$t/remote" | wc -l)" = 5

  mv "$blobs" "$t/prod/hidden"; mkdir "$blobs"; sleep 1
  check "empty blob dir is refused" refuses "$conf"
  check "empty blob dir creates no tombstones" test -z "$(find "$lm" -name '*.deleted-*')"
done
echo "ALL PASSED: $checks checks against $script"
