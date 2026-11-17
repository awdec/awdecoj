# 前端第三方库版本清单

日期：2026-11-17（Phase A 清理后）
用途：记录库名 / 版本 / 文件 / 引入位置 / 状态，避免每次重新盘点；版本以文件头实测为准。
约定：升级第三方库应"新增独立目录 + 改引用"，**不要原地覆盖** `ace/`、`bootstrap/`、`kindeditor/`、`highlight/`、`mergely/` 等第三方目录（AGENTS.md 硬约束）。

## 在用库

| 库 | 版本 | 文件 | 引入位置 | 备注 |
|---|---|---|---|---|
| jQuery | 3.6.1 | `vendor/jquery/jquery-latest.js` | `theme/header.php`（前台全站） | 前台主 jQuery |
| jQuery | 3.6.1 | `theme/js/jquery.min.js` | `admin/admin-header.php:24`、`admin/menu2.php:15` | 后台独立引入 |
| Bootstrap CSS | 3.3.0 | `theme/css/bootstrap.min.css` | `admin/admin-header.php`（**仅后台**） | Phase C-front 后前台不再加载；Phase D 已删除过渡补差层 compat.css，前台完全 Semantic 化 |
| Bootstrap JS | 3.4.1 | `theme/js/bootstrap.min.js` | `admin/menu2.php:18`（仅后台） | **前台已不再加载**（Phase A 移除，前台无 bootstrap 插件调用） |
| Bootstrap Theme CSS | 3.3.0 | `theme/css/bootstrap-theme.min.css` | `admin/menu2.php:13` | 后台在用，勿删 |
| Semantic UI | 2.4.2 | `theme/css/semantic.min.css` / `theme/js/semantic.min.js` | `theme/css.php` / `theme/footer.php`（全站） | 前台主 UI 框架 |
| MathJax | 3.2.0 | `theme/js/tex-chtml.js` | `theme/problem/problem.php`、`theme/misc/viewnews.php`、`theme/submission/reinfo.php` | 公式实际渲染者；字体 `theme/js/output/chtml/fonts/woff-v2/`（仅 6 个 woff，缺 Size2 等，见遗留） |
| marked | 0.7.0 | `theme/js/marked.min.js` | `theme/problem/problem.php`、`theme/contest/contest.php`、`theme/misc/viewnews.php`、`theme/submission/reinfo.php` | 渲染用户可控内容；统一 `.text()` 取源码，输出经 **DOMPurify 消毒**（Phase B）；ceinfo 的死加载已移除 |
| markdown-it | 14.1.0 | `theme/js/markdown-it.min.js` | `theme/problem/problem.php`（`$OJ_MARKDOWN=="markdown-it"` 分支） | 分支输出亦经 DOMPurify；默认 `html:false`，未强制切换引擎 |
| DOMPurify | 3.2.6 | `theme/js/purify.min.js` | `theme/problem/problem.php`、`theme/contest/contest.php`、`theme/misc/viewnews.php`、`theme/submission/reinfo.php` | Phase B 新增；对 marked/markdown-it 输出做白名单消毒（strip script/on\*/javascript:） |
| Chart.js | 2.7.2 | `theme/js/Chart.min.js` | `theme/problem/problemstatus.php`（按页） | Phase A 从全站 footer 改为仅单题统计页 |
| ECharts | 5.1.1 | `theme/js/echarts.min.js` | `theme/user/userinfo.php`、`theme/contest/conteststatistics.php` | 按页加载 |
| Clipboard.js | 1.7.1 | `theme/js/clipboard.min.js` | `theme/problem/problem.php` | 复制代码 |
| textFit | 未标注 | `theme/js/textFit.min.js` | `theme/submission/status.php`、`theme/contest/conteststatus.php`、`theme/submission/ceinfo.php`、`theme/submission/reinfo.php` | 榜单文字自适应 |
| SyntaxHighlighter | 见目录 | `highlight/` | `theme/problem/problem.php`、`theme/submission/showsource.php`、`theme/submission/ceinfo.php` | 第三方目录，勿原地改 |
| ACE Editor | 见目录 | `ace/` | `theme/submission/submitpage.php` | 第三方目录，勿原地改 |
| KindEditor | 见目录 | `kindeditor/` | 后台富文本 | 第三方目录，勿原地改 |
| Mergely | 见目录 | `mergely/` | `theme/submission/comparesource.php` | 第三方目录，勿原地改 |
| html5shiv / respond | 未标注 | `theme/js/html5shiv.js`、`respond.min.js` | `theme/auth/lostpassword.php`、`lostpassword2.php`（contestrank-team.php 已删） | IE8 shim，现代浏览器无意义，可后续清理 |

## 已移除（Phase A，2026-11-17）

| 库/资源 | 原版本 | 原文件 | 移除原因 |
|---|---|---|---|
| Bootstrap JS（死副本） | 4.5.0 | `theme/js/bootstrap.min.js` | 无引用，与在用 3.4.1 冲突 |
| KaTeX JS | 0.13.13 | `theme/js/katex.min.js`、`js/auto-render.min.js`、`css/auto-render.min.js`、`css/katex.js` | 无 PHP 引用；公式由 MathJax 渲染 |
| KaTeX CSS | 0.12.0 | `theme/css/katex.min.css`、顶层 `theme/katex.min.css` | 全站死加载（Phase A 移除加载并删文件）；与 JS 0.13.13 版本不匹配 |
| Morris CSS | 未标注 | `theme/css/morris.min.css` | 全站死加载，无对应 JS |
| Semantic CSS（死副本） | 2.4.2 | 顶层 `theme/semantic.min.css` | 无引用（在用的是 `css/semantic.min.css`） |
| MathJax（死副本） | 3.2.0 | 顶层 `theme/tex-chtml.js` | 无引用（在用的是 `js/tex-chtml.js`） |
| MathJax 2（注释残留） | 2.x | `theme/js/MathJax.js` | 仅出现在 `js.php` HTML 注释中 |
| 杂项死 JS | — | `theme/js/{jsmind,jsmind.draggable,luogu,markdown,marked.esm,utility}.js` | 无引用；utility.js 为 Node 脚本 |

删除前备份：`/tmp/phaseA-dead-assets-backup-20261117.tar.gz`。

> **2026-11-17 晚路由重组轮补充删除**：KaTeX 字体残留（`theme/fonts/KaTeX_*`、`theme/css/fonts/`）、`theme/mathjax.css`（MathJax v2 字体 CSS）、`theme/css/latin-ext.css`、`theme/fonts/icons.ttf`（重复副本）、`bootstrap/js/`、死模板 `contestrank-team.php`。theme 根层 JS/CSS 已归位 `js/`、`css/`，字体统一 `fonts/`；上表路径已同步。

## 遗留 / 升级建议

- **MathJax 字体不全**：`output/chtml/fonts/woff-v2/` 仅 6 个 woff，缺 `MathJax_Size2-Regular.woff` 等；nginx 对缺失文件回退首页（200 HTML），浏览器字体解析失败后回退渲染。如需完整公式字形，补齐 MathJax 3.2.0 字体目录。
- **Markdown XSS 闭环（Phase B，2026-11-17 已完成；Phase F 扩展至 contest）**：服务端 `include/bbcode.php` 的 `bbcode_to_html()` 先剥离 `[md]…[/md]` 块并 `htmlspecialchars` 转义缓冲区（不再经上下文盲的 `RemoveXSS`，避免其搅乱导致 md 识别失败而原始落 DOM），其余部分维持 `RemoveXSS`+bbcode；客户端统一 `.text()` 取源码 → marked/markdown-it → `DOMPurify.sanitize`。保留 marked 引擎（markdown-it 默认 `html:false` 会破坏题面 HTML 排版）。**Phase F**：contest description 三处赋值（contest-check/conteststatistics/status）改走 `bbcode_to_html()`，conteststatistics 补客户端 md 渲染，闭合 contest 描述的 stored-XSS 面。
- **前台单框架收敛（Phase C-front，2026-11-17 已完成）**：移除 `style.css` 的 bootstrap `@import`；前台 Bootstrap 组件类替换为 Semantic 等价（btn→ui button、table→ui celled/striped/selectable table、container→ui container、text-center→center aligned、label→ui label、index 分页→ui pagination menu、glyphicon→Semantic icon），row/column 布局类移除（原仅 BS 负 margin，视觉不变）。**后台保留 Bootstrap 独立外壳**（admin-header 显式引入 bootstrap.min.css），不强求全站同一套。
- **补差层 Semantic 化（Phase D，2026-11-17 已完成）**：删除 compat.css；legacy-input→Semantic `ui form` 表单样式（filter 表单本为 `ui mini form`）；legacy-progress→`ui tiny green/red progress`（去掉 -20px margin hack，label 不再与行重叠）；BS 色名变量改 Semantic 色（`const.inc.php` 的 `$color_theme`/`$judge_color`、submitpage `resultClass`、my_func Y/N 徽章、pages/problem 与 pages/submission 的 label 发射点），admin 的 BS label 保留。前台零 Bootstrap 痕迹。
- KaTeX 若将来重新启用，需先对齐 CSS/JS 版本（原 0.12.0 / 0.13.13 不匹配）。