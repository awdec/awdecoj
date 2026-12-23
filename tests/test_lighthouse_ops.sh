#!/usr/bin/env bash
set -euo pipefail
bash -n scripts/lighthouse-ops.sh
export tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PATH="$tmp:$PATH"

cat > "$tmp/ssh" <<'SSH'
#!/usr/bin/env bash
set -eu
echo "$*" >> "$tmp/ssh_calls"
case "$*" in
  *myoj-backup.sh*) echo 'BACKUP_ALL_OK dir=/var/backups/modern-oj/20261223T000000Z files=5';;
  *myoj-monitor.sh*) echo '[2026-12-23T00:00:00Z] node OK';;
  *)
    body=$(cat)
    grep -q 'Managed by myoj\|BACKUP_DRILL_PASS' <<<"$body"
    if grep -q 'BACKUP_TIMER_OK' <<<"$body"; then echo BACKUP_TIMER_OK; fi
    if grep -q 'BACKUP_DRILL_PASS' <<<"$body"; then echo BACKUP_DRILL_PASS; fi
    if grep -q 'MONITOR_APP_OK' <<<"$body"; then echo MONITOR_APP_OK; fi
    if grep -q 'MONITOR_JUDGE_OK' <<<"$body"; then echo MONITOR_JUDGE_OK; fi
    ;;
esac
SSH
chmod +x "$tmp/ssh"

if bash scripts/lighthouse-ops.sh --invalid 2>/dev/null; then exit 1; fi
bash scripts/lighthouse-ops.sh --install-backup | grep BACKUP_TIMER_OK
bash scripts/lighthouse-ops.sh --backup-now | grep BACKUP_ALL_OK
bash scripts/lighthouse-ops.sh --backup-drill | grep BACKUP_DRILL_PASS
bash scripts/lighthouse-ops.sh --install-monitor | grep MONITOR_JUDGE_OK
bash scripts/lighthouse-ops.sh --check-health | grep MONITOR_PAIR_OK
echo PASS_LIGHTHOUSE_OPS_TEST
