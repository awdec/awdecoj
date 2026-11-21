#!/usr/bin/env bash
# B0 基线采集脚本 v1 —— 只读 HTTP 测量，不改任何运行时代码
#
# 用途：对前台主要页面、API 端点与全站静态资源做可重复测量，产出 TSV。
# 环境：默认 http://127.0.0.1:8080（docs/development-instance.md 的第二套 dev 实例）。
# 约束：只发 GET，不写库、不提交、不触发判题；不依赖浏览器，Web Vitals 需另用 Lighthouse/Playwright 采集。
#
# 用法：
#   bash measure-baseline.sh                       # 2 轮，输出到 baseline-data/<时间戳>.tsv
#   bash measure-baseline.sh --base http://host:port --runs 3 --out /tmp/b.tsv
#   bash measure-baseline.sh --check              # 2 轮后计算可重复性偏差并给出结论
#
# 复测口径见 docs/w0-baseline/03-baseline-measurement.md。

set -u

BASE="http://127.0.0.1:8080"
RUNS=2
OUT=""
CHECK=0

while [ $# -gt 0 ]; do
  case "$1" in
    --base)  BASE="${2:-}"; shift 2 ;;
    --runs)  RUNS="${2:-2}"; shift 2 ;;
    --out)   OUT="${2:-}"; shift 2 ;;
    --check) CHECK=1; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
if [ -z "$OUT" ]; then
  OUT="${SCRIPT_DIR}/../baseline-data/$(date +%Y%m%d-%H%M%S).tsv"
fi
mkdir -p "$(dirname "$OUT")"

# name|path —— 覆盖六类关键页面、公共壳、状态接口、CSRF/保活端点与全站首屏资源
URLS=(
  "home|/"
  "problem-list|/pages/problem/problemset.php"
  "problem-detail|/pages/problem/problem.php?id=1000"
  "problem-status|/pages/problem/problemstatus.php?id=1000"
  "status-list|/pages/submission/status.php"
  "submit-page|/pages/submission/submitpage.php?id=1000"
  "contest-list|/pages/contest/contest.php"
  "contest-rank-acm|/pages/contest/contestrank.php?cid=1"
  "contest-rank-oi|/pages/contest/contestrank-oi.php?cid=1"
  "userinfo|/pages/user/userinfo.php?user=admin"
  "login|/pages/auth/loginpage.php"
  "news|/pages/misc/news.php"
  "api-status-text|/api/status-ajax.php?solution_id=1"
  "api-status-json|/api/status-ajax.php?solution_id=1&t=json"
  "api-csrf|/api/csrf.php"
  "api-session|/api/session.php"
  "api-service|/api/service.php"
  "api-problem-ajax|/api/problem-ajax.php?pid=1000"
  "css-semantic|/theme/css/semantic.min.css?v=0.1"
  "css-style|/theme/css/style.css"
  "css-white|/theme/css/white.css?v=0.1"
  "js-jquery|/vendor/jquery/jquery-latest.js"
  "js-semantic|/theme/js/semantic.min.js"
  "js-mathjax|/theme/js/tex-chtml.js"
  "js-echarts|/theme/js/echarts.min.js"
)

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo -e "run\tname\tpath\thttp_code\tbytes\tcontent_type\ttime_total_s\tcache_marker" > "$OUT"

for (( r=1; r<=RUNS; r++ )); do
  for entry in "${URLS[@]}"; do
    name="${entry%%|*}"
    path="${entry#*|}"
    body="${TMP}/body"
    meta=$(curl -s -o "$body" \
      -w '%{http_code}\t%{size_download}\t%{content_type}\t%{time_total}' \
      --max-time 10 "${BASE}${path}" 2>/dev/null) || meta="000\t0\t-\t0"
    marker=$(grep -oE '<!--[[:space:]]*(not[[:space:]]+)?cached[[:space:]]*-->' "$body" 2>/dev/null \
             | head -1 | sed -E 's/<!--[[:space:]]*//; s/[[:space:]]*-->//' | tr -d '\t')
    [ -z "$marker" ] && marker="-"
    echo -e "${r}\t${name}\t${path}\t${meta}\t${marker}" >> "$OUT"
  done
done

echo "已写入: $OUT (${RUNS} 轮 x ${#URLS[@]} 项)"

if [ "$CHECK" -eq 1 ]; then
  echo "----- 可重复性偏差（run1 vs run2）-----"
  # 列: 1=run 2=name 3=path 4=code 5=bytes 6=content_type 7=time 8=cache_marker
  # 首页等页面两轮会分别命中/未命中页面缓存，正文尾部缓存标记不同导致 2~3 字节差异，
  # 属确定性差异而非测量抖动，单独判为 OK(缓存标记差异)。
  awk -F'\t' 'NR==1{next} $1==1{b[$2]=$5; m[$2]=$8} $1==2 && ($2 in b){
    d=($5-b[$2]); if(d<0)d=-d;
    st=(d==0)?"OK":((d<=3 && m[$2]!=$8)?"OK(缓存标记差异)":"WARN");
    printf "%-22s bytes=%-9s diff=%-4s run1=%-14s run2=%-14s %s\n", $2, $5, d, m[$2], $8, st
  }' "$OUT"
  echo "判定口径：体积偏差 0 为 OK；<=3 字节且两轮缓存标记不同为 OK(缓存标记差异)；其余 WARN。"
  echo "time_total 仅作参考，不设硬阈值（dev 环境噪声大）；Web Vitals 另由 Lighthouse/Playwright 采集。"
fi
