#!/usr/bin/env bash
# W0 回滚演练脚本 v1（B0 阶段：预演/只读自检，不执行任何切换）
#
# 重要：B0 尚未引入前端工程、manifest、页面开关与构建产物，因此本脚本在此阶段
#       只做「回滚前置条件」的只读自检，并列出 B1 落地后必须补齐的演练步骤清单。
#       B1 完成前，任何「关闭开关 / 回退产物」动作都无从执行，也不应伪造。
#
# 演练手册正文见 docs/w0-baseline/10-rollback-drill.md。
#
# 用法：bash rollback-drill.sh [--repo /home/awdec/myoj]

set -u
REPO="/home/awdec/myoj"
while [ $# -gt 0 ]; do
  case "$1" in
    --repo) REPO="${2:-$REPO}"; shift 2 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done
cd "$REPO" || { echo "仓库目录不存在: $REPO" >&2; exit 2; }

echo "=== W0 回滚演练 v1 · 前置条件只读自检 ($(date '+%F %T')) ==="
echo

check() { # label, expectation, actual
  printf "  %-52s %s\n" "$1" "$3"
}

echo "[1] 前端工程与产物（B1 之前应全部为「不存在」）"
for p in src/web/frontend/package.json src/web/static/app src/web/static/app/.vite/manifest.json; do
  if [ -e "$p" ]; then check "$p" exists "PRESENT (B1 后应为 PRESENT)"; else check "$p" contains "ABSENT (B0 预期)"; fi
done
echo

echo "[2] 灰度开关配置模板（B1 应新增，仓库只提交 .example）"
if ls src/web/include/*frontend_v2* >/dev/null 2>&1; then
  ls -1 src/web/include/*frontend_v2*
else
  echo "  ABSENT (B0 预期；B1 交付 frontend_v2 开关配置 .example 模板)"
fi
echo

echo "[3] install.sh rsync 同步清单（D2 关注点）"
grep -nE 'rsync|--include|--exclude.*(static|node_modules)' install.sh | head -25
echo

echo "[4] 页面输出缓存目录（D3/D5 关注点）"
if [ -d src/web/cache ]; then
  echo "  缓存文件数: $(find src/web/cache -type f | wc -l)"
  echo "  注意: cache_end.php 的文件写入分支被注释，无 APCu/Memcache 时不落盘"
else
  echo "  src/web/cache 不存在"
fi
echo

echo "[5] dev 实例可达性（D8）"
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:8080/ 2>/dev/null)
echo "  http://127.0.0.1:8080/ -> ${code:-000}"
echo

echo "[6] B0 阶段不做的事（防止误操作）"
echo "  - 不关闭任何开关（尚未存在）"
echo "  - 不删除/回退任何构建产物（尚未存在）"
echo "  - 不执行 install.sh / deploy.sh / uninstall.sh，也不修改任何安装/卸载脚本（AGENTS.md：默认冻结，须用户人为指定）"
echo "  - 不改数据库、不动判题服务、不清理缓存目录"
echo

echo "=== B1 落地后必须补齐的演练步骤（本批仅登记，不执行）==="
cat <<'STEPS'
  S1 关闭全部 frontend_v2.<page> 开关，确认开关全关时首页/题库/详情 HTML 与 B0 基线一致
  S2 人为删除或写坏 manifest.json，确认页面仍完整渲染旧模板且错误被记录
  S3 灰度开启单个测试页面，验证共享 HTML 缓存不把新版发给未命中用户（D3/D5 专项）
  S4 产物回退到上一稳定版本目录，确认无需数据库回滚、无 hash 资源 404
  S5 [冻结·待指定] 在 dev 实例完整走一遍 install.sh 同步，核对 rsync --delete 范围与 static/app 是否到位（AGENTS.md：须用户人为指定需要更新安装/卸载脚本）
  S6 后台代表性页面冒烟（D7）：确认公共壳改动未影响后台样式与全局表单 CSRF 行为
  S7 记录每一步的耗时、操作人、观察结果与回滚是否成功，写入执行台账
STEPS
echo
echo "=== 自检完成（只读，未做任何变更）==="
