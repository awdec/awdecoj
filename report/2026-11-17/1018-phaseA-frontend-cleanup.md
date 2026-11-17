# Phase A：前端死资产清理与减负（依 0936 建议 + 0952 纠正）

日期：2026-11-17 10:18
依据：`report/2026-11-17/frontend-stack-recommendations.md`（0936）+ `0952-frontend-stack-recommendations-corrections.md`（纠正）。
范围：用户批准**仅 Phase A**（安全清理与减负）；Phase B（markdown 消毒）与 Phase C（框架收敛/初始化入口）**未做**。

## 〇、两个前置新发现（影响做法）

1. **前台不调用 Bootstrap JS**：`theme/*.php` 仅全局加载 bootstrap.min.js 但无任何 bootstrap jQuery 插件调用（交互全靠 Semantic UI），后台也不依赖 `theme/js.php`。故从前台全局移除 bootstrap.min.js 安全；Bootstrap **CSS** 保留（`.progress`/`.pagination`/`.btn` 在用）。
2. **P0 安全项实质是补 HTML 消毒**：problem/contest 用 `marked.parse(.html())` 透传原始 HTML 且 marked 0.7.0 不 sanitize；直接换 markdown-it（默认 `html:false`）会转义题面 HTML 破坏排版。故消毒（DOMPurify）归入 Phase B，本次不做。

## 一、所做改动

### 删除死资产（17 个文件，删前备份 `/tmp/phaseA-dead-assets-backup-20261117.tar.gz`）
- `theme/js/bootstrap.min.js`(v4.5.0 死副本)
- 顶层 `theme/semantic.min.css`、`theme/tex-chtml.js`、`theme/katex.min.css`（死副本）
- `theme/js/{jsmind,jsmind.draggable,luogu,markdown,marked.esm,utility}.js`、`theme/js/MathJax.js`(注释残留)
- KaTeX JS 套：`theme/js/katex.min.js`、`js/auto-render.min.js`、`css/auto-render.min.js`、`css/katex.js`
- 死加载 CSS 文件：`theme/css/morris.min.css`、`theme/css/katex.min.css`

### 移除死的全局加载 / 改按页
- `theme/css.php`：去掉 `katex.min.css`、`morris.min.css` 全站 `<link>`。
- `theme/js.php`：去掉 `bootstrap.min.js` 全站 `<script>`（前台无调用）。
- `theme/footer.php`：去掉 `Chart.min.js` 全站 `<script>`；改在 `theme/problemstatus.php` 按页引入（唯一消费者）。

### 清理噪音
- `theme/js.php`：删除 QQ 群二维码 ASCII `console.log`。
- `theme/submitpage.php`：删除过期 `time() < strtotime('2025-3-31')` 哪吒壁纸外链分支。

### 保留不动（纠正报告判定在用）
- `theme/css/Chart.min.js`（改按页）、`vendor/vue/vue2.min.js`（langmask 在用）、`theme/bootstrap-theme.min.css`（menu2 在用）、Bootstrap CSS、`ace/`/`bootstrap/`/`kindeditor/`/`highlight/`/`mergely/` 第三方目录。

### 文档
- `report/2026-11-17/frontend-motion-optimization-plan.md`：25 处 `template/syzoj`→`theme` + 目录树块更新。
- `src/web/lang/*.php`（7 文件）：14 处 `// template/…` 注释→`// theme/…`。
- 新增 `docs/frontend-deps.md`：在用库版本/文件/引入位置清单 + 已移除清单 + 遗留/升级建议。

## 二、验证方式与结果

- `php -l`：改动的 `theme/{css,js,footer,problemstatus,submitpage}.php` 与 7 个 lang 文件全部通过。
- 残留引用检查：grep 已删文件名于 `src/web/**/*.php` 为空，无悬空引用。
- 同步实例（rsync --delete，保留 `db_info.inc.php`）后浏览器回归，**全程无控制台错误、无 404**：
  - `problemstatus.php?id=1001`：饼图正常渲染；`Chart` 按页加载=true；bootstrap.min.js / katex.min.css 全站加载=false。
  - `problem.php?id=1001`：marked / MathJax / Semantic 均可用；bootstrap.min.js 不再加载。
  - `submitpage.php?id=1001`（登录态）：ACE 编辑器正常（`.ace_editor` 存在）；无 `nz.gif` 请求。
  - `admin/menu2.php`（admin）：bootstrap.min.js / bootstrap-theme.min.css / jquery 正常加载，modal 插件在。
  - `admin/langmask.html`：Vue 2.7.16 正常加载。
  - 首页：bootstrap.min.css / semantic.min.css 正常，Chart 不再全站加载，`responseStatus>=400` 资源为空。

## 三、遗留问题 / 后续建议

- **Phase B（待批准）**：problem/contest 的 `.html()` markdown 路径加 DOMPurify 消毒；是否统一 markdown-it 另行评估（注意 `html:false` 会破坏题面 HTML）。
- **Phase C（暂缓）**：Bootstrap CSS→Semantic 收敛、`initPage()`/PJAX/`?spa` 契约、内联外置。
- **MathJax 字体不全**（既有）：`output/chtml/fonts/woff-v2/` 缺 Size2 等，nginx 回退首页致字体回退渲染；如需完整字形补齐 3.2.0 字体。
- KaTeX 删除后 `theme/css/fonts/`、`theme/fonts/` 内 KaTeX 字体文件成为无引用残留（共享字体目录，未动），可后续收敛。
- `html5shiv/respond` IE8 shim 仍在 3 页，现代浏览器无意义，可后续清理。
- 备份 `/tmp/phaseA-dead-assets-backup-20261117.tar.gz` 确认无误后可清理。