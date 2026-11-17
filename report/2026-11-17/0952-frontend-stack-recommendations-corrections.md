# 对《frontend-stack-recommendations.md》的核实与纠正

日期：2026-11-17 09:52
性质：只读核实 + 纠正结论，**未改动任何源代码**；仅新增本报告。
对象：`report/2026-11-17/frontend-stack-recommendations.md`（写于 09:36）。
基线：当前 `src/web/`（已完成 `template/syzoj`+`template/bs3` → `theme/` 合并、且文档已同步后的状态）。

---

## 〇、总体判定

被核实报告的**战略方向正确**（不重写、不上 Vue/React/Vite、"安全>一致性>减负>结构>增强"），**事实清单大部分准确**，但存在：

- **2 处硬错误**（把在用资源判为死资源，照做会弄坏功能）；
- **1 处误导**（把有引用资源列为可删）；
- **2 处小误**（KaTeX 版本、lang 注释计数）；
- **1 节已过期**（文档同步相关，因本报告作者于 09:44 已完成该工作）。

**结论：可采纳其战略与 P0，但执行 P1 前必须先修正下列死资产判定。**

---

## 一、硬错误（照做会出事故）

### 1. Chart.min.js 不是死加载 —— 会弄坏单题统计饼图

- 原报告 §1.3 称 "`theme/css/Chart.min.js` 全站加载，但全项目无 `new Chart(...)` 绑定（死加载）"；§2 P1#5 据此建议"立即移除 `footer.php` 全站的 Chart.min.js"。
- **事实**：[theme/problemstatus.php:103](../../src/web/theme/problemstatus.php) 有 `var pie = new Chart(document.getElementById('pie_chart').getContext('2d'), {... type:'pie' ...})`；该页 [problemstatus.php:181](../../src/web/theme/problemstatus.php) `include("theme/footer.php")`，而 Chart.min.js 正由 [footer.php:4](../../src/web/theme/footer.php) 加载。
- **后果**：按原建议移除 footer 的 Chart.min.js，单题统计页饼图立即失效。
- **纠正**：Chart.min.js 为**在用资源**。若要减负，应改为"按页加载"——仅 problemstatus.php 引入，而非从全站删除后不管。

### 2. vendor/vue/vue2.min.js 并非"未接入任何页面"

- 原报告 §1.3 称 "`vendor/vue/vue2.min.js` 未接入任何页面，属半吊子现代化痕迹"。
- **事实**：[admin/langmask.html:7](../../src/web/admin/langmask.html) `<script src="../vendor/vue/vue2.min.js"></script>`，后台语言掩码工具页实际加载它；且该工具页由 [admin/help.php:20](../../src/web/admin/help.php) 的 "Langmask Calculator" 按钮链接入口，是可达的在用后台工具，并非孤儿文件。
- **纠正**：vue2 为**在用资源**（后台工具页），不是死资源；不应按"未接入"清理。是否保留该工具页属产品决策，与"死资产清理"是两回事。

---

## 二、误导（有引用却被列为可删）

### 3. theme/bootstrap-theme.min.css 有引用，不能删

- 原报告 §2 P1#4 将 `theme/bootstrap-theme.min.css` 列入删除清单，括注"若无引用"。
- **事实**：[admin/menu2.php:13](../../src/web/admin/menu2.php) `<link ... href="...theme/bootstrap-theme.min.css">`，后台菜单实际加载。
- **纠正**：该文件**有引用**，删除会破坏后台样式。原报告括注虽留了余地，但把它放进删除清单本身具有误导性；应明确排除。

---

## 三、小误

### 4. KaTeX 版本与 CSS/JS 不匹配

- 原报告 §2 P2#10 写 "KaTeX 0.13 → 0.16.x"。
- **事实**：`theme/js/katex.min.js` = **0.13.13**，但 `theme/css/katex.min.css` = **0.12.0** —— CSS 与 JS 版本**不匹配**，原报告未指出。
- **纠正**：版本表述应为"JS 0.13.13 / CSS 0.12.0（不匹配）"。鉴于 KaTeX JS 本就无 PHP 引用（见下），更合理的动作是整套清除而非升级。

### 5. lang 旧路径注释计数

- 原报告 §1.1 称 "lang/*.php 里还有 8 处注释残留"。
- **事实**：7 个语言文件（cn/cnt/en/fa/ko/th/ug）各 2 处，共 **14 处** `// template/../…` 注释。
- **纠正**：计数为 14；均为注释，无功能影响，可清理但非紧急。

---

## 四、已过期的一节（文档同步）

原报告 §1.1"文档没跟上、文档同步是当下第一件该做的事"、§2 P0#2、§五"上次重构未留下工作报告，建议补记"——**这些在 09:36 当时成立，但现已完成**：

- `AGENTS.md`（34、65 行）、`docs/web-php-files.md`（37 行）、`docs/technology-architecture.md`（23 行）已于 09:44 同步为 `theme/` 单主题表述。
- 目录变更工作报告已补：`report/2026-11-17/0944-theme-consolidation.md`。
- `docs/web-directory-reorganization.md` 已加注模板合并完成。

**仍然有效**的两点（原报告说得对，尚未处理）：

- `report/2026-11-17/frontend-motion-optimization-plan.md` 仍有 **21 处** `template/syzoj` 路径，实施前需整体替换为 `theme/`。
- `lang/*.php` 的 14 处旧路径注释仍在。

---

## 五、经核实无误、可继续采纳的结论

- **Bootstrap 实为 3.x**：`theme/bootstrap.min.css`=v3.3.0（style.css:1 `@import` 全站）、`theme/bootstrap.min.js`=v3.4.1（js.php:24 全站）、`theme/js/bootstrap.min.js`=v4.5.0 无引用死文件。纠正旧盘点"4.5.0"正确。
- **双 UI 框架并存**（Bootstrap 3 + Semantic UI 2.4.2，css.php:20 加载）属实，为最大结构负担；"冻结 Bootstrap、以 Semantic 为唯一前台框架"方向成立。
- **marked 0.7.0 用于 5 页**（problem/contest/viewnews/ceinfo/reinfo），markdown-it 14.1.0 已在且 problem.php:325 有分支——"迁移做了一半"属实；P0 统一 markdown-it + XSS 策略合理且是唯一带安全属性项。
- 顶层 `tex-chtml.js`/`katex.min.css`/`semantic.min.css` 为死副本；实际加载 `js/tex-chtml.js`（problem/viewnews/reinfo 三页）。
- **KaTeX JS 整套无 PHP 引用**但 `css/katex.min.css` 全站加载（css.php:21）；公式实际渲染者为 MathJax 3。"二选一、清 KaTeX 残留"成立。
- `morris.min.css` 全站加载（css.php:22）无对应 JS；jsmind/luogu/markdown.js/marked.esm.js/utility.js 无引用；`js/MathJax.js` 仅出现在 js.php 的 HTML 注释中（等效死文件）；utility.js 为 Node 脚本。均核实无误。
- html5shiv/respond 仅 lostpassword/lostpassword2/contestrank-team 三页；js.php 跑马灯+QQ 二维码 console.log；submitpage.php:21 过期 `2025-3-31` 营销；header.php:125 `?spa` 跳外壳而 footer 无条件输出 `</body></html>`；后台走独立 admin-header/menu2。均核实无误。
- `pages/`、`api/`、`admin/`、`index.php`、`deploy.sh` 已同步 theme 路径，核实无误。

---

## 六、执行建议（修正后的 P1 死资产清单）

可安全删除（确认无引用）：`theme/js/bootstrap.min.js`(v4.5.0)、顶层 `theme/semantic.min.css`、顶层 `theme/tex-chtml.js`、顶层 `theme/katex.min.css`、`theme/js/{jsmind,jsmind.draggable,luogu,markdown,marked.esm,utility}.js`、`theme/js/MathJax.js`（注释残留）、整套 KaTeX JS（`js/katex.min.js`、`js/auto-render.min.js`、`css/auto-render.min.js`、`css/katex.js`）。

**不得删除 / 需改按页加载**：`theme/css/Chart.min.js`（problemstatus 在用，改按页）、`vendor/vue/vue2.min.js`（langmask 在用）、`theme/bootstrap-theme.min.css`（menu2 在用）。

删除前仍按 AGENTS.md 与整理方案提醒，在部署实例复核无动态拼接路径加载；逐页 `php -l` + 浏览器回归（尤其 problemstatus 饼图、后台菜单、langmask 工具）。

---

## 七、工作报告（按 AGENTS.md 要求）

- **任务目标**：核实 `frontend-stack-recommendations.md` 结论是否正确，产出纠正报告。
- **所做改动**：**未修改任何源代码、配置或数据**；仅新增本报告。
- **核查方式**：Read / Grep / `head -c` / `sed -n` 只读操作；比对库版本头、逐条 grep 引用关系（marked/tex-chtml/Chart/katex/vue/bootstrap-theme/morris/shim/死 JS）、确认 `new Chart` 与 vue 的实际加载点、核对 docs/AGENTS 现状与 motion-plan 路径计数。
- **验证结果**：确认 2 处硬错误（Chart、vue）、1 处误导（bootstrap-theme）、2 处小误（KaTeX 版本、注释计数）、1 节过期（文档同步）；其余战略与事实结论核实无误。
- **遗留问题 / 后续建议**：是否按修正后清单执行 P1 清理、是否更新 motion-plan 路径与 lang 注释，待用户确认；KaTeX CSS/JS 版本不匹配若保留 KaTeX 需先对齐版本。