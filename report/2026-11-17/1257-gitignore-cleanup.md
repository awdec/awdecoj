# Git 仓库清理：建立 .gitignore 并重新提交

> **后续状态更新（2026-11-17 13:13）**：用户随后明确授权重写本地历史，本报告第二、三、四节描述的 `7926184` → `0d81f63` → `2534eea` 三提交链已被合并为**单一干净根提交**，旧提交对象经 `git reflog expire` + `git gc --prune=now` 清除，已不可访问。第四节「遗留问题 1（历史残留）」**已解决**，不再代表当前仓库状态。完整过程见 `1313-git-history-rewrite.md`。本报告的核查数据与 `.gitignore` 规则仍然有效。

日期：2026-11-17 12:57
任务：用户已执行 `git init` / `git add` / `git commit`，希望清理初次提交中不该入库的内容，建立 `.gitignore`，并重新 add + commit。

---

## 一、清理前状态（只读核查）

- 分支 `master`，**仅 1 个本地提交** `7926184 前端一体化`（1141 文件 / 324369 行），**无远程仓库**，工作区干净。
- git 用户配置已就绪（`awdec <1120571672@qq.com>`）。
- 仓库中**不存在真实 `src/web/include/db_info.inc.php`**，只有 `.example` 模板 —— 无凭据泄露。
- 不该入库却已被跟踪的内容：
  - `.workbuddy/memory/2026-11-17.md`、`.workbuddy/memory/MEMORY.md`（本地助手工作记忆，非项目资产）；
  - `src/web/upload/127.0.0.1/image/20260322/logo1.png`（运行时上传图片，262 KB）。
- 大文件（slide4/5.jpg、echarts、ace、semantic、tex-chtml、QQWry.Dat 等）均为项目自带静态资源，属正常入库内容，不动。
- `data/.gitkeep`、`src/web/upload/index.html`（空占位文件）为项目自带占位，保留跟踪。
- 无 `.o` / 可执行文件等编译产物被跟踪，但需预防性忽略。

## 二、所做改动

### 新增 `.gitignore`（仓库根目录，39 行）

| 规则 | 作用 |
|---|---|
| `src/web/include/db_info.inc.php`、`db_info*.php` + `!...example` | 只保留配置模板，部署生成的真实凭据永不入库 |
| `data/*` + `!data/.gitkeep` | 题目测试数据不入库，保留目录占位 |
| `src/web/upload/*` + `!src/web/upload/index.html` | 运行时上传不入库，保留防目录列表占位 |
| `.workbuddy/`、`.idea/`、`.vscode/` | 本地工具数据不入库（**只忽略，不删除**） |
| `*.tar.gz`/`*.bak`/`*.log`/`*.tmp`/`*~`/`*.swp`/`.DS_Store` | 备份、日志、临时文件 |
| `src/core/**/*.o`、`judged`、`judge_client`、`sim_3_01/sim` | 判题核心编译产物 |

依据 AGENTS.md「仓库中只应有 `.example` 模板；不要提交真实配置、测试数据、用户上传文件或备份」。

### 从版本控制移除（保留本地文件）

```
git rm --cached -r .workbuddy
git rm --cached src/web/upload/127.0.0.1/image/20260322/logo1.png
git add -A
git commit -m "chore: 添加 .gitignore 并移除不应版本控制的文件" ...
```

**遵循"优先新建提交、不改写已有提交"的原则**，未使用 `reset` / `--amend` / `--no-verify`；pre-commit hook 正常走了。

### 提交结果

| commit | 说明 |
|---|---|
| `7926184` | 用户原有初始提交「前端一体化」（保留，未改写） |
| `0d81f63` | 本次清理提交：4 files changed, 39 insertions(+), 74 deletions(-) |

本报告作为配套文档，随后以独立的 `docs:` 提交纳入版本控制（见 `git log`）。

## 三、验证方式与结果

- `git status --short` → **空**，工作区干净。
- `git ls-files .workbuddy` → 空；`git ls-files src/web/upload` → 仅 `index.html`。
- `git status --short --ignored` → `!! .workbuddy/`、`!! src/web/upload/127.0.0.1/`，忽略生效。
- `git check-ignore -v` 逐条命中：`.workbuddy/memory/MEMORY.md` → `.gitignore:19`；上传图片 → `:15`；`db_info.inc.php` → `:7`；`data/test.in` → `:11`。
- 本地文件仍在：`.workbuddy/memory/*.md` 两个、`logo1.png` 262 KB 均未被删除。
- 未运行部署、未改动判题核心与业务代码。

## 四、遗留问题 / 后续建议

1. **历史残留**：第一个提交 `7926184` 里仍保留那 3 个文件的历史副本（工作树与最新提交已干净）。仓库无远程、未推送，若希望历史里也彻底没有，可重写初始提交（`git reset --soft HEAD~1` 后重新提交，或 `git commit --amend` / `git filter-repo`）；**这会改写本地历史，需用户明确确认后再做**，必要时配合 `git reflog expire` + `git gc` 清理悬空对象。另注意：若将来要推送到公开远程，历史中的 `.workbuddy/memory` 内容会一并公开。
2. `.gitignore` 目前是保守版；若后续引入 Node/Python 依赖、前端构建产物或 PHP 测试缓存，需追加 `node_modules/`、`vendor/` 之外的依赖目录、`__pycache__/`、`.phpunit.result.cache` 等。
3. 建议尽快打一个 tag 或补充 README 中的仓库说明，并把 `/tmp/phaseA-*.tar.gz`、`/tmp/bs3-*.tar.gz` 等备份移到仓库外的安全位置（当前环境未见这些备份）。
4. 本次改动不涉及 PHP，无需 `php -l`；后续若有源码变更仍需按 AGENTS.md 执行语法检查与实例回归。
