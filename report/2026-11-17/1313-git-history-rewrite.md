# Git 本地历史重写：彻底清除不应入库文件的历史副本

日期：2026-11-17 13:13
任务：用户明确授权「彻底抹掉需要重写本地历史，并顺手修了那处表述」，包含两件事：

1. 让 `.workbuddy/memory/*.md` 与运行时上传图片从**可达历史和对象库**里彻底消失，而不只是从工作树 / 最新提交移除；
2. 顺手修正 `docs/technology-architecture.md:21` 仍提及已删除 `theme/css/compat.css` 的过时表述。

承接报告：`1257-gitignore-cleanup.md`（当时按「优先新建提交、不改写已有提交」处理，并在「遗留问题 1」中提示：若要连历史一起清干净，需用户确认后重写）。

---

## 一、重写前状态（只读核查）

| 项 | 状态 |
|---|---|
| 分支 | `master`，**无远程、未推送、无协作者** |
| 提交链 | `7926184` 用户初始「前端一体化」 → `0d81f63` .gitignore 清理 → `2534eea` 配套工作报告 |
| 工作树 | 干净；`.gitignore` 已生效；本地文件保留 |
| 核心问题 | `7926184` 的树里仍含 3 个目标文件 blob，任何 clone / 推送 / bundle 都会带上它们 |
| 文档问题 | `docs/technology-architecture.md:21` 写「前台单框架 Semantic UI + 项目自有 `theme/css/compat.css` 补差层」，但 Phase D 已删除该文件及 `css.php` 中的引用 |

由于仓库没有远程也没有协作者，重写本地历史不会造成协作冲突，风险仅限于本地对象库。

## 二、所做改动

### 1. 文档表述修正：`docs/technology-architecture.md:21`

修正前（过时）：

```text
- Semantic UI 2.4.2、jQuery、ACE Editor、MathJax... 前台单框架 Semantic UI + 项目自有 `theme/css/compat.css` 补差层 ...
```

修正后：

```markdown
- Semantic UI 2.4.2、jQuery、ACE Editor、MathJax、DOMPurify：前台主题与提交页面使用的前端资源（前台单框架 Semantic UI；Phase D 已删除过渡补差层 `theme/css/compat.css`，前台零 Bootstrap 痕迹）；Bootstrap 3 仅后台管理外壳使用。库版本与引入位置见 `docs/frontend-deps.md`。
```

依据：`1231-phaseD-E-semanticize-and-contest-regression.md`（删除 `theme/css/compat.css` 及 `css.php` 引用）与 `docs/frontend-deps.md`。同时与 `AGENTS.md` 已同步的 `theme/` 单主题表述保持一致。

### 2. 历史重写为单一干净根提交

```bash
git add -A                       # 纳入文档修正
git reset --soft 7926184         # 回到初始提交的树，全部改动保留在索引
git add -A
git commit --amend -m "前端一体化" \
  -m "单一干净的初始提交：源码、文档、部署脚本与项目自带静态资源" \
  -m "含 .gitignore（忽略运行时凭据、测试数据、上传内容、本地助手数据与编译产物）" \
  -m "含 technology-architecture.md 表述修正：前台已删除 compat.css 补差层"
```

要点：

- 用 `reset --soft` + `commit --amend`，不引入 `git filter-repo` 等额外依赖；
- 保留用户原始提交标题「前端一体化」；
- `.gitignore`、文档修正、清理结果、全部报告一次性进入同一个根提交；
- **未使用 `--no-verify`**，pre-commit hook 正常执行；
- 第一次 amend 得到 `5b0f7b2`；随后把本报告与 `1257` 报告的状态注记一并纳入，hash 会再次变化，以 `git log -1` 为准。

### 3. 清除旧引用与悬空对象

```bash
git reflog expire --expire=now --all
git gc --prune=now
```

此外 `commit --amend` 会自动写入 `.git/ORIG_HEAD`，仍指向旧提交 `2534eea`，会让旧对象保持可达，必须删除该指针并再次 `gc`。

> 工具副作用说明：用 `rm -f .git/ORIG_HEAD` 时，本机 shell 的 safe-delete 包装器把文件移入工作区根目录下的 `.Trash-0/`，并输出一条无害的 stderr 提示（临时报告文件缺失）。该目录仅含 `files/ORIG_HEAD`（41 B）与 `info/ORIG_HEAD.trashinfo`（85 B），已单独清理，未纳入版本控制，也不影响历史干净度。

## 三、验证方式与结果

| 检查项 | 命令 | 结果 |
|---|---|---|
| 提交链 | `git log --oneline --decorate -5` | **仅 1 个根提交**「前端一体化」 |
| 工作区 | `git status --short` | **空** |
| 目标文件不在索引 | `git ls-tree -r --name-only HEAD \| grep -E "^\.workbuddy\|upload/127"` | 无输出 |
| 目标文件不在可达历史 | `git rev-list --all --objects \| grep -E " \.workbuddy/\| src/web/upload/127"` | 无输出 |
| 旧提交对象不可访问 | `git cat-file -e 7926184 / 0d81f63 / 2534eea` | 三次均 `fatal: Not a valid object name` |
| 悬空对象 | `git fsck --unreachable --no-reflogs` | 无输出 |
| reflog | `git reflog \| wc -l` | `0` |
| 忽略规则 | `git check-ignore -v .workbuddy/memory/MEMORY.md src/web/upload/127.0.0.1/image/20260322/logo1.png` | 分别命中 `.gitignore:19`、`.gitignore:15` |
| 跟踪文件数 | `git ls-files \| wc -l` | `1140` |
| 本地文件完好 | `ls` | `.workbuddy/memory/*.md`、上传图片均**未被删除**，仅被忽略 |
| 文档修正 | `grep -n "compat.css" docs/technology-architecture.md` | 第 21 行为「Phase D 已删除」表述 |

**一次误报澄清**：早前宽泛 `grep logo1.png` 曾匹配到 `src/web/image/logo1.png`。经 `git ls-files src/web/image/logo1.png` 核实，它是**项目自带的 logo 静态资源**，与运行时上传目录 `src/web/upload/127.0.0.1/...` 无关，属正常入库内容，未做任何改动。清理时使用的是精确路径匹配，未波及它。

本次仅改文档与 git 元数据，未涉及 PHP / 判题核心 / 前端代码，按 `AGENTS.md` 无需 `php -l` 与部署实例回归。

## 四、遗留问题 / 后续建议

1. **哈希会变**：把本报告纳入根提交时再次 `--amend`，提交 hash 会变化；以 `git log -1` 为准。仓库无远程，无影响。
2. **本地磁盘副本仍在**：`.workbuddy/memory/*.md` 与上传图片保留在磁盘（用户要求「只忽略，不删除」）。若将来要连磁盘副本一起清掉，需单独确认；`.workbuddy/` 按项目规则不得删除。
3. **推送前复查**：将来若推送到公开远程，建议先跑一遍 `git rev-list --all --objects | grep -E " \.workbuddy/| src/web/upload/"` 确认干净。本次清除只作用于当前本地对象库；若曾把旧提交复制/bundle 出去，那些副本不受影响。
4. **旧提交不可恢复**：`7926184` 等对象已被 `gc` 删除，无法 checkout 恢复，这是本次任务的预期结果。
5. **`1257-gitignore-cleanup.md` 已在顶部加「后续状态更新」注记**，其「三、验证」「四、遗留 1」仅反映 12:57 时点，不代表当前状态；两份报告互为补充，不互相覆盖。
6. 项目仍无自动化测试套件；历史重写不改变任何运行行为，后续源码改动仍按 `AGENTS.md` 做语法检查与浏览器 / curl 回归。
