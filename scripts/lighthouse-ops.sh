#!/usr/bin/env bash
# 腾讯云轻量双机日常运维：联合冷备、隔离恢复演练与双机定时健康巡检。
set -euo pipefail

case ${1:-} in
  --install-backup|--backup-now|--backup-drill|--install-monitor|--check-health) mode=$1 ;;
  *) echo '用法: bash scripts/lighthouse-ops.sh --install-backup|--backup-now|--backup-drill|--install-monitor|--check-health' >&2; exit 2 ;;
esac

remote=(ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o ServerAliveInterval=10 -o ServerAliveCountMax=3)

require_marker() {
  local line found=no
  while IFS= read -r line; do
    printf '%s\n' "$line"
    if [[ $line == "$1" || $line == "$1 "* ]]; then found=yes; fi
  done
  [[ $found == yes ]] || { echo "未收到 $1，停止" >&2; return 1; }
}

if [[ $mode == --install-backup ]]; then
  "${remote[@]}" oj-app 'sudo -n bash -seu' <<'INSTALL_BACKUP' | require_marker BACKUP_TIMER_OK
{
umask 077
install -d -m 0700 /var/backups/modern-oj
cat > /usr/local/sbin/myoj-backup.sh <<'SCRIPT'
#!/usr/bin/env bash
# Managed by myoj - Daily PostgreSQL + COS joint SHA-256 backup
set -euo pipefail
umask 077

RELEASE_DIR=/opt/myoj/releases/c0201f07e6f3-c7f56c92941d
BACKUP_ROOT=/var/backups/modern-oj
KEEP_DAYS="${KEEP_DAYS:-7}"
LOCK_FILE="$BACKUP_ROOT/.backup.lock"

install -d -m 0700 "$BACKUP_ROOT"
exec 9>"$LOCK_FILE"
flock -n 9 || { echo '另一个备份任务正在运行，跳过'; exit 0; }

cd "$RELEASE_DIR"
test "$(cat REVISION)" = c0201f07e6f3fab2b415e20e327bfb877a11eade
app=(docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/app.env -f infra/compose.prod.app.yaml -f app.images.yaml -f /etc/myoj/cloud.yaml)

stamp=$(date -u +%Y%m%dT%H%M%SZ)
tmp_dir="$BACKUP_ROOT/.building-$stamp"
final_dir="$BACKUP_ROOT/$stamp"
cleanup() { rm -rf "$tmp_dir"; }
trap cleanup EXIT

install -d -m 0700 "$tmp_dir" "$tmp_dir/db" "$tmp_dir/objects"

# 1. PostgreSQL custom-format dump + readability verify
"${app[@]}" exec -T postgres pg_dump --format=custom --compress=9 --no-owner --no-privileges -U postgres -d modern_oj > "$tmp_dir/db/modern_oj.dump"
"${app[@]}" exec -T postgres pg_restore --list < "$tmp_dir/db/modern_oj.dump" >/dev/null
chmod 0600 "$tmp_dir/db/modern_oj.dump"

# 2. Cross-media COS sync + 13-table stats via staged myoj-api backup-tool (UID 65532)
chown -R 65532:65532 "$tmp_dir"
"${app[@]}" run --rm --no-deps --pull never -T \
  -v "$tmp_dir:/backup:rw" \
  --entrypoint /usr/local/bin/backup-tool \
  migrate -mode=sync-objects -dir=/backup
chown -R 0:0 "$tmp_dir"

# 3. Metadata & cross-media SHA-256 manifest
cat > "$tmp_dir/metadata.json" <<EOF
{
  "createdAtUtc": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "revision": "$(cat REVISION)",
  "objstoreDriver": "s3"
}
EOF
(
  cd "$tmp_dir"
  {
    sha256sum "db/modern_oj.dump" "db_snapshot_stats.json" "objects_manifest.json" "metadata.json"
    find "objects" -type f | LC_ALL=C sort | while IFS= read -r rel; do
      sha256sum "$rel"
    done
  } > "manifest.sha256"
  sha256sum -c "manifest.sha256" >/dev/null
)
find "$tmp_dir" -type d -exec chmod 0700 {} +
find "$tmp_dir" -type f -exec chmod 0600 {} +

mv -T "$tmp_dir" "$final_dir"
trap - EXIT

# Retain newest KEEP_DAYS verified snapshots
mapfile -t snaps < <(find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name '20*' | LC_ALL=C sort)
if (( ${#snaps[@]} > KEEP_DAYS )); then
  for old in "${snaps[@]:0:${#snaps[@]}-KEEP_DAYS}"; do
    rm -rf "$old"
  done
fi

echo "BACKUP_ALL_OK dir=$final_dir files=$(wc -l < "$final_dir/manifest.sha256")"
SCRIPT
chmod 0700 /usr/local/sbin/myoj-backup.sh

cat > /etc/systemd/system/myoj-backup.service <<'UNIT'
[Unit]
Description=Modern OJ Daily PostgreSQL and COS Joint Backup
After=docker.service wg-quick@wg0.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/myoj-backup.sh
Nice=10
IOSchedulingClass=idle
UNIT

cat > /etc/systemd/system/myoj-backup.timer <<'TIMER'
[Unit]
Description=Run Modern OJ Daily Joint Backup

[Timer]
OnCalendar=*-*-* 03:15:00
RandomizedDelaySec=10m
Persistent=true

[Install]
WantedBy=timers.target
TIMER

chmod 0644 /etc/systemd/system/myoj-backup.service /etc/systemd/system/myoj-backup.timer
systemctl daemon-reload
systemctl enable --now myoj-backup.timer
systemctl is-enabled myoj-backup.timer
systemctl is-active myoj-backup.timer
echo BACKUP_TIMER_OK
} </dev/null
INSTALL_BACKUP
fi

if [[ $mode == --backup-now ]]; then
  "${remote[@]}" oj-app 'sudo -n /usr/local/sbin/myoj-backup.sh' | require_marker BACKUP_ALL_OK
fi

if [[ $mode == --backup-drill ]]; then
  "${remote[@]}" oj-app 'sudo -n bash -seu' <<'DRILL' | require_marker BACKUP_DRILL_PASS
{
umask 077
cd /opt/myoj/releases/c0201f07e6f3-c7f56c92941d
test "$(cat REVISION)" = c0201f07e6f3fab2b415e20e327bfb877a11eade
app=(docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/app.env -f infra/compose.prod.app.yaml -f app.images.yaml -f /etc/myoj/cloud.yaml)

latest=$(find /var/backups/modern-oj -mindepth 1 -maxdepth 1 -type d -name '20*' | LC_ALL=C sort | tail -n 1)
[[ -n $latest && -f $latest/manifest.sha256 ]] || { echo '未找到可用联合备份快照，请先执行 --backup-now'; exit 1; }
echo "演练快照: $latest"

work=$(mktemp -d /tmp/myoj-backup-drill.XXXXXX)
drill_db=modern_oj_restore_drill
cleanup() {
  "${app[@]}" exec -T postgres psql -X -U postgres -d postgres -Atqc "DROP DATABASE IF EXISTS ${drill_db} WITH (FORCE);" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

# 1. Verify manifest checksums
(cd "$latest" && sha256sum -c manifest.sha256 >/dev/null)
echo 'PASS manifest_sha256'

# 2. Provision empty isolated drill DB owned by oj_migrator
"${app[@]}" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -Atqc "DROP DATABASE IF EXISTS ${drill_db} WITH (FORCE);"
"${app[@]}" exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -Atqc "CREATE DATABASE ${drill_db} OWNER oj_migrator;"

# 3. Restore dump into empty drill DB (production modern_oj untouched)
"${app[@]}" exec -T postgres pg_restore --no-owner --no-privileges --exit-on-error -U oj_migrator -d "${drill_db}" < "$latest/db/modern_oj.dump"
echo 'PASS pg_restore_isolated_db'

# 4. Restore objects into isolated local file:// objstore & reconcile cross-media SHA-256 + 13-table counts
mkdir -p "$work/backup-copy" "$work/restored-objstore"
cp -a "$latest/." "$work/backup-copy/"
chown -R 65532:65532 "$work"

mig_url=$(awk -F= '$1=="MIGRATOR_DATABASE_URL"{sub(/^[^=]+=/,""); print; exit}' /etc/myoj/app.env)
drill_url=${mig_url/\/modern_oj\?/\/${drill_db}\?}
[[ $drill_url == *"/${drill_db}?"* ]] || { echo '构造演练库连接串失败'; exit 1; }

"${app[@]}" run --rm --no-deps --pull never -T \
  -e OBJSTORE_DRIVER=file \
  -e OBJSTORE_FILE_ROOT=/restored-objstore \
  -e DATABASE_URL="$drill_url" \
  -v "$work/backup-copy:/backup:ro" \
  -v "$work/restored-objstore:/restored-objstore:rw" \
  --entrypoint /usr/local/bin/backup-tool \
  migrate -mode=restore-objects -dir=/backup -database-url="$drill_url"
echo 'PASS restore_objects_isolated'

"${app[@]}" run --rm --no-deps --pull never -T \
  -e OBJSTORE_DRIVER=file \
  -e OBJSTORE_FILE_ROOT=/restored-objstore \
  -e DATABASE_URL="$drill_url" \
  -v "$work/backup-copy:/backup:ro" \
  -v "$work/restored-objstore:/restored-objstore:rw" \
  --entrypoint /usr/local/bin/backup-tool \
  migrate -mode=reconcile -dir=/backup -database-url="$drill_url" -require-dump=true
echo 'PASS cross_media_reconcile'

# 5. Negative tamper test on isolated copy
printf '\ncorrupt' >> "$work/backup-copy/objects_manifest.json"
if (cd "$work/backup-copy" && sha256sum -c manifest.sha256 >/dev/null 2>&1); then
  echo '篡改检测未拒绝异常备份'
  exit 1
fi
echo 'PASS negative_tamper_rejected'
echo BACKUP_DRILL_PASS
} </dev/null
DRILL
fi

if [[ $mode == --install-monitor ]]; then
  "${remote[@]}" oj-app 'sudo -n bash -seu' <<'MON_APP' | require_marker MONITOR_APP_OK
{
umask 077
cat > /usr/local/sbin/myoj-monitor.sh <<'SCRIPT'
#!/usr/bin/env bash
# Managed by myoj - Periodic health & alert check for oj-app
set -euo pipefail

alerts=()
alert() { alerts+=("$1"); }

# 1. Disk usage
disk_pct=$(df -P / | awk 'NR==2{gsub(/%/,"",$5); print $5}')
if (( disk_pct >= 92 )); then
  alert "CRIT disk / usage ${disk_pct}%"
elif (( disk_pct >= 85 )); then
  alert "WARN disk / usage ${disk_pct}%"
fi

# 2. WireGuard tunnel
if ! systemctl is-active --quiet wg-quick@wg0 || ! ping -q -I wg0 -c 1 -W 3 10.77.0.2 >/dev/null 2>&1; then
  alert "CRIT wg0 tunnel to oj-judge unreachable"
fi

# 3. Core containers & API probes
for c in modern-oj-app-postgres-1 modern-oj-app-redis-1 modern-oj-app-api-1 modern-oj-app-web-1; do
  st=$(docker inspect -f '{{.State.Status}}' "$c" 2>/dev/null || echo missing)
  [[ $st == running ]] || alert "CRIT container $c state=$st"
done

if ! docker exec modern-oj-app-api-1 wget -T 5 -qO- http://127.0.0.1:8080/api/v1/readyz 2>/dev/null | grep -q '"database":"up"'; then
  alert "CRIT api readyz failed"
fi

# 4. API Prometheus queue/lease/outbox metrics
metrics=$(docker exec modern-oj-app-api-1 wget -T 5 -qO- http://127.0.0.1:9090/metrics 2>/dev/null || true)
if [[ -z $metrics ]]; then
  alert "CRIT api internal metrics unreachable"
else
  pending=$(awk '/^modern_oj_submissions_status_count\{status="PENDING"\}/{print int($2)}' <<<"$metrics")
  expired=$(awk '/^modern_oj_submissions_expired_leases_count /{print int($2)}' <<<"$metrics")
  outbox=$(awk '/^modern_oj_outbox_unpublished_count /{print int($2)}' <<<"$metrics")
  (( ${pending:-0} <= 50 )) || alert "WARN pending submissions backlog=${pending}"
  (( ${expired:-0} == 0 )) || alert "WARN expired worker leases=${expired}"
  (( ${outbox:-0} <= 10 )) || alert "WARN unpublished outbox=${outbox}"
fi

# 5. TLS certificate expiry (prefer prod cert, fallback to temp cert)
cert=""
if [[ -f /etc/myoj/certs/fullchain.pem ]]; then
  cert=/etc/myoj/certs/fullchain.pem
elif [[ -f /etc/myoj/certs-temp/fullchain.pem ]]; then
  cert=/etc/myoj/certs-temp/fullchain.pem
fi
if [[ -z $cert ]]; then
  alert "WARN no TLS certificate found"
elif ! openssl x509 -in "$cert" -noout -checkend 1209600 >/dev/null 2>&1; then
  alert "WARN TLS cert $cert expires within 14 days"
fi

# 6. Latest backup age (warn if > 36h)
latest=$(find /var/backups/modern-oj -mindepth 1 -maxdepth 1 -type d -name '20*' 2>/dev/null | LC_ALL=C sort | tail -n 1 || true)
if [[ -z $latest || ! -f $latest/manifest.sha256 ]]; then
  alert "WARN no verified backup snapshot found"
else
  age=$(( $(date +%s) - $(stat -c %Y "$latest/manifest.sha256") ))
  (( age <= 129600 )) || alert "WARN latest backup age ${age}s (>36h)"
fi

stamp=$(date -u +%Y-%m-%dT%H:%M:%SZ)
if (( ${#alerts[@]} == 0 )); then
  msg="[$stamp] oj-app OK disk=${disk_pct}% pending=${pending:-0} expired=${expired:-0} outbox=${outbox:-0}"
  echo "$msg"
  logger -t myoj-monitor "$msg"
  exit 0
fi

summary="[$stamp] oj-app ALERT: $(IFS='; '; echo "${alerts[*]}")"
echo "$summary" >&2
logger -p daemon.err -t myoj-monitor "$summary"
if [[ -f /etc/myoj/alert-webhook.env ]]; then
  # Optional user-supplied ALERT_WEBHOOK_URL (JSON {"text": ...})
  # shellcheck disable=SC1091
  source /etc/myoj/alert-webhook.env
  if [[ -n ${ALERT_WEBHOOK_URL:-} ]]; then
    payload=$(python3 -c 'import json,sys; print(json.dumps({"text": sys.argv[1]}))' "$summary")
    curl -fsS -m 8 -H 'Content-Type: application/json' -d "$payload" "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 || true
  fi
fi
exit 1
SCRIPT
chmod 0700 /usr/local/sbin/myoj-monitor.sh

cat > /etc/systemd/system/myoj-monitor.service <<'UNIT'
[Unit]
Description=Modern OJ App Node Health Monitor
After=docker.service wg-quick@wg0.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/myoj-monitor.sh
UNIT

cat > /etc/systemd/system/myoj-monitor.timer <<'TIMER'
[Unit]
Description=Run Modern OJ App Health Monitor Every 5 Minutes

[Timer]
OnBootSec=2m
OnUnitActiveSec=5m
RandomizedDelaySec=15s

[Install]
WantedBy=timers.target
TIMER

chmod 0644 /etc/systemd/system/myoj-monitor.service /etc/systemd/system/myoj-monitor.timer
systemctl daemon-reload
systemctl enable --now myoj-monitor.timer
/usr/local/sbin/myoj-monitor.sh
echo MONITOR_APP_OK
} </dev/null
MON_APP

  "${remote[@]}" oj-judge 'sudo -n bash -seu' <<'MON_JUDGE' | require_marker MONITOR_JUDGE_OK
{
umask 077
cat > /usr/local/sbin/myoj-monitor.sh <<'SCRIPT'
#!/usr/bin/env bash
# Managed by myoj - Periodic health & alert check for oj-judge
set -euo pipefail

alerts=()
alert() { alerts+=("$1"); }

disk_pct=$(df -P / | awk 'NR==2{gsub(/%/,"",$5); print $5}')
if (( disk_pct >= 92 )); then
  alert "CRIT disk / usage ${disk_pct}%"
elif (( disk_pct >= 85 )); then
  alert "WARN disk / usage ${disk_pct}%"
fi

if ! systemctl is-active --quiet wg-quick@wg0 || ! ping -q -I wg0 -c 1 -W 3 10.77.0.1 >/dev/null 2>&1; then
  alert "CRIT wg0 tunnel to oj-app unreachable"
fi

for c in modern-oj-judge-go-judge-1 modern-oj-judge-judge-worker-1; do
  info=$(docker inspect -f '{{.State.Status}}:{{.HostConfig.Privileged}}:{{len .HostConfig.PortBindings}}' "$c" 2>/dev/null || echo missing)
  [[ $info == running:false:0 ]] || alert "CRIT container $c status=$info"
done

profile=$(docker inspect -f '{{.AppArmorProfile}}' modern-oj-judge-go-judge-1 2>/dev/null || echo none)
[[ $profile == myoj-go-judge ]] || alert "CRIT go-judge AppArmorProfile=$profile"

metrics=$(docker exec modern-oj-judge-judge-worker-1 wget -T 5 -qO- http://127.0.0.1:9091/metrics 2>/dev/null || true)
if [[ -z $metrics ]] || ! grep -q '^modern_oj_worker_claimed_total ' <<<"$metrics"; then
  alert "CRIT judge-worker internal metrics unreachable"
else
  se=$(awk '/^modern_oj_worker_verdicts_total\{verdict="SE"\}/{print int($2)}' <<<"$metrics")
  sbx=$(awk '/^modern_oj_worker_sandbox_errors_total /{print int($2)}' <<<"$metrics")
  (( ${se:-0} < 3 )) || alert "WARN judge-worker SE verdicts=${se}"
  (( ${sbx:-0} <= 5 )) || alert "WARN judge-worker sandbox_errors=${sbx}"
fi

stamp=$(date -u +%Y-%m-%dT%H:%M:%SZ)
if (( ${#alerts[@]} == 0 )); then
  msg="[$stamp] oj-judge OK disk=${disk_pct}% profile=${profile} se=${se:-0} sandbox_errors=${sbx:-0}"
  echo "$msg"
  logger -t myoj-monitor "$msg"
  exit 0
fi

summary="[$stamp] oj-judge ALERT: $(IFS='; '; echo "${alerts[*]}")"
echo "$summary" >&2
logger -p daemon.err -t myoj-monitor "$summary"
if [[ -f /etc/myoj/alert-webhook.env ]]; then
  # shellcheck disable=SC1091
  source /etc/myoj/alert-webhook.env
  if [[ -n ${ALERT_WEBHOOK_URL:-} ]]; then
    payload=$(python3 -c 'import json,sys; print(json.dumps({"text": sys.argv[1]}))' "$summary")
    curl -fsS -m 8 -H 'Content-Type: application/json' -d "$payload" "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 || true
  fi
fi
exit 1
SCRIPT
chmod 0700 /usr/local/sbin/myoj-monitor.sh

cat > /etc/systemd/system/myoj-monitor.service <<'UNIT'
[Unit]
Description=Modern OJ Judge Node Health Monitor
After=docker.service wg-quick@wg0.service apparmor.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/myoj-monitor.sh
UNIT

cat > /etc/systemd/system/myoj-monitor.timer <<'TIMER'
[Unit]
Description=Run Modern OJ Judge Health Monitor Every 5 Minutes

[Timer]
OnBootSec=2m
OnUnitActiveSec=5m
RandomizedDelaySec=15s

[Install]
WantedBy=timers.target
TIMER

chmod 0644 /etc/systemd/system/myoj-monitor.service /etc/systemd/system/myoj-monitor.timer
systemctl daemon-reload
systemctl enable --now myoj-monitor.timer
/usr/local/sbin/myoj-monitor.sh
echo MONITOR_JUDGE_OK
} </dev/null
MON_JUDGE
fi

if [[ $mode == --check-health ]]; then
  "${remote[@]}" oj-app 'sudo -n /usr/local/sbin/myoj-monitor.sh'
  "${remote[@]}" oj-judge 'sudo -n /usr/local/sbin/myoj-monitor.sh'
  echo MONITOR_PAIR_OK
fi
