#!/usr/bin/env bash
# 仅用于已有的备案期双机环境。再次执行复用已校验的包。
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
rev=c6b3635c28225e864f33c4967ebc79d698ab198f
old=c0201f07e6f3fab2b415e20e327bfb877a11eade
[[ $(git rev-parse 'v1.1.0^{commit}') == "$rev" ]]
git diff --exit-code --quiet "$old" "$rev" -- infra/compose.prod.{app,judge}.yaml infra/judge
render() {
  sed -e "s/c0201f07e6f3-c7f56c92941d/$app/g" -e "s/c0201f07e6f3-5ee80ab54bb1/$judge/g" \
      -e "s/$old/$rev/g" -e "s/c0201f07e6f3/${rev:0:12}/g" -e 's/1\.0\.6/1.1.0/g' "$1"
}
[[ $# == 1 ]] || exit 2
case $1 in
  --validate)
    app=c6b3635c2822-aaaaaaaaaaaa judge=c6b3635c2822-bbbbbbbbbbbb
    for f in scripts/lighthouse-{start,ops}.sh; do
      src=$(render "$f")
      bash -n <<<"$src"
      [[ $src != *c0201f07e6f3* && $src == *"$app"* && $src == *"$rev"* ]]
    done
    echo VALIDATE_OK
    exit ;;
  --apply) ;;
  *) echo '用法：bash scripts/lighthouse-release.sh --validate|--apply' >&2; exit 2 ;;
esac
remote=(ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o ServerAliveInterval=10 -o ServerAliveCountMax=6)
for role in app judge; do
  "${remote[@]}" "oj-$role" "sudo -n bash -seu -- $role" <<'PRE'
{
if [[ $1 == app ]]; then
  grep -q '^# Managed by myoj - TEMPORARY PRE-ICP CONFIG' /etc/myoj/web-temp.yaml
  grep -q '^# Managed by myoj - TEMPORARY PRE-ICP CONFIG' /etc/myoj/nginx-temp.conf
  test -x /usr/local/sbin/myoj-backup.sh
  services='api web'
else
  test -f /etc/myoj/judge-sandbox.yaml
  test -f /etc/myoj/judge-cgroup.yaml
  services=judge-worker
fi
for s in $services; do
  image=$(docker inspect -f '{{.Config.Image}}' "modern-oj-$1-$s-1")
  [[ $image == "myoj-${s#judge-}:c0201f07e6f3" || $image == "myoj-${s#judge-}:c6b3635c2822" ]]
done
echo "$1 PREFLIGHT_OK"
} </dev/null
PRE
done
cache=${XDG_CACHE_HOME:-$HOME/.cache}/myoj/lighthouse
mkdir -p "$cache"
exec 9>"$cache/v110.lock"
flock -n 9 || exit 1
state=$cache/v110.bundle
if [[ ! -s $state ]]; then
  bash scripts/lighthouse-pack.sh v1.1.0 | tee >(cat >&2) | sed -n 's/^PACK_OK //p' > "$state.tmp"
  mv "$state.tmp" "$state"
fi
bundle=$(cat "$state")
[[ $(cat "$bundle/REVISION") == "$rev" ]]
python3 scripts/lighthouse-stage.py "$bundle" --upload
release_dir() {
  local hash
  hash=$(awk -v name="$1.tar.gz" '$2==name {print $1}' "$bundle/SHA256SUMS")
  [[ $hash =~ ^[a-f0-9]{64}$ ]]
  echo "${rev:0:12}-${hash:0:12}"
}
app=$(release_dir app)
judge=$(release_dir judge)
render scripts/lighthouse-start.sh > "$bundle/start.sh"
render scripts/lighthouse-ops.sh > "$bundle/ops.sh"
bash -n "$bundle/start.sh"
bash scripts/lighthouse-ops.sh --backup-now
trap 'echo "若入口已暂停，请保留发布包并尽快排查后重试 --apply。禁止降级数据库。" >&2' ERR
"${remote[@]}" oj-app "sudo -n bash -seu -- $app $rev" <<'APP'
{
set -o pipefail
cd "/opt/myoj/releases/$1"
[[ $(cat REVISION) == "$2" ]]
c=(docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/app.env -f infra/compose.prod.app.yaml -f app.images.yaml -f /etc/myoj/cloud.yaml -f /etc/myoj/web-temp.yaml)
sql() { "${c[@]}" exec -T postgres psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d modern_oj -c "$1"; }
version() { sql 'select max(version_id) from goose_db_version where is_applied'; }
[[ $(version) =~ ^(13|14|15)$ ]]
[[ $(sql "select count(*) from pg_tables where schemaname='public' and tablename in ('users','submissions') and tableowner in ('postgres','oj_migrator')") == 2 ]]
was_running=$(docker inspect -f '{{.State.Running}}' modern-oj-app-web-1)
restore_web() {
  if [[ $was_running == true ]]; then docker start modern-oj-app-web-1; fi
}
trap restore_web EXIT
"${c[@]}" stop web
trap 'echo "切换中断，请检查服务并重新执行 --apply，不要降级数据库" >&2' ERR
for i in {1..60}; do
  pending=$(sql "select exists(select from submissions where status not in ('FINISHED','CANCELLED') union all select from sample_runs where status!='FINISHED' union all select from solution_verifications where status!='FINISHED' union all select from rejudge_batches where status in ('RUNNING','PENDING'))")
  [[ $pending == f ]] && break
  sleep 2
done
if [[ $pending != f ]]; then
  echo '仍有判题任务，已停止升级'
  exit 1
fi
umask 077
dump=$(mktemp /var/backups/modern-oj/pre-v110.XXXXXXXX.dump)
"${c[@]}" exec -T postgres pg_dump -Fc -U postgres modern_oj > "$dump"
"${c[@]}" exec -T postgres pg_restore -l < "$dump" >/dev/null
trap - EXIT
sql 'BEGIN; SET LOCAL lock_timeout = '\''10s'\''; ALTER TABLE public.users OWNER TO oj_migrator; ALTER TABLE public.submissions OWNER TO oj_migrator; COMMIT;'
"${c[@]}" run -T --rm --no-deps --pull never --entrypoint /usr/local/bin/migrate migrate
[[ $(version) == 15 ]]
echo MIGRATION_OK
"${c[@]}" up -d --no-deps --no-build --pull never api
for i in {1..30}; do
  if "${c[@]}" exec -T api wget -qO- http://127.0.0.1:8080/api/v1/readyz >/dev/null; then break; fi
  sleep 1
done
"${c[@]}" exec -T api wget -T 5 -qO- http://127.0.0.1:8080/api/v1/readyz | python3 -c 'import json,sys; sys.exit(json.load(sys.stdin).get("database")!="up")'
[[ $(docker inspect -f '{{.Config.Image}}' modern-oj-app-api-1) == myoj-api:c6b3635c2822 ]]
} </dev/null
APP
"${remote[@]}" oj-judge "sudo -n bash -seu -- $judge $rev" <<'JUDGE'
{
cd "/opt/myoj/releases/$1"
[[ $(cat REVISION) == "$2" ]]
docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/judge.env \
  -f infra/compose.prod.judge.yaml -f judge.images.yaml -f /etc/myoj/judge-cgroup.yaml \
  -f /etc/myoj/judge-sandbox.yaml up -d --no-deps --no-build --pull never judge-worker
[[ $(docker inspect -f '{{.Config.Image}}' modern-oj-judge-judge-worker-1) == myoj-worker:c6b3635c2822 ]]
} </dev/null
JUDGE
bash "$bundle/start.sh" --web-temp
"${remote[@]}" oj-app 'sudo -n bash -seu' <<'VERIFY'
{
[[ $(docker inspect -f '{{.Config.Image}}' modern-oj-app-web-1) == myoj-web:c6b3635c2822 ]]
for asset in favicon.svg avatars/{1..20}.webp; do
  mime=$(curl -kfsS --max-time 8 -o /dev/null -w '%{content_type}' "https://127.0.0.1:8443/$asset")
  case "$asset:$mime" in favicon.svg:image/svg+xml*|avatars/*.webp:image/webp*) ;; *) exit 1 ;; esac
done
echo ASSETS_OK
} </dev/null
VERIFY
bash "$bundle/ops.sh" --install-backup
bash "$bundle/ops.sh" --check-health
echo RELEASE_OK v1.1.0
