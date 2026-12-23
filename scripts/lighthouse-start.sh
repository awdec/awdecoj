#!/usr/bin/env bash
# First private startup of the already staged v1.0.6 pair.
set -euo pipefail
case ${1:-} in
  --check|--start|--admin|--web|--web-temp|--web-temp-down|--diagnose|--probe-prefork|--probe-mount|--repair-cgroup|--repair-sandbox) mode=$1 ;;
  *) echo '用法: bash scripts/lighthouse-start.sh --check|--start|--admin|--web|--web-temp|--web-temp-down|--diagnose|--probe-prefork|--probe-mount|--repair-cgroup|--repair-sandbox' >&2; exit 2 ;;
esac
remote=(ssh -T -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o ServerAliveInterval=10 -o ServerAliveCountMax=3)
if [[ $mode == --probe-prefork || $mode == --probe-mount ]]; then
  exec "${remote[@]}" oj-judge "sudo -n python3 - $mode" < "$(dirname "$0")/lighthouse-diagnose.py"
fi
if [[ $mode == --diagnose ]]; then
  exec "${remote[@]}" oj-judge 'sudo -n python3 -' < "$(dirname "$0")/lighthouse-diagnose.py"
fi
require_marker() {
  local line found=no
  while IFS= read -r line; do
    printf '%s\n' "$line"
    if [[ $line == "$1" ]]; then found=yes; fi
  done
  [[ $found == yes ]] || { echo "未收到 $1，停止" >&2; return 1; }
}
"${remote[@]}" oj-app 'sudo -n bash -seu' <<'APP' | require_marker API_CHECK_OK
{
cd /opt/myoj/releases/c0201f07e6f3-c7f56c92941d
test "$(cat REVISION)" = c0201f07e6f3fab2b415e20e327bfb877a11eade
app=(docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/app.env -f infra/compose.prod.app.yaml -f app.images.yaml -f /etc/myoj/cloud.yaml)
echo '=== oj-app / API ==='
for endpoint in healthz readyz; do
  body=$("${app[@]}" exec -T api wget -T 5 -qO- "http://127.0.0.1:8080/api/v1/$endpoint") || { echo "$endpoint 请求失败"; exit 1; }
  python3 -c 'import json,sys
r=json.load(sys.stdin)
health=sys.argv[1]=="healthz"
if r.get("status")!="ok" or (r.get("version")!="1.0.6" if health else r.get("database")!="up"):
    sys.exit("API 探针未通过")
print(sys.argv[1],"OK")' "$endpoint" <<<"$body"
done
echo API_CHECK_OK
} </dev/null
APP

"${remote[@]}" oj-judge "sudo -n bash -seu -- $mode" <<'JUDGE' | require_marker JUDGE_CHECK_OK
{
set -o pipefail
cd /opt/myoj/releases/c0201f07e6f3-5ee80ab54bb1
test "$(cat REVISION)" = c0201f07e6f3fab2b415e20e327bfb877a11eade
judge=(docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/judge.env -f infra/compose.prod.judge.yaml -f judge.images.yaml)
echo '=== oj-judge ==='
override=/etc/myoj/judge-cgroup.yaml
patch='{"services":{"go-judge":{"security_opt":["writable-cgroups=true"]}}}'
sandbox_override=/etc/myoj/judge-sandbox.yaml
sandbox_patch='{"services":{"go-judge":{"cap_add":["SETFCAP"],"security_opt":["apparmor=myoj-go-judge","systempaths=unconfined"]}}}'
apparmor_file=/etc/apparmor.d/myoj-go-judge
if [[ -e $override ]]; then
  [[ $(cat "$override") == "$patch" ]] || { echo '已有不同的 cgroup 配置，停止'; exit 1; }
  judge+=(-f "$override")
elif [[ $1 == --repair-cgroup ]]; then
  candidate=$(mktemp)
  trap 'rm -f "$candidate"' EXIT
  printf '%s\n' "$patch" > "$candidate"
  judge+=(-f "$candidate")
elif [[ $1 == --repair-sandbox ]]; then
  echo '缺少 judge-cgroup.yaml，请先完成 --repair-cgroup'
  exit 1
fi
if [[ -e $sandbox_override ]]; then
  [[ $(cat "$sandbox_override") == "$sandbox_patch" ]] || { echo '已有不同的沙箱配置，停止'; exit 1; }
  judge+=(-f "$sandbox_override")
elif [[ $1 == --repair-sandbox ]]; then
  sandbox_candidate=$(mktemp)
  printf '%s\n' "$sandbox_patch" > "$sandbox_candidate"
  judge+=(-f "$sandbox_candidate")
fi
"${judge[@]}" config --format json | python3 -c '
import json,sys
c=json.load(sys.stdin)
s=c["services"]
g=s["go-judge"]
allowed_caps={"SYS_ADMIN","SETUID","SETGID","SYS_CHROOT","KILL","SETFCAP"}
caps={x.removeprefix("CAP_") for x in g.get("cap_add",[])}
if (g.get("cgroup")!="private" or
    any(m["target"].startswith("/sys") for m in g.get("volumes",[])) or
    not caps.issubset(allowed_caps) or
    (sys.argv[1]=="--repair-cgroup" and "writable-cgroups=true" not in g.get("security_opt",[])) or
    (sys.argv[1]=="--repair-sandbox" and (
        "writable-cgroups=true" not in g.get("security_opt",[]) or
        "apparmor=myoj-go-judge" not in g.get("security_opt",[]) or
        "systempaths=unconfined" not in g.get("security_opt",[]) or
        "SETFCAP" not in caps)) or
    g.get("privileged") or "-no-fallback" not in g["command"] or
    set(g["networks"])!={"judge_sandbox"} or not c["networks"]["judge_sandbox"].get("internal") or
    any(x.get("ports") for x in s.values()) or
    g["image"]!="criyle/go-judge:v1.14.1" or
    s["judge-worker"]["image"]!="myoj-worker:c0201f07e6f3" or
    s["judge-rootfs-init"]["image"]!="myoj-rootfs:c0201f07e6f3"):
    sys.exit("判题配置不匹配，停止")' "$1"
status_report() {
  "${judge[@]}" ps -a --format 'table {{.Service}}\t{{.State}}\t{{.Status}}'
}
cleanup() {
  if [[ -n ${candidate:-} ]]; then rm -f "$candidate"; fi
  if [[ -n ${sandbox_candidate:-} ]]; then rm -f "$sandbox_candidate"; fi
  if [[ -n ${profile_tmp:-} ]]; then rm -f "$profile_tmp"; fi
  status_report
}
trap cleanup EXIT
if [[ $1 == --start ]]; then
  "${judge[@]}" up -d --no-build --pull never --no-recreate judge-worker
fi
init=$("${judge[@]}" ps -aq judge-rootfs-init)
[[ -n $init && $(docker inspect -f '{{.State.Status}}:{{.State.ExitCode}}' "$init") == exited:0 ]] || { echo 'rootfs 初始化未成功'; exit 1; }
echo ROOTFS_OK
if [[ $1 == --repair-cgroup ]]; then
  current=$("${judge[@]}" ps -aq go-judge)
  [[ -n $current && $(docker inspect -f '{{.State.Status}}' "$current") =~ ^(restarting|exited)$ ]] ||
    { echo '仅修复重启循环或已退出的 go-judge，请先执行 --diagnose'; exit 1; }
  # 用已装载的 BusyBox 镜像探测私有子树，不启动编译器或接触判题数据。
  [[ $(docker info --format '{{.CgroupVersion}}') == 2 ]] || { echo '需要 cgroup v2'; exit 1; }
  docker run --rm --pull never --network none --cgroupns private --cap-drop ALL \
    --security-opt writable-cgroups=true --entrypoint /bin/sh myoj-rootfs:c0201f07e6f3 -ec '
      test "$(cat /proc/self/cgroup)" = "0::/"
      cd /sys/fs/cgroup
      for c in cpu memory pids; do grep -qw "$c" cgroup.controllers; done
      mkdir myoj-probe && rmdir myoj-probe || exit 1
    ' || { echo '私有 cgroup 写入探测失败，未重建服务'; exit 1; }
  echo CGROUP_PROBE_OK
  if [[ -n ${candidate:-} ]]; then
    (set -C; umask 077; cat "$candidate" > "$override")
    judge[-1]=$override
  fi
  "${judge[@]}" up -d --no-build --pull never --no-deps --force-recreate go-judge
  "${judge[@]}" up -d --no-build --pull never --no-deps --no-recreate judge-worker
fi
if [[ $1 == --repair-sandbox ]]; then
  current=$("${judge[@]}" ps -aq go-judge)
  [[ -n $current && $(docker inspect -f '{{.State.Status}}' "$current") =~ ^(restarting|exited)$ ]] ||
    { echo '仅修复重启循环或已退出的 go-judge，请先执行 --diagnose'; exit 1; }
  [[ ! -L $apparmor_file ]] || { echo 'AppArmor 策略路径异常'; exit 1; }
  if [[ -e $apparmor_file ]]; then
    [[ -f $apparmor_file && $(head -n1 "$apparmor_file") == '# Managed by myoj' ]] ||
      { echo '已有非托管 AppArmor 策略，停止'; exit 1; }
  fi
  profile_tmp=$(mktemp)
  {
    echo '# Managed by myoj'
    if [[ -f /etc/apparmor.d/abi/4.0 ]]; then
      echo 'abi <abi/4.0>,'
    fi
    echo '#include <tunables/global>'
    echo 'profile myoj-go-judge flags=(unconfined) {'
    if [[ -f /etc/apparmor.d/abi/4.0 ]]; then
      echo '  userns,'
    fi
    echo '}'
  } > "$profile_tmp"
  apparmor_parser -r -K "$profile_tmp"
  probe_cid=$(docker create --pull=never --network none --cgroupns=private \
    --volumes-from "$current:ro" --cap-drop ALL \
    --cap-add SYS_ADMIN --cap-add SETUID --cap-add SETGID --cap-add SYS_CHROOT --cap-add KILL --cap-add SETFCAP \
    --security-opt seccomp=unconfined --security-opt writable-cgroups=true \
    --security-opt systempaths=unconfined --security-opt apparmor=myoj-go-judge \
    criyle/go-judge:v1.14.1 -no-fallback -pre-fork=1 -http-addr=127.0.0.1:5050 -mount-conf=/etc/go-judge/mount.prod.yaml)
  probe_ok=no
  if docker start "$probe_cid" >/dev/null; then
    probe_ok=yes
    for _ in 1 2 3 4 5 6; do
      if [[ $(docker inspect -f '{{.State.Status}}' "$probe_cid") != running ]]; then
        probe_ok=no
        break
      fi
      sleep 0.5
    done
  fi
  docker rm -f -v "$probe_cid" >/dev/null 2>&1 || true
  if [[ $probe_ok != yes ]]; then
    if [[ ! -e $apparmor_file ]]; then apparmor_parser -R -K "$profile_tmp" >/dev/null 2>&1 || true; fi
    echo '断网沙箱预启动探测未存活，未持久化配置'
    exit 1
  fi
  echo SANDBOX_PROBE_OK
  install -m 0600 "$profile_tmp" "$apparmor_file"
  apparmor_parser -r -K "$apparmor_file"
  if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files apparmor.service >/dev/null 2>&1; then
    systemctl is-enabled --quiet apparmor.service || systemctl enable apparmor.service
  fi
  if [[ -n ${sandbox_candidate:-} ]]; then
    (set -C; umask 077; cat "$sandbox_candidate" > "$sandbox_override")
    judge[-1]=$sandbox_override
  fi
  "${judge[@]}" up -d --no-build --pull never --no-deps --force-recreate go-judge
  "${judge[@]}" up -d --no-build --pull never --no-deps --no-recreate judge-worker
fi
for attempt in {1..20}; do
  sandbox=$("${judge[@]}" ps -aq go-judge)
  [[ -n $sandbox ]] || { echo 'go-judge 不存在'; exit 1; }
  state=$(docker inspect -f '{{.State.Status}}' "$sandbox")
  [[ $state == running ]] || { echo "go-judge $state，请执行 --diagnose"; exit 1; }
  if "${judge[@]}" exec -T judge-worker sh -ec 'test -w /data/testset-cache && wget -T 3 -qO- http://127.0.0.1:9091/metrics' 2>/dev/null | grep '^modern_oj_worker_claimed_total ' >/dev/null; then
    for svc in go-judge judge-worker; do
      id=$("${judge[@]}" ps -q "$svc")
      [[ -n $id && $(docker inspect -f '{{.State.Status}}:{{.HostConfig.Privileged}}:{{len .HostConfig.PortBindings}}' "$id") == running:false:0 ]] || { echo "$svc 运行状态或隔离检查失败"; exit 1; }
    done
    echo JUDGE_CHECK_OK
    exit 0
  fi
  sleep 2
done
echo 'Worker 指标未就绪或缓存目录不可写'
exit 1
} </dev/null
JUDGE

if [[ $mode == --admin ]]; then
  read -rsp '设置云端 admin 新密码（至少 12 个字符） ' first; echo
  read -rsp '再次输入密码 ' second; echo
  [[ $first == "$second" && ${#first} -ge 12 ]] || { echo '密码不一致或长度不足'; exit 1; }
  printf '%s\n' "$first" | "${remote[@]}" oj-app 'sudo -n docker exec -i modern-oj-app-api-1 sh -ec '\''IFS= read -r OJ_ADMIN_PASSWORD; export OJ_ADMIN_PASSWORD; exec /usr/local/bin/admin-bootstrap -if-pending -invites 0'\'''
  unset first second
fi

if [[ $mode == --web ]]; then
  "${remote[@]}" oj-app 'sudo -n bash -seu' <<'WEB' | require_marker WEB_CHECK_OK
{
cd /opt/myoj/releases/c0201f07e6f3-c7f56c92941d
test "$(cat REVISION)" = c0201f07e6f3fab2b415e20e327bfb877a11eade
cert=/etc/myoj/certs/fullchain.pem
key=/etc/myoj/certs/privkey.pem
[[ -f $cert && ! -L $cert && -f $key && ! -L $key ]] ||
  { echo '缺少 /etc/myoj/certs/fullchain.pem 或 privkey.pem'; exit 1; }
[[ $(stat -c '%u:%a' "$key") == "0:600" && $(stat -c '%u' "$cert") == "0" ]] ||
  { echo '证书或私钥归属/权限异常（privkey.pem 需为 root 0600）'; exit 1; }
openssl x509 -in "$cert" -noout -checkend 86400 >/dev/null ||
  { echo '证书无效或将在 24 小时内过期'; exit 1; }
[[ $(openssl x509 -noout -pubkey -in "$cert" | openssl pkey -pubin -outform DER | sha256sum) == \
   $(openssl pkey -pubout -in "$key" | openssl pkey -pubin -outform DER | sha256sum) ]] ||
  { echo '证书与私钥不匹配'; exit 1; }
app=(docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/app.env -f infra/compose.prod.app.yaml -f app.images.yaml -f /etc/myoj/cloud.yaml)
recreate=--no-recreate
if [[ -e /etc/myoj/web-temp.yaml || -e /etc/myoj/nginx-temp.conf || -e /etc/myoj/certs-temp ]]; then
  rm -rf /etc/myoj/web-temp.yaml /etc/myoj/nginx-temp.conf /etc/myoj/certs-temp
  recreate=--force-recreate
fi
"${app[@]}" up -d --no-build --pull never --no-deps "$recreate" web
"${app[@]}" exec -T web nginx -t
for attempt in {1..15}; do
  h=$(curl -ksS -o /dev/null -w '%{http_code}' https://127.0.0.1/api/v1/healthz || true)
  r=$(curl -ksS -o /dev/null -w '%{http_code}' https://127.0.0.1/api/v1/readyz || true)
  m=$(curl -ksS -o /dev/null -w '%{http_code}' https://127.0.0.1/metrics || true)
  if [[ $h == 200 && $r == 200 && $m == 404 ]]; then
    "${app[@]}" ps -a --format 'table {{.Service}}\t{{.State}}\t{{.Status}}'
    echo WEB_CHECK_OK
    exit 0
  fi
  sleep 1
done
echo 'Web HTTPS 探针或 /metrics 404 检查未通过'
exit 1
} </dev/null
WEB
fi

if [[ $mode == --web-temp ]]; then
  pub_ip=$(ssh -G oj-app 2>/dev/null | awk '$1=="hostname"{print $2}')
  [[ $pub_ip =~ ^[0-9]+[.][0-9]+[.][0-9]+[.][0-9]+$ ]] || { echo '无法从 ssh 配置解析 oj-app 公网 IPv4'; exit 1; }
  "${remote[@]}" oj-app "sudo -n bash -seu -- $pub_ip" <<'WEBTEMP' | require_marker WEB_TEMP_OK
{
pub_ip=$1
cd /opt/myoj/releases/c0201f07e6f3-c7f56c92941d
test "$(cat REVISION)" = c0201f07e6f3fab2b415e20e327bfb877a11eade
umask 077
temp_yaml=/etc/myoj/web-temp.yaml
temp_nginx=/etc/myoj/nginx-temp.conf
temp_certs=/etc/myoj/certs-temp
for f in "$temp_yaml" "$temp_nginx"; do
  [[ ! -L $f ]] || { echo "异常符号链接 $f"; exit 1; }
  if [[ -e $f ]]; then
    [[ -f $f && $(head -n1 "$f") == '# Managed by myoj - TEMPORARY PRE-ICP CONFIG'* ]] ||
      { echo "已有非托管文件 $f，停止"; exit 1; }
  fi
done
[[ ! -L $temp_certs ]] || { echo "异常符号链接 $temp_certs"; exit 1; }
install -d -m 0700 "$temp_certs"
cert=$temp_certs/fullchain.pem
key=$temp_certs/privkey.pem
if [[ ! -f $cert || ! -f $key ]] ||
   ! openssl x509 -in "$cert" -noout -checkend 86400 >/dev/null 2>&1 ||
   ! openssl x509 -in "$cert" -noout -ext subjectAltName 2>/dev/null | grep -Fq "IP Address:$pub_ip"; then
  openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 30 \
    -keyout "$key" -out "$cert" -subj "/CN=$pub_ip" \
    -addext "subjectAltName=IP:$pub_ip,IP:127.0.0.1" >/dev/null 2>&1
  chmod 0600 "$key"
  chmod 0644 "$cert"
fi
python3 - "$temp_nginx" <<'PY'
from pathlib import Path
import re, sys

src = Path("infra/nginx/modern-oj.conf").read_text()
assert "listen 80;" in src and "Strict-Transport-Security" in src
stripped = re.sub(r"\Aserver\s*\{\s*listen\s+80;.*?\}\s*", "", src, count=1, flags=re.S)
lines = [l for l in stripped.splitlines() if "Strict-Transport-Security" not in l]
out = "# Managed by myoj - TEMPORARY PRE-ICP CONFIG (no HSTS, port 8443 only; revert via --web)\n"
out += "\n".join(lines).replace("proxy_set_header Host $host;", "proxy_set_header Host $http_host;") + "\n"
assert "Strict-Transport-Security" not in out
assert "location = /metrics" in out and "return 404;" in out
assert "proxy_set_header Host $http_host;" in out
Path(sys.argv[1]).write_text(out)
PY
chmod 0644 "$temp_nginx"
cat > "$temp_yaml" <<'YAML'
# Managed by myoj - TEMPORARY PRE-ICP CONFIG (remove via --web or --web-temp-down)
services:
  web:
    ports: !override
      - "8443:443"
    volumes: !override
      - /etc/myoj/certs-temp:/etc/nginx/certs:ro
      - /etc/myoj/nginx-temp.conf:/etc/nginx/conf.d/default.conf:ro
YAML
chmod 0600 "$temp_yaml"
app=(docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/app.env -f infra/compose.prod.app.yaml -f app.images.yaml -f /etc/myoj/cloud.yaml -f "$temp_yaml")
"${app[@]}" config --format json | python3 -c '
import json,sys
w=json.load(sys.stdin)["services"]["web"]
ports=[(int(p["published"]),int(p["target"])) for p in w.get("ports",[])]
if ports!=[(8443,443)]:
    sys.exit(f"临时 web 端口映射异常: {ports}")
mounts={(m["source"],m["target"],bool(m.get("read_only"))) for m in w.get("volumes",[])}
if mounts!={("/etc/myoj/certs-temp","/etc/nginx/certs",True),("/etc/myoj/nginx-temp.conf","/etc/nginx/conf.d/default.conf",True)}:
    sys.exit(f"临时 web 挂载异常: {mounts}")'
"${app[@]}" up -d --no-build --pull never --no-deps --force-recreate web
"${app[@]}" exec -T web nginx -t
for attempt in {1..15}; do
  h=$(curl -ksS -o /dev/null -w '%{http_code}' https://127.0.0.1:8443/api/v1/healthz || true)
  r=$(curl -ksS -o /dev/null -w '%{http_code}' https://127.0.0.1:8443/api/v1/readyz || true)
  m=$(curl -ksS -o /dev/null -w '%{http_code}' https://127.0.0.1:8443/metrics || true)
  csrf=$(curl -ksS -X POST -H 'Origin: https://127.0.0.1:8443' -H 'Sec-Fetch-Site: same-origin' -o /dev/null -w '%{http_code}' https://127.0.0.1:8443/api/v1/auth/logout || true)
  hdrs=$(curl -ksSI https://127.0.0.1:8443/api/v1/healthz || true)
  if [[ $h == 200 && $r == 200 && $m == 404 && $csrf != 403 && $csrf != 000 ]] && ! grep -qi '^strict-transport-security:' <<<"$hdrs"; then
    "${app[@]}" ps -a --format 'table {{.Service}}\t{{.State}}\t{{.Status}}'
    echo WEB_TEMP_OK
    exit 0
  fi
  sleep 1
done
echo '临时 Web HTTPS(:8443) 探针、CSRF 头部或去 HSTS 检查未通过'
exit 1
} </dev/null
WEBTEMP
fi

if [[ $mode == --web-temp-down ]]; then
  "${remote[@]}" oj-app 'sudo -n bash -seu' <<'WEBTEMPDOWN' | require_marker WEB_TEMP_CLEAN
{
cd /opt/myoj/releases/c0201f07e6f3-c7f56c92941d
test "$(cat REVISION)" = c0201f07e6f3fab2b415e20e327bfb877a11eade
app=(docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/app.env -f infra/compose.prod.app.yaml -f app.images.yaml -f /etc/myoj/cloud.yaml)
if [[ -f /etc/myoj/web-temp.yaml ]]; then app+=(-f /etc/myoj/web-temp.yaml); fi
"${app[@]}" rm -f -s web
rm -rf /etc/myoj/web-temp.yaml /etc/myoj/nginx-temp.conf /etc/myoj/certs-temp
echo WEB_TEMP_CLEAN
} </dev/null
WEBTEMPDOWN
fi
