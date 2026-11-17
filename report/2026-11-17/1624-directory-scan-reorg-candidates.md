# 全目录扫描：除 admin 外还有哪些目录需要整理

- 日期：2026-11-17 16:24
- 性质：只读分析，未改动任何文件
- 背景：admin/ 已按功能域分子目录（1521 报告）。本次扫描整个仓库，评估其余目录的混乱程度并给出整理建议。

## 一、结论速览

| 优先级 | 目录 | 问题 | 风险 |
|--------|------|------|------|
| ★★★ | `src/web/theme/` | 34 个 PHP 模板平铺 + 静态资源散落根层 + css/ 内混放 JS/字体 + 死字体残留 | 中（纯 include 引用，无 URL 变化） |
| ★★ | `src/web/` 根层遗留文件 | SAE 时代零引用遗留：sae_app_wizard.xml、config.yaml、test.lst、service.html | 低 |
| ★★ | `src/web/bootstrap/` | BS 2.0.1 CSS 与 3.4.1 JS 混杂；js/、img/ 零引用 | 低-中 |
| ★ | `src/core/judge_client/getindocker.sh` | Docker 测试脚本，Docker 判题明确不在范围内 | 低 |
| — | pages/ api/ include/ static/ vendor/ lang/ image/ upload/ | 已按重组方案整理到位，无需动作 | — |

## 二、详细发现

### 2.1 theme/ —— 与 admin 整理前同病，最值得整理

**根层平铺（44 个文件）**：34 个 PHP 模板（problem/contest/status/userinfo/loginpage…）与 10 个静态资源（jquery.min.js、bootstrap.min.css、bootstrap.min.js、bootstrap-theme.min.css、clipboard.min.js、auto_refresh.js、mathjax.css、css.php、js.php 等）混在一起。

已验证：所有 theme/*.php 均通过 `require("theme/xxx.php")` 被 pages/ 引入，**没有任何直接以 theme/xxx.php 为 URL 的链接/表单/资源引用**。因此按功能域分子目录（如 problem/ contest/ submission/ user/ auth/ misc/ + 框架层 header/footer/css.php/js.php/error）只需全局替换 require 字符串，不改变浏览器 URL，风险低于 admin 重组。

**theme/css/ 内部混乱**：
- JS 误放：`Chart.min.js`（problemstatus 引用）、`semantic.min.js`（footer 引用）——应移入 js/ 并同步引用。
- 字体混放：6 个 Google Fonts ttf + icons.ttf/woff/woff2。其中 Exo.css/latin.css 引用同目录 ttf，FiraMono.css 引用 `../fonts/` 同名 ttf → theme/fonts/ 与 theme/css/ 存在同名重复（7cH1…、N0bX…、S6u… 系列），合并后各留一份。
- `css/fonts/`（9 个 KaTeX 字体）与 `theme/fonts/KaTeX_*`（约 24 个 eot）：全仓库零引用（KaTeX 已在 Phase A 移除，现用 MathJax v3 tex-chtml.js），**死文件候选**。
- `css/themes/default/`：semantic.min.css 内置主题资源，在用，保留。

**死文件候选（已 grep 验证零引用）**：
- `theme/mathjax.css`：MathJax v2 字体 CSS，js.php 中相关代码已是注释；现用 v3。
- `theme/css/latin-ext.css`：零引用。
- 上述 KaTeX 字体两批。
- 注意：`white.css`（$OJ_CSS 默认值）、`kawai.css`、`miku.css`、`dark.css` 等皮肤由 css.php 按 `$OJ_CSS` 动态加载，**不是死文件**，不得误删。

**其他**：
- admin 直接引用 theme 根层资源：admin-header.php:22/24（bootstrap.min.css、jquery.min.js）、menu2.php:14-18（bootstrap.min.js、jquery.min.js）、menu2.php（bootstrap-theme.min.css）。移动这些资源必须同步 admin 引用。
- `markdown-it.min.js` 与 `marked.min.js` 双引擎并存（problem.php 按 `$OJ_MARKDOWN` 切换），属配置功能而非混乱；是否收敛为单引擎另行决策。
- `theme/js/output/chtml/` 为 MathJax v3 动态字体输出目录，在用。

### 2.2 web 根层遗留文件（SAE 时代）

零引用（含 deploy/install/uninstall/docs 全查）：
- `sae_app_wizard.xml` —— SAE 应用向导配置。
- `config.yaml` —— SAE 部署配置（compress/handle 规则）。
- `test.lst` —— 旧测试列表，含已删除文件（export_contest_code.php 等）。
- `service.html` —— 静态服务页，零引用（service.php 是另一回事，api 在用）。

保留项：`saasinit.php` 仍被 theme/modifypage.php:52 表单引用；40+ 个根目录转发壳是 URL 兼容的刻意设计（见重组方案 §5.1），不是混乱，不动。

### 2.3 bootstrap/ —— 混合遗留

- `bootstrap/css/bootstrap.css`（BS 2.0.1）仍被 static/css/hoj.css 与 dark.css `@import`（admin 样式链）。
- `bootstrap/js/`（BS 3.4.1 + npm.js）、`bootstrap/img/`：**零引用，死目录候选**。admin 的 BS3 JS/CSS 实际来自 theme/ 根层。
- 建议：先删 js/、img/（验证后），css/ 保留至 admin 的 BS2 依赖解除。

### 2.4 第三方资源目录分散（可选，不建议现在动）

web 根下 ace/ kindeditor/ mergely/ highlight/ sqlite/ bootstrap/ 与 vendor/ 共 7 处第三方资源。重组方案明确保留原位（URL 稳定）；统一归并会改变大量资源 URL，收益低、回归成本高，维持现状。

### 2.5 已整洁、无需动作

- `pages/`（auth/problem/contest/submission/user/misc）、`api/`、`include/`（32 个纯 PHP 库 + QQWry.Dat）、`static/`、`vendor/`、`lang/`、`image/`：均已按 docs/web-directory-reorganization.md 落地。
- `upload/`：运行时数据，.gitignore 正确（仅 index.html 入库）。
- `src/core/`：结构清晰。唯一杂物 `judge_client/getindocker.sh`（Docker 测试脚本，自述"only for test"；Docker 判题不在项目范围）可删；`loggedcalls.sh` 是系统调用白名单维护辅助工具，建议保留。

### 2.6 文档滞后

docs/web-directory-reorganization.md 头部仍写"其余 pages/、vendor/、static/ 整理仍按本方案执行"，实际这三部分已完成，应更新为已完成状态；§4.7 同名资源清单中部分项（katex.min.css、semantic 重复等）已随 Phase A/theme 合并过时。

## 三、建议执行顺序（待批准后实施）

1. **theme 资源归位 + 死字体清理**（低风险）：JS 移出 css/、字体去重合并、删 KaTeX/mathjax.css/latin-ext.css 死文件；同步 css.php/footer/problemstatus/admin 引用；实例回归。
2. **根层 SAE 遗留删除**（低风险）：sae_app_wizard.xml、config.yaml、test.lst、service.html，删除前三重验证。
3. **theme PHP 按功能域分子目录**（中风险）：仿 admin 模式，全局替换 require 路径，不改 URL；实例逐页回归。
4. **bootstrap/ js、img 死目录清理**（低-中风险）：保留 css/ 至 admin BS2 依赖解除。
5. 同步更新 docs/web-directory-reorganization.md 与 docs/web-php-files.md。

## 四、验证方式

- 全部结论基于 grep 全仓库引用核查（排除第三方目录自身）+ 文件内容抽查；未运行实例验证（本次无改动）。
- 死文件判定标准：项目自有 PHP/CSS/JS/HTML/部署脚本/文档中零引用；动态加载（$OJ_CSS 皮肤）已单独排除误判。

## 五、遗留问题

- css/icons.ttf/woff/woff2 是否与 semantic themes/default/assets/fonts 重复，需核对 semantic.min.css 的 url() 后再定。
- markdown-it/marked 双引擎收敛、admin BS2→BS3 迁移为后续可选项。