#!/usr/bin/env bash
# B0 旧根路径 301 与查询串透传校验脚本 v1 —— 只读 GET 探测
#
# 依据：docs/migration/legacy-redirects.conf（47 条 location = /old { return 301 /new$is_args$args; }）
# 校验点：返回 301；Location 指向目标路径；查询串原样透传（探测串 w0=probe123）。
# 说明：301 兼容层是 nginx server 块的 include，是否生效取决于被测环境是否加载该 conf。
#       docs/development-instance.md 的第二套 dev 实例默认未加载，本脚本会如实报告 FAIL/NOT_LOADED。
#
# 用法：
#   bash check-redirects.sh
#   bash check-redirects.sh --base http://127.0.0.1:8080 --conf /path/to/legacy-redirects.conf
#   bash check-redirects.sh --list          # 只列出规则清单，不发请求

set -u

BASE="http://127.0.0.1:8080"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CONF="${SCRIPT_DIR}/../../migration/legacy-redirects.conf"
LIST_ONLY=0
PROBE="w0=probe123"

while [ $# -gt 0 ]; do
  case "$1" in
    --base) BASE="${2:-}"; shift 2 ;;
    --conf) CONF="${2:-}"; shift 2 ;;
    --list) LIST_ONLY=1; shift ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

if [ ! -f "$CONF" ]; then
  echo "找不到规则文件: $CONF" >&2; exit 2
fi

total=0; pass=0; fail=0; not301=0
printf "%-38s %-46s %-6s %s\n" "OLD" "EXPECTED_LOCATION" "CODE" "RESULT"
printf '%s\n' "--------------------------------------------------------------------------------------------------------------"

# 末尾若无换行，while read 会漏掉最后一条规则，故加 || [ -n "$line" ]
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    location*) ;;
    *) continue ;;
  esac
  old=$(printf '%s' "$line" | sed -E 's/^location[[:space:]]*=[[:space:]]*([^ ]+)[[:space:]]*.*/\1/')
  target=$(printf '%s' "$line" | sed -E 's/.*return[[:space:]]+301[[:space:]]+([^;]+);.*/\1/')
  # $is_args$args 在带查询串的请求里展开为 "?" + 原始查询串
  expected=$(printf '%s' "$target" | sed 's/\$is_args\$args$//')
  expected="${expected}?${PROBE}"
  total=$((total+1))

  if [ "$LIST_ONLY" -eq 1 ]; then
    printf "%-38s %-46s %-6s %s\n" "$old" "$expected" "-" "LIST"
    continue
  fi

  # 不用进程替换（< <(...)），避免在受限环境下 /dev/fd 不可用
  meta=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' --max-time 5 "${BASE}${old}?${PROBE}" 2>/dev/null)
  code="${meta%% *}"
  loc="${meta#* }"
  [ -z "${code:-}" ] && code="000"
  [ -z "${loc:-}" ] && loc="-"

  if [ "$code" = "301" ] && [[ "$loc" == *"$expected"* ]]; then
    result="PASS"; pass=$((pass+1))
  elif [ "$code" != "301" ]; then
    result="NOT_301"; not301=$((not301+1))
  else
    result="FAIL"; fail=$((fail+1))
  fi
  printf "%-38s %-46s %-6s %s\n" "$old" "$expected" "$code" "$result"
done < "$CONF"

if [ "$LIST_ONLY" -eq 1 ]; then
  echo "规则总数: $total"
  exit 0
fi

printf '%s\n' "--------------------------------------------------------------------------------------------------------------"
echo "总计=$total  PASS=$pass  NOT_301=$not301  FAIL=$fail"
if [ "$not301" -eq "$total" ]; then
  echo "结论: 被测环境未加载 301 兼容层（或全部规则未命中）。"
  echo "      这不代表规则清单有误；需在加载了 legacy-redirects.conf 的环境复测（B3/B11 前必须完成）。"
  exit 1
elif [ "$pass" -ne "$total" ]; then
  echo "结论: 存在未通过规则，需逐条核对 Location 与查询串透传。"
  exit 1
else
  echo "结论: 47 条 301 与查询串透传全部通过。"
fi
