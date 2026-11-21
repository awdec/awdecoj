#!/usr/bin/env bash
# W0 / B1 PHP 侧确定性单元测试 · 批量 runner
#
# verify-b1-php.php 每个场景必须独立进程（内部有 static 缓存），本脚本逐个拉起并汇总。
# 用法：
#     bash docs/w0-baseline/scripts/verify-b1-php.sh
#     PHP_BIN=/usr/bin/php bash docs/w0-baseline/scripts/verify-b1-php.sh
#
# 输出同时归档到 docs/w0-baseline/baseline-data/<date>-b1-php-tests.txt。
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
SCRIPT="$REPO/docs/w0-baseline/scripts/verify-b1-php.php"
PHP="${PHP_BIN:-php}"
OUT="$REPO/docs/w0-baseline/baseline-data/$(date +%F)-b1-php-tests.txt"

SCENARIOS=(
    default-off
    page-on
    imports-css
    manifest-missing
    manifest-corrupt
    manifest-unsafe
    asset-missing
    config-corrupt
    user-whitelist
    page-key-map
)

log() { echo "$@" | tee -a "$OUT"; }

: > "$OUT"
log "B1 PHP 侧确定性单元测试  PHP=$PHP"
log "脚本=$SCRIPT"
log "时间=$(date '+%F %T')"
log ""

sc_pass=0
sc_fail=0
assert_pass=0
assert_fail=0

for s in "${SCENARIOS[@]}"; do
    out="$($PHP "$SCRIPT" "$s" 2>&1)"
    rc=$?
    p=$(printf '%s\n' "$out" | grep -c '^PASS ' || true)
    f=$(printf '%s\n' "$out" | grep -c '^FAIL ' || true)
    assert_pass=$((assert_pass + p))
    assert_fail=$((assert_fail + f))
    if [ "$rc" -eq 0 ] && [ "$f" -eq 0 ] && [ "$p" -gt 0 ]; then
        sc_pass=$((sc_pass + 1))
        log "PASS  场景 $s  | 断言 $p 通过"
    else
        sc_fail=$((sc_fail + 1))
        log "FAIL  场景 $s  | rc=$rc 断言 $p 通过 / $f 失败"
        printf '%s\n' "$out" | sed 's/^/        /' | tee -a "$OUT"
    fi
done

log ""
log "===== 汇总：场景 $sc_pass PASS / $sc_fail FAIL；断言 $assert_pass PASS / $assert_fail FAIL ====="
log "归档：${OUT#$REPO/}"

[ "$sc_fail" -eq 0 ] && [ "$assert_fail" -eq 0 ]
