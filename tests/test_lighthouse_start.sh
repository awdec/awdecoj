#!/usr/bin/env bash
set -euo pipefail
export tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PATH="$tmp:$PATH"
echo c0201f07e6f3fab2b415e20e327bfb877a11eade > "$tmp/REVISION"
mkdir -p "$tmp/infra/nginx"
cp infra/nginx/modern-oj.conf "$tmp/infra/nginx/modern-oj.conf"
cat > "$tmp/ssh" <<'SSH'
#!/usr/bin/env bash
set -eu
if [[ ${1:-} == -G ]]; then
  echo 'hostname 203.0.113.10'
  exit 0
fi
cmd=${!#}
if [[ $cmd == *'--admin' && ${TRUNCATE:-no} == yes ]]; then cat >/dev/null; exit 0; fi
cd "$tmp"
if [[ $cmd == "sudo -n docker exec"* ]]; then
  touch "$tmp/admin"
  bash -n -c "$cmd"
  [[ $cmd == *"-if-pending -invites 0"* && $cmd != *dummy* ]]
  read -r line
  [[ $line == 'dummy testing' ]]
  echo ADMIN_OK
  exit
fi
sed 's|^cd /opt/myoj/.*|:|;s|/etc/myoj/judge-cgroup.yaml|./judge-cgroup.yaml|g;s|/etc/myoj/judge-sandbox.yaml|./judge-sandbox.yaml|g;s|/etc/apparmor.d/myoj-go-judge|./myoj-go-judge.apparmor|g;s|/etc/myoj/certs-temp|./certs-temp|g;s|/etc/myoj/certs/|./certs/|g;s|/etc/myoj/web-temp.yaml|./web-temp.yaml|g;s|/etc/myoj/nginx-temp.conf|./nginx-temp.conf|g;s|0:600|'"$(id -u)"':600|g;s|== "0"|== "'"$(id -u)"'"|g' | bash -seu -- "${cmd##* }"
SSH
cat > "$tmp/apparmor_parser" <<'AA'
#!/usr/bin/env bash
echo "apparmor_parser $*" >> "$tmp/calls"
grep -q '^# Managed by myoj$' "${!#}"
grep -q 'profile myoj-go-judge ' "${!#}"
! grep -q '^  mount,$' "${!#}"
AA
cat > "$tmp/systemctl" <<'SYSCTL'
#!/usr/bin/env bash
exit 0
SYSCTL
cat > "$tmp/curl" <<'CURL'
#!/usr/bin/env bash
if [[ $* == *'-ksSI'* ]]; then
  printf 'HTTP/2 200\r\nx-frame-options: DENY\r\n'
  exit 0
fi
case "${!#}" in
  *healthz|*readyz) printf '200';;
  */metrics) printf '404';;
  */auth/logout) printf '204';;
  *) exit 1;;
esac
CURL
cat > "$tmp/docker" <<'DOCKER'
#!/usr/bin/env bash
echo "$*" >>"$tmp/calls"
if [[ $* == *'exec -T'* ]]; then cat >/dev/null; fi
case "$*" in
  *healthz) echo '{"status":"ok","version":"1.0.6"}';;
  *readyz) echo "{\"status\":\"ok\",\"database\":\"${DB:-up}\"}";;
  *'judge-sandbox'*'config --format json'|*'tmp.'*'config --format json')
    if [[ $* == *judge-cgroup.yaml* && ( $* == *judge-sandbox.yaml* || ${SANDBOX_MODE:-no} == yes ) ]]; then
      echo '{"networks":{"judge_sandbox":{"internal":true}},"services":{"go-judge":{"cgroup":"private","cap_add":["SYS_ADMIN","SETUID","SETGID","SYS_CHROOT","KILL","SETFCAP"],"security_opt":["seccomp:unconfined","writable-cgroups=true","apparmor=myoj-go-judge","systempaths=unconfined"],"networks":{"judge_sandbox":{}},"command":["-no-fallback"],"image":"criyle/go-judge:v1.14.1"},"judge-worker":{"image":"myoj-worker:c0201f07e6f3"},"judge-rootfs-init":{"image":"myoj-rootfs:c0201f07e6f3"}}}'
    else
      echo '{"networks":{"judge_sandbox":{"internal":true}},"services":{"go-judge":{"cgroup":"private","security_opt":["seccomp:unconfined","writable-cgroups=true"],"networks":{"judge_sandbox":{}},"command":["-no-fallback"],"image":"criyle/go-judge:v1.14.1"},"judge-worker":{"image":"myoj-worker:c0201f07e6f3"},"judge-rootfs-init":{"image":"myoj-rootfs:c0201f07e6f3"}}}'
    fi;;
  *'web-temp.yaml config --format json') echo '{"services":{"web":{"ports":[{"published":"8443","target":443}],"volumes":[{"source":"./certs-temp","target":"/etc/nginx/certs","read_only":true},{"source":"./nginx-temp.conf","target":"/etc/nginx/conf.d/default.conf","read_only":true}]}}}';;
  *'config --format json') echo '{"networks":{"judge_sandbox":{"internal":true}},"services":{"go-judge":{"cgroup":"private","security_opt":["seccomp:unconfined","writable-cgroups=true"],"networks":{"judge_sandbox":{}},"command":["-no-fallback"],"image":"criyle/go-judge:v1.14.1"},"judge-worker":{"image":"myoj-worker:c0201f07e6f3"},"judge-rootfs-init":{"image":"myoj-rootfs:c0201f07e6f3"}}}';;
  'info --format '{{.CgroupVersion}}) echo 2;;
  *'--no-recreate judge-worker') ;;
  *'--no-deps --no-recreate web'|*'--no-deps --force-recreate web') ;;
  *'rm -f -s web') ;;
  *'exec -T web nginx -t') ;;
  'run --rm '*writable-cgroups=true*) exit "${PROBE_RC:-0}";;
  'create --pull=never --network none'*apparmor=myoj-go-judge*) echo probecid;;
  'start probecid') exit 0;;
  'inspect -f {{.State.Status}} probecid') echo "${SANDBOX_PROBE_STATE:-running}";;
  'rm -f -v probecid') exit 0;;
  *'--no-deps --force-recreate go-judge') ;;
  *'ps -aq judge-rootfs-init') echo init;;
  'inspect '*init) echo "exited:${RC:-0}";;
  *'/metrics') echo 'modern_oj_worker_claimed_total 0';;
  *'ps -aq go-judge') echo sandbox;;
  'inspect '*sandbox)
    if [[ ${BROKEN:-no} == yes ]] && ! grep -q 'force-recreate go-judge' "$tmp/calls"; then
      echo restarting
    else
      echo "${STATE:-running}"
    fi;;
  *'ps -q '*) echo id;;
  'inspect '*id) echo running:false:0;;
  *'ps -a --format '*) ;;
  *) exit 99;;
esac
DOCKER
chmod +x "$tmp/ssh" "$tmp/docker" "$tmp/apparmor_parser" "$tmp/systemctl" "$tmp/curl"
script=scripts/lighthouse-start.sh
if DB=down bash "$script" --start; then exit 1; fi
! grep -q 'judge-worker' "$tmp/calls" || exit 1
if RC=1 bash "$script" --start; then exit 1; fi
if STATE=restarting bash "$script" --admin <<< $'dummy testing\ndummy testing'; then exit 1; fi
if TRUNCATE=yes bash "$script" --admin <<< $'dummy testing\ndummy testing'; then exit 1; fi
test ! -e "$tmp/admin"
bash "$script" --start | grep JUDGE_CHECK_OK
: > "$tmp/calls"
bash "$script" --check | grep JUDGE_CHECK_OK
printf 'dummy testing\ndummy testing\n' | bash "$script" --admin | grep ADMIN_OK
if grep -q 'up -d' "$tmp/calls"; then exit 1; fi

if bash "$script" --repair-cgroup; then exit 1; fi
if grep -q 'run --rm' "$tmp/calls"; then exit 1; fi
export BROKEN=yes
if PROBE_RC=1 bash "$script" --repair-cgroup; then exit 1; fi
grep -q 'run --rm .*--cgroupns private .*writable-cgroups=true' "$tmp/calls"
test ! -e "$tmp/judge-cgroup.yaml"
if grep -q 'force-recreate' "$tmp/calls"; then exit 1; fi
bash "$script" --repair-cgroup | grep JUDGE_CHECK_OK
grep -q 'writable-cgroups=true' "$tmp/judge-cgroup.yaml"
grep -q -- '--no-deps --force-recreate go-judge$' "$tmp/calls"
unset BROKEN
: > "$tmp/calls"
bash "$script" --check | grep JUDGE_CHECK_OK
grep -q 'judge-cgroup.yaml config' "$tmp/calls"
if grep -Eq 'up -d|--privileged|/sys/fs/cgroup:' "$tmp/calls"; then exit 1; fi

export SANDBOX_MODE=yes
if bash "$script" --repair-sandbox; then exit 1; fi
export BROKEN=yes
: > "$tmp/calls"
if SANDBOX_PROBE_STATE=exited bash "$script" --repair-sandbox; then exit 1; fi
test ! -e "$tmp/judge-sandbox.yaml"
test ! -e "$tmp/myoj-go-judge.apparmor"
if grep -q 'force-recreate' "$tmp/calls"; then exit 1; fi
: > "$tmp/calls"
bash "$script" --repair-sandbox | grep JUDGE_CHECK_OK
grep -q 'SETFCAP' "$tmp/judge-sandbox.yaml"
grep -q 'apparmor=myoj-go-judge' "$tmp/judge-sandbox.yaml"
grep -q 'systempaths=unconfined' "$tmp/judge-sandbox.yaml"
grep -q 'flags=(unconfined)' "$tmp/myoj-go-judge.apparmor"
grep -q -- '--no-deps --force-recreate go-judge$' "$tmp/calls"
unset BROKEN
: > "$tmp/calls"
bash "$script" --check | grep JUDGE_CHECK_OK
grep -q 'judge-sandbox.yaml config' "$tmp/calls"
if grep -Eq 'up -d|--privileged|/sys/fs/cgroup:' "$tmp/calls"; then exit 1; fi

if bash "$script" --web; then exit 1; fi
mkdir -p "$tmp/certs"
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$tmp/certs/privkey.pem" -out "$tmp/certs/fullchain.pem" -days 30 -subj '/CN=localhost' 2>/dev/null
chmod 600 "$tmp/certs/privkey.pem"
: > "$tmp/calls"
bash "$script" --web-temp | grep WEB_TEMP_OK
test -f "$tmp/web-temp.yaml"
test -f "$tmp/nginx-temp.conf"
test -f "$tmp/certs-temp/fullchain.pem"
! grep -q 'Strict-Transport-Security' "$tmp/nginx-temp.conf"
grep -q 'Host \$http_host;' "$tmp/nginx-temp.conf"
grep -q -- '--no-build --pull never --no-deps --force-recreate web$' "$tmp/calls"
if grep -q 'migrate' "$tmp/calls"; then exit 1; fi

: > "$tmp/calls"
bash "$script" --web | grep WEB_CHECK_OK
test ! -e "$tmp/web-temp.yaml"
test ! -e "$tmp/nginx-temp.conf"
test ! -e "$tmp/certs-temp"
grep -q -- '--no-build --pull never --no-deps --force-recreate web$' "$tmp/calls"
if grep -q 'migrate' "$tmp/calls"; then exit 1; fi

bash "$script" --web-temp | grep WEB_TEMP_OK
bash "$script" --web-temp-down | grep WEB_TEMP_CLEAN
test ! -e "$tmp/web-temp.yaml"
test ! -e "$tmp/nginx-temp.conf"
test ! -e "$tmp/certs-temp"
