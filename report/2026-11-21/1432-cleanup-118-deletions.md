# 工作报告 · 清理 118 个历史遗留删除（2026-11-21 14:32）

## 一、任务目标

项目所有者于 14:30 授权「`git add -u` 处理那 118 个删除」，目标是让仓库树与工作区磁盘状态一致，清掉历史重写遗留的 `D` 状态。

**授权边界（关键）**：用户授权的是**那 118 个删除**。裸 `git add -u` 会同时把工作区里 `install.sh` 的唯一一条 `M`（历史未提交改动，冻结脚本，非本轮引入）一并暂存，超出授权范围。因此本次用**显式路径限定的 `git add -u --`**，`install.sh` 继续保持未暂存、未修改、未固化。

## 二、删除清单

| 分组 | 条数 | 说明 |
|---|---|---|
| `report/2026-11-17/*.md` | 104 | 早期工作报告，历史重写时已从磁盘移除，磁盘确认 `exists=0/104` |
| `src/web/image/*` | 13 | `bg.url`、`content.png`、`logo1.png`、`menu_bg.png`、`slide1–8.jpg`、`wx.jpg`，主题合并 / 首页轮播简化时废弃 |
| `src/install/settle.php` | 1 | 已移除的成就结算功能（月度之星 / 比赛前三），与 `AGENTS.md`「不要重新引入已移除功能」一致 |

合计 118。这些文件仍可从父提交 `3494052` / `f494e35` 找回，**删除可回滚**。

## 三、提交前核查与两处发现（登记，不擅自改）

1. **Markdown 悬空链接：0 个**。全库扫描指向这 118 个路径的本地链接，结果为 0；仅 5 处纯文本叙述提及（如 `AGENTS.md` 的 `report/2026-11-17/` 示例路径、历史报告标题），不是链接。
2. **运行时代码残留：3 处，其中 2 处为测试 fixture，1 处为真实遗留**。
   - `docs/w0-baseline/scripts/verify-b3.php:73` 的 `slide1.jpg / slide2.jpg` 是 `home_v1_carousel()` 的**字符串 fixture**（验证非法文件名过滤），不读磁盘文件，无影响。
   - **`src/web/static/css/hoj.css:27,129` 仍写 `background: url("../image/menu_bg.png")`**，而该 CSS 由 `src/web/admin/admin-header.php:23` 真实加载 → 后台页面会请求一个已不存在的图片。这是**提交前就存在的缺陷**（`menu_bg.png` 早已不在磁盘），不是本次删除引入；`report/2026-11-20/1910-remove-bg-url-bing.md:35` 记录的「退回纯色 `#1A5CC8`」未落到当前 `hoj.css`。**本轮不改运行时 CSS**（超出授权），登记为 **B11 公共壳/后台样式清理候选**。现有 `verify-w1.py` T5 只查 `/admin/` 的 HTTP 200 与无 v2 注入，不检查资源 404，因此不会因此失败。
3. **`settle.php` 的过时文档引用**：`docs/migration-review-plan.md`、`docs/migration-to-lite.md`、`docs/migration/execution-runbook.md` 仍描述含 `settle.php` 的迁移核对步骤；实际 `install.sh` 已不含该脚本（全库 grep 未命中）。属迁移评审文档的历史描述，与当前精简范围不符。**本轮不改**（超出授权），登记为文档清理候选。

## 四、所做改动（涉及文件）

| 文件 | 改动 |
|---|---|
| 118 个 `D` 路径 | 从版本控制中删除（内容早不在磁盘） |
| `docs/frontend-modernization-batches.md` | §8 追加第六轮回填（删除清理与两个登记发现） |
| `docs/w0-baseline/17-w1-acceptance-audit.md` | §4.1 边界、§5.1 提交轮补充、结论 5 的状态更新 |
| `docs/w0-baseline/README.md` | 状态行追加第六轮 |
| `report/2026-11-21/1432-cleanup-118-deletions.md` | **新增**：本工作报告 |

**未改**：任何运行时 PHP / CSS / Vue / 公共壳 / 第三方资源、数据库、判题数据、灰度开关、四个安装/卸载脚本、冻结阈值、签认 JSON 与归档事实源。**`install.sh` 的历史 `M` 仍未暂存**。

## 五、执行方式与验证

用 python 从 `git status --porcelain=v1 -uall` 提取恰好 118 个 `D` 路径，NUL 分隔后 `xargs -0 -n 80 git add -u --`（**非裸 `git add -u`**）。暂存后以 `git diff --cached --name-status` 断言：全部为 `D`、共 118 条、无 `M`、无 `install.sh`、无 `.Trash-0/`。

提交后验证：

1. `git status --porcelain` 应只剩 ` M install.sh` 一条；
2. `git show --name-status` 确认提交内无 `install.sh`、无非 `D` 的版本控制删除误伤；
3. 全库 Markdown 本地链接检查 0 失效；
4. `g2-relative-check.py --fail-on-gate` exit 0，A/B2/C/D/E PASS、B 仍 FAIL、生产未放量、`A-LCP` 保持启用；归档复跑前后逐字节比对，差异即还原；
5. 灰度开关仍显式全关；四个冻结脚本 mtime 未变；
6. CI 工作流引用的本地路径仍全部已跟踪（删除项均不在依赖清单内）。

> 具体 commit hash 见 `git log -1`；本报告作为提交内容固化，不回填 hash 以免形成提交后二次修改。本地 commit，**未 push、未改分支历史**。

## 六、遗留问题与后续建议

1. **`install.sh` 的历史 `M` 是工作区最后一条未提交改动**。按项目约定四个安装/卸载脚本默认冻结，本轮不修改、不回滚、不固化；需用户人为指定时才处理。
2. **`hoj.css` 的 `menu_bg.png` 404**：建议 B11 后台样式清理时把 `hoj.css:27,129` 改为纯色（与 1910 号报告的原意一致），并把后台资源 404 纳入 `verify-w1.py` T5 或 D7 视觉回归的断言。
3. **迁移评审文档的 `settle.php` 描述过时**：建议下次整理 `docs/migration*` 时同步，避免读者误以为成就系统仍在范围内。
4. **104 个 2026-11-17 历史报告**已从仓库树移除，需要时可用 `git show 3494052:<path>` 取回。
5. **不改变任何门禁裁定**：G2 分支 2 有条件放行、W2 解锁、绝对 LCP 分支 1 仍 FAIL、生产全量灰度未放行、V4/V5/P7 外部前置，一律不变。
