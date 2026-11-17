# Phase C-front：前台单框架收敛（消除页内双 UI 框架叠加）

日期：2026-11-17 11:57
范围：用户批准"只修复前台同一页叠两套的问题，不强行全站保留一套"。即**前台页内单框架（Semantic UI）**，**后台保留 Bootstrap 独立外壳不动**。
前置：Phase A（1018）、Phase B（1036）已完成；框架选型结论见会话分析（前台 Semantic 原生 ~200 处 vs Bootstrap ~69 处；后台 Bootstrap 原生 ~391 处）。

## 〇、清点结论（实际面比预估大）

- 真正依赖 Bootstrap 的前台类：`row`/`column`（布局，仅 BS 负 margin 起作用）、`container`(3)、`form-control`(~10)、`table`/`table-hover`/`table-striped`(3)、`text-center`(2)、`btn`/`btn-*`/`btn-group`(~12)、`label label-*`(2)、`progress`/`progress-bar`(2)、index 的 `ul.pagination`(1)、`glyphicon`(1)。
- **pagination 大多已是 Semantic** `ui pagination menu`（problemset/contestset/conteststatus/problemstatus），仅 index 一处 BS。
- `well` 在 contestrank-team 自带 `<style>` 定义；`panel` 仅遗留 jQuery 选择器与皮肤 override，无前台 BS panel markup。二者不需处理。
- Semantic 2.4.2 具备 box-sizing/striped/center.aligned/pagination menu，可替代上述组件。

## 一、所做改动

### 类替换（theme/*.php）
- `btn btn-success`→`ui green button`；`btn btn-info`→`ui teal button`；`btn btn-primary btn-sm`→`ui small primary button`；`btn-group`→`ui buttons`；其余 `btn`→`ui button`；`<span class=btn id=result>`→`ui label`。
- `table table-hover`→`ui celled selectable table`；`table-hover table-striped`→`ui celled striped selectable table`。
- `container`→`ui container`；`text-center`→`center aligned`。
- `label label-<色名>`→`ui label <色名>`（色名 default/primary/success/info/warning/danger 由 compat.css 映射）。
- `row`/`column` 类移除（原仅 BS 负 margin，移除后保持现有堆叠布局，视觉不变）。
- index 分页 `ul.pagination` 重写为 Semantic `ui pagination menu`（镜像 problemset 结构）。
- js.php 提示 `glyphicon-plus`→Semantic `plus icon`。

### 项目自有补差层 `theme/css/compat.css`（新增，非第二框架）
- `legacy-input`（原 form-control 输入/下拉样式）。
- `legacy-progress`/`-bar`/`-success`/`-danger`/`-striped`（原 progress，文本在条内）。
- `.ui.label.{default,primary,success,info,warning,danger}` 色名映射。
- 由 `theme/css.php` 在 semantic 之后引入。

### 移除前台 Bootstrap
- `theme/css/style.css` 删除 `@import url('../bootstrap.min.css')`。前台不再加载 Bootstrap CSS/JS。

### 后台补回 Bootstrap（关键 catches）
- 后台原先经 `theme/css.php` 的 `@import` 间接获得 Bootstrap CSS；移除后后台会失样式。故在 `admin/admin-header.php` **显式** `<link ../theme/bootstrap.min.css>`，后台维持 Bootstrap 子系统不变。

### 文档
- `docs/frontend-deps.md`：Bootstrap CSS 改为"仅后台"、新增 compat.css 与 Phase C-front 说明。
- `docs/technology-architecture.md`：前端资源表述更新为前台单 Semantic + compat、后台 Bootstrap。

## 二、验证方式与结果

- `php -l`：全部改动 theme/*.php + css.php + admin-header.php 通过。
- 同步实例后验证：
  - **problemset**：浏览器确认 `bootstrap.min.css` 未加载、semantic+compat 加载、无 404；Semantic 分页 menu 正常；progress 初版用 Semantic `ui progress` 出现 label 与行重叠（-20px margin），**改回 compat legacy-progress** 后校验条高 20px、文本在条内、绿/红正确。
  - **index**：无 BS pagination、无 bootstrap.min.css、无 404/控制台错误（分页仅 >1 页时渲染，当前 1 条公告未触发）。
  - **submitpage**（登录态）：主提交为 Semantic primary、`#result` 为 ui label、ACE 正常、无 BS；被转换的 encoded/testrun/blockly 按钮属默认关闭功能未渲染。
  - **userinfo / status / contestrank**（curl 结构校验）：`ui celled selectable table`、`legacy-input`、`center aligned` 就位，无 BS 类、无 bootstrap.min.css。
  - **admin/menu2**：显式 bootstrap.min.css 已输出（后台样式恢复）。
- **验证限制**：内置浏览器视口中途不可用（screenshot/部分 navigate 失败），后半改用 curl 结构校验；**conteststatistics/contest 的按钮组因实例无比赛 fixture 未能走查**（markup 已转换）。

## 三、遗留 / 后续建议

- compat.css 内 legacy-input/legacy-progress/label 色名为过渡补差层，可后续逐步 Semantic 化（如 form-control→ui input/form、progress→ui progress 并去掉 -20px margin hack）。
- 后台仍 Bootstrap（有意保留）；若将来要全站单框架，需单独迁移后台 ~391 处，成本高、不推荐现在做。
- Semantic 2.4.2 维护性：可评估升级同源维护分支 Fomantic-UI（新增目录+改引用）。
- 无比赛 fixture，contest 系按钮组/统计表未能视觉走查；建议补一个测试比赛后回归。
- 前台 `row/column` 移除后为纯堆叠布局；若想要 Semantic 栅格双栏（如样例输入/输出并排）需另行设计，本次保持原观感。