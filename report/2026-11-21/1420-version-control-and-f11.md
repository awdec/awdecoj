# 工作报告 · 版本控制闭环与审查结论自纠（2026-11-21 14:20）

## 一、任务目标

项目所有者于 14:17 对上一轮审查发现的 **F10**（`docs/w0-baseline/` 与 `report/` 全部资产未被 git 跟踪，而 CI 多个 step 直接依赖这些路径）明确授权：「可以 git add 和提交」。

本轮目标：① 把 W0/W1 项目资产纳入版本控制并提交，解除干净 CI checkout 的阻断；② 提交前复核即将固化的文档内容，纠正审查轮的一处结论错误；③ 严格守住边界——不擅自提交历史删除、冻结脚本改动或本地垃圾目录。

## 二、提交前盘点（只读）

`git status --porcelain=v1 -uall` 共 **758 条**：

| 状态 | 条数 | 处置 |
|---|---|---|
| `??` 未跟踪 | 597 | `.Trash-0/` 回收站 361 条（183 files + 178 info）**排除**并补 `.gitignore`；其余 236 条为项目资产，**入库** |
| `D` 删除 | 118 | 104 个 `report/2026-11-17/` 历史报告（磁盘已不存在，历史重写遗留）+ 13 个旧图片 + `src/install/settle.php`：**全部不 stage**，待用户另行确认 |
| `M` 修改 | 43 | 42 条项目源码 / 文档 / 配置改动**入库**；`install.sh` 的历史未提交改动（2026-11-20 19:11，非本轮引入）**排除**（冻结脚本，不修改 / 不回滚 / 不固化） |

分支 `main`，HEAD `3494052 init`（历史重写后的基线）。无上游、未 push。

**敏感文件排查**：候选入库的 236 个未跟踪文件合计 3,314,897 B，无 >300 KB 单文件；不含 `db_info.inc.php`、`frontend_v2.inc.php`、遥测 JSONL、`node_modules`、`storybook-static`、`__pycache__` 或 `.pyc`。

## 三、提交前发现并修正的问题（F11）

用 `stat -c %s src/web/image/slide0.jpg` 复核发现：**磁盘实际大小 309,760 B**，而 `lcp-diagnosis.json` 记录的 `size` 为 **310,060 B**。两者相差 300 B 属 HTTP 响应头开销，**分别对应「磁盘文件」与「浏览器资源计时」两个口径，均正确**。

上一轮审查（14:00）把 309,760 B 判为「抄写 / 取整偏差」并在 4 处文档统一改为 310,060 B —— 数值统一本身合理（LCP 归因讨论网络加载），但**性质判断错误**。若直接提交会把错误结论固化进仓库。

**已修正**：

- `docs/w0-baseline/14-g2-metrics.md` §4.2、`docs/w0-baseline/16-l11-remediation.md` §2.2 的口径注改为双口径说明；
- `docs/w0-baseline/17-w1-acceptance-audit.md` 新增 **F11**，把 **F1 性质由「数据勘误」改判为「口径统一」**，并把 **F10 状态由「待授权」改为「已闭环」**、§2「干净 CI checkout 可用性」由「N/A（阻断）」改为「已解除」、§4.1 边界声明改为「git 写操作严格限定范围」、新增 §5.1 提交轮补充；
- `docs/frontend-modernization-batches.md` §8 追加第五轮回填（第四轮原文作为历史快照保留，不改写）；
- `docs/w0-baseline/README.md` 状态行追加第五轮。

**不变**：表格数值、L11 归因、绝对 LCP 分支 1 FAIL（7592 ms > 2500 ms）、12:14 分支 2 签认、G2 有条件放行、W2 解锁、生产全量灰度未放行。

## 四、所做改动（涉及文件）

| 文件 | 改动 |
|---|---|
| `.gitignore` | 补 `.Trash-0/` 回收站忽略规则（只忽略，不删除任何文件） |
| `docs/w0-baseline/14-g2-metrics.md` | §4.2 口径注双口径改写（F11） |
| `docs/w0-baseline/16-l11-remediation.md` | §2.2 口径注双口径改写（F11） |
| `docs/w0-baseline/17-w1-acceptance-audit.md` | F1 性质、F10 状态、F11 新增、结论 5 / §2 表 / §4.1 / §5.1 / §6 回填 |
| `docs/frontend-modernization-batches.md` | §8 第五轮回填 |
| `docs/w0-baseline/README.md` | 状态行追加第五轮 |
| `report/2026-11-21/1420-version-control-and-f11.md` | **新增**：本工作报告 |
| 其余 W0/W1 历史资产 | 首次纳入版本控制（内容未改） |

**未改**：任何运行时 PHP / Vue / CSS / 公共壳 / 第三方资源、数据库、判题数据、灰度开关、四个安装/卸载脚本、冻结阈值、签认 JSON 与归档事实源。

## 五、提交方式与验证结果

采用**显式白名单 `git add`**（非 `-A` / 非 `git add .`），按路径逐组暂存，并在提交前用 `git diff --cached --name-status` 逐项核对：无 `D` 状态、无 `install.sh`、无 `.Trash-0/`、无凭据文件。提交为本地 commit，**不 push、不改分支历史、不 force**。

提交后验证：

1. `git show --stat`：确认提交范围与文件数，无排除项混入；
2. `git ls-files docs/w0-baseline | wc -l`、`git ls-files report | wc -l`：确认 CI 依赖路径全部入库；
3. 按 `.github/workflows/frontend-ci.yml` 中引用的 `docs/w0-baseline/...` 路径逐个比对 `git ls-files`，全部存在；
4. `python3 docs/w0-baseline/scripts/g2-relative-check.py --fail-on-gate`：exit 0，A/B2/C/D/E PASS、B 仍 FAIL、F/G 仍 N/A、生产未放行、`A-LCP` 保持启用；
5. 全库 Markdown 本地链接检查：0 失效；
6. 灰度开关 `src/web/include/frontend_v2.inc.php` 仍为显式全关（`enabled=false / pages=[]`）。

> 具体 commit hash 与计数见 `git log -1`；本报告作为提交内容的一部分固化，不回填 hash 以免形成提交后二次修改。

## 六、遗留问题与后续建议

1. **118 个 `D` 状态待用户单独确认**：104 个 `report/2026-11-17/` 历史报告在磁盘上已不存在（历史重写遗留），13 个旧图片与 `src/install/settle.php` 属主题合并 / 已移除功能清理。本次**刻意不 stage**，仓库树仍保留它们；工作区与仓库不一致是已知状态。如需彻底对齐磁盘，请明确授权 `git add -u` 的范围。
2. **`install.sh` 历史未提交改动仍挂在工作区**（非本轮引入）。按项目约定四个安装/卸载脚本默认冻结，本轮不修改、不回滚、也不固化其历史改动；需用户人为指定时才处理。
3. **`.Trash-0/` 已被忽略但未删除**：属本地回收站数据，按个人文件安全约定不做任何删除动作。
4. **F10 闭环不等于生产可放量**：干净 CI checkout 的护栏依赖已入库，但 V5 造数、生产只读观测、真实灰度窗口 M9/M10/M12、V4 / P7 仍为独立前置；G2 仍是「分支 2 有条件放行」，`A-LCP` 保持启用。
5. **B11 退场前**仍需补齐后台像素级 D7 视觉回归、200% 缩放基线、绝对 LCP 复核；`static/app/assets/` 6 个未被引用的历史产物为清理候选（不清理，删除守卫 + D2 回滚保留要求）。
6. 复跑 `verify-w1.py` / `monitor-dashboard.py --selftest` / `g2-relative-check.py` 会覆写同名归档，务必先备份 → 逐字节比对 → 差异即还原；不要运行看板主流程（会覆盖 `dashboard/alerts.json` 真实告警证据）。
