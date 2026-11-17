# 项目现状复核（多轮调整后）

日期：2026-11-17 12:45
性质：**只读盘点 + 状态评估，未改动任何源代码**
基线：今日 09:19 起的全部报告（26 份）与当前 `src/web/` 实际代码；本次独立复核了代码与文档的一致性，并跑了全量语法检查。

---

## 一、一句话结论

**项目已经从"纸上方案"走到"落地大半"：清理、安全、框架收敛三块做得扎实且逐轮验证过，代码比早上干净得多；但最初提出的需求——动态动画与丝滑页面跳转——一行都没落地。** 现在是一个"底子更健康、体验层还原样"的状态。

---

## 二、今天发生了什么（时间线）

| 时间 | 事件 |
|---|---|
| 00:49–02:52 | 安全加固（高/中/低危 bug、判题 iptables/SIGTERM、卸载脚本等）+ 前端盘点、动效可行性、架构定位 3 份评估 |
| 09:09–09:19 | 只读分析 + `frontend-motion-optimization-plan.md`（动效与丝滑跳转方案，30+ 条优化点） |
| 09:31–09:44 | 主题合并：`template/syzoj` + `template/bs3` → 单一 `theme/`，移除 `$OJ_TEMPLATE` 多主题机制；AGENTS.md / docs 同步；200 个 PHP 全量 `php -l`、实例冒烟与浏览器走查 |
| 09:36 / 09:52 / 09:54 | 技术栈建议 → 纠错报告（我误判 Chart.js / vue2 为死资源）→ 修订版结论 v2 |
| 10:10 | 动效方案路径整体替换为 `theme/`（21→1 处说明性残留） |
| 10:18 **Phase A** | 删 17 个死文件；Chart.js 从全站改按页；移除前台 bootstrap.min.js 与全站 katex/morris；清理 QQ 群 console.log、过期壁纸；新增 `docs/frontend-deps.md` |
| 10:36 **Phase B** | Markdown XSS 闭环：服务端 `[md]` 转义 + 客户端 DOMPurify 3.2.6；覆盖题面/公告/比赛/运行信息；端到端 XSS payload 实测 |
| 11:57 **Phase C-front** | 前台单框架：移除 Bootstrap CSS `@import`，69 处 BS 类 → Semantic 等价；后台显式补回 bootstrap.min.css |
| 12:31 **Phase D+E** | 删除过渡补差层 compat.css（legacy-input/progress/色名全 Semantic 化）；建测试比赛 fixture 1000 并回归 contest 系 |
| 12:39 **Phase F** | 修复回归中发现的 contest description 原始 echo stored-XSS，接入 bbcode + DOMPurify 闭环 |

每阶段都有独立工作报告，且都同步到本机部署实例做了浏览器/curl 回归。

---

## 三、本次独立复核的硬指标

| 检查 | 结果 |
|---|---|
| 全量 `php -l`（`src/web/**/*.php`） | **200/200 通过，零错误** |
| `bash -n deploy.sh` | 通过 |
| 前台 Bootstrap 类残留（`btn`/`form-control`/`text-center`/`label label-`/`legacy-`/`glyphicon`） | **零匹配**，Phase C/D 清理彻底 |
| `theme/css/style.css` 的 Bootstrap `@import` | 已删除；`admin/admin-header.php` 显式引入 `../theme/bootstrap.min.css`，后台未失样式 |
| 死资源悬空引用（katex/morris/jsmind/luogu/utility/compat.css） | 仅 `theme/js.php` HTML 注释里残留 `MathJax.js` 字样（无害） |
| XSS 闭环 | `DOMPurify.sanitize` 在 problem/contest/viewnews/reinfo/conteststatistics 均在位；`bbcode_to_html` 在 contest-check/conteststatistics/status 在位 |
| Chart.js 按页 | `theme/problemstatus.php:96` 单独引入，`footer.php` 已无全站加载 |
| 动效相关（`view-transition`/`startViewTransition`/`prefers-reduced-motion`/`skeleton`/`motion.css`/`navigation.js`/`initPage`） | **全项目零匹配** |
| `theme/` 规模 | 140 文件 / 9.0 MB（含字体） |

按文件体积估算，Phase A/C 让**每个前台页面少加载约 330 KB（未压缩）**：前台 Bootstrap CSS 114 KB + bootstrap.min.js 39 KB + Chart.min.js 159 KB + katex.min.css 22 KB + morris 0.7 KB；仓库删除的死文件合计约 2.7 MB。

---

## 四、现在的项目画像

| 层次 | 现状 |
|---|---|
| 架构 | 仍是 Nginx + PHP-FPM 单体 + MariaDB + 本机 C/C++ 判题；判题核心与 `db.sql` **全程未动**（正确） |
| 主题 | 单一 `theme/`，无多主题机制；前台 **纯 Semantic UI 2.4.2**（零补差层），后台保留独立 Bootstrap 3 外壳 |
| 资源 | `docs/frontend-deps.md` 建立了版本/文件/引入位置/状态清单；UMD 库无构建链直接引入 |
| 安全 | 新增 DOMPurify 3.2.6；`[md]` 服务端转义 + 客户端白名单消毒闭环，覆盖题面、公告、比赛描述、运行信息；CSRF / 权限机制未动 |
| 加载 | jQuery 全站；MathJax 3 / ECharts / markdown-it / Chart.js / purify / textFit 按页；ACE、SyntaxHighlighter、Mergely、KindEditor、Vue2（后台 langmask）在用 |
| 文档 | AGENTS.md、`docs/web-php-files.md`、`technology-architecture.md`、`web-directory-reorganization.md` 已同步 `theme/`；新增 `frontend-deps.md`；今日 26 份报告 |
| 验证 | 无自动化测试套件；每阶段靠 `php -l` + 部署实例浏览器/curl 回归 |

---

## 五、还没做的（按重要度）

1. **动效与丝滑跳转方案完全未实施** —— 这正是 09:09 用户最初的需求。P0（跨文档 View Transitions、顶部进度条、骨架屏、统一动效 token、CSS hover 替代 JS 绑定、`prefers-reduced-motion`）零依赖零风险，但一个都没上；A–F 六个阶段全部是清理/安全/框架收敛。当前页面跳转仍是整页刷新、无过渡、无加载反馈。
2. **P2 工程前置未做**：`theme/js.php` 仍每页一次性注入 CSRF（`$("form").append('#csrf')` + `load("csrf.php")`）、仍有 `marquee` 跑马灯与 `tr` 的 JS hover 绑定；没有可重复调用的 `initPage(root)`。`?spa` 仍是半成品（header 跳外壳、footer 无条件输出 `</body></html>`），且被 problem / submitpage / contestrank-oi / api/submit 复用 4 种语义。这两项不做，PJAX / 片段切换无法安全落地。
3. 内联 `<style>` / `<script>` 未外置；`theme/css.php` 的 SVG 液体玻璃滤镜（`feDisplacementMap`）性能隐患仍在。
4. **Fomantic-UI 升级**（用户 12:31 明确"后面做"）。
5. 既有遗留：MathJax `output/chtml/fonts/woff-v2/` 字体不全；`html5shiv`/`respond` 三页 IE8 shim；KaTeX 字体残留；非 `[md]` 的裸 HTML 仍依赖 `RemoveXSS` 黑名单（Phase B/F 的明确边界，如需更强保证要评估服务端 HTMLPurifier）；测试比赛 `contest_id=1000` 保留在数据库。

---

## 六、风险与不一致（本次新发现）

1. **没有版本控制**：`git status` 返回「不是 git 仓库」。今天改了 200+ 文件、删了 17 个，回滚只能靠报告里记录的 `/tmp/*.tar.gz` 备份；而当前环境下 `ls /tmp/*backup*.tar.gz` **未见文件**（可能已被清理或不在同一环境）。**这是目前最大的运维风险**：没有 diff、没有提交历史、没有 review 与回滚锚点。建议尽快 `git init` 并打一个基线提交（`.gitignore` 排除 `include/db_info.inc.php`、上传目录、备份）。
2. **文档小过时**：`docs/technology-architecture.md:21` 仍写「前台单框架 Semantic UI + 项目自有 `theme/css/compat.css` 补差层」，但 Phase D 已删除 compat.css，文件确不存在。应改为「前台纯 Semantic UI，无补差层」。
3. 说明性残留（无害）：`frontend-motion-optimization-plan.md:62` 有 1 处「（原 template/syzoj…）」注释；`docs/web-directory-reorganization.md` 296–297 行旧路径已有顶部加注说明；`theme/js.php` 注释里的 MathJax.js。
4. **验证局限**：Phase C 后半段与 Phase E 部分回归因内置浏览器视口间歇不可用，改用 curl 结构 + 几何/样式校验代替截图；contest 系按钮组在补 fixture 1000 后才真正渲染验证。项目无自动化测试，回归依赖人工。
5. `theme/js.php` 的 `problem_add_source()` 仍保留 3 处 `console.log`（QQ 群二维码已删，但函数内调试输出还在），属低优先噪音。

---

## 七、建议的下一步

按「先防风险、再补体验、最后攻工程」：

1. **立刻**：`git init` + 基线提交（含 `.gitignore`），把今天 6 个阶段的成果固化；顺手修 `technology-architecture.md:21` 的 compat.css 过时表述。
2. **然后**：落实动效方案 **P0**（View Transitions + 进度条 + 骨架屏 + 动效 token + CSS hover + `prefers-reduced-motion`）。零依赖、不碰业务逻辑，能直接回应用户最初"现代动效与丝滑跳转"的需求，且现在前台单框架、资源已瘦身，正是最好的实施窗口。
3. **最后**：把 `js.php` 改造为 `initPage(root)` + 规范化 `?spa` 片段契约，再推进 P1/P2（分页无刷新、PJAX、轮询 diff 动画）。
4. 可选并行：Fomantic-UI 评估、MathJax 字体补齐、fixture 1000 的去留决定。

---

## 八、工作报告（按 AGENTS.md 要求）

- **任务目标**：盘点多轮调整后项目的当前状态，给出有依据的综合评估。
- **所做改动**：**未修改任何源代码、配置或数据**；仅新增本状态报告，并更新项目记忆文件（`.workbuddy/memory/`）。
- **核查方式**：`ls -lt` / `find -newermt` 梳理变更时间线；Read 5 份 Phase 报告、`docs/frontend-deps.md`、`docs/technology-architecture.md`、`theme/{css,js,footer}.php`、`admin/admin-header.php`；Grep 验证前台 BS 类残留、死资源悬空引用、DOMPurify/Chart 按页、动效关键词零匹配；全量 `php -l` 与 `bash -n deploy.sh`；确认 `git` 仓库不存在。
- **验证结果**：200/200 PHP 语法通过；报告所述 Phase A–F 改动与当前代码一致；发现动效方案未实施、无版本控制、`technology-architecture.md:21` 文档过时三项主要问题。
- **遗留问题 / 后续建议**：见第五、六、七节；是否执行 git 基线、动效 P0 与文档修订，待用户确认。
