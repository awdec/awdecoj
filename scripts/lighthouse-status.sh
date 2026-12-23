#!/usr/bin/env bash
# 只读采样。前后两次 TCP 快照避开本脚本自己的 SSH 会话。
set -euo pipefail
case ${1:-both} in
  app|judge) roles=("$1") ;;
  both) roles=(app judge) ;;
  *) echo '用法: bash scripts/lighthouse-status.sh [app|judge]' >&2; exit 2 ;;
esac
tcp_snapshot() {
  local host=$1 addr rows
  addr=$(ssh -G "$host" 2>/dev/null | awk '$1=="hostname"{print $2}') || return 0
  if [[ ! $addr =~ ^[0-9.]+$ ]] ||
     ! rows=$(ss -HntiO "dst $addr and dport = :22" 2>/dev/null); then
    echo 'TCP 暂不可读，仍检查远端文件'
    return 0
  fi
  echo "$rows" | awk '
    $1=="ESTAB" {
      split($4,localaddr,":")
      printf "TCP port=%s send_q=%s",localaddr[2],$3
      for(i=6;i<=NF;i++) if($i~/^(rtt|bytes_acked|bytes_retrans|retrans|notsent|rwnd_limited):/){
        sub(/:/,"=",$i);printf " %s",$i
      }
      print ""; found=1
    }
    END {if(!found) print "未发现到该地址的已建立 SSH 连接"}'
}
for role in "${roles[@]}"; do
  echo "=== oj-$role ==="
  tcp_snapshot "oj-$role"
  ssh -T -o StrictHostKeyChecking=yes -o ConnectTimeout=8 -o ControlPath=none \
    -o PreferredAuthentications=publickey -o ServerAliveInterval=5 -o ServerAliveCountMax=2 \
    "oj-$role" "sudo -n bash -seu -- $role" <<'REMOTE' || echo "oj-$role 状态读取失败"
cd /opt/myoj/releases 2>/dev/null || { echo "尚无发布目录"; exit 0; }
shopt -s nullglob
declare -A initial=()
SECONDS=0
for n in 1 2 3 4; do
  date '+%T'
  files=(.partial-*/"$1.tar.gz")
  for file in "${files[@]}"; do
    size=$(stat -c %s "$file") || continue
    initial[$file]=${initial[$file]:-$size}
    echo "$file $size bytes"
    if (( n == 4 && SECONDS > 0 )); then
      awk -v delta="$((size-initial[$file]))" -v sec="$SECONDS" 'BEGIN{printf "远端 %ds 增加 %d 字节，平均 %.1f KiB/s\n",sec,delta,delta/sec/1024}'
    fi
  done
  for marker in */verified.json; do echo "已存在完成标记 $marker"; done
  ps -C docker -o etime=,stat=,comm= || true
  if (( ${#files[@]} == 0 )); then echo '当前没有镜像分片'; break; fi
  if (( n < 4 )); then sleep 10; fi
done
df -h /opt | tail -1
REMOTE
  tcp_snapshot "oj-$role"
done
