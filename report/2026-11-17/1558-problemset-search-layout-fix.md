# problemset.php 四个搜索框布局修复

时间：2026-11-17 15:58
任务：检查并修复 problemset.php 页面四个搜索框（题目编号/标题/算法/来源）的布局问题。

## 现象（浏览器截图确认）

四个搜索框竖排堆叠、相互重叠（首框甚至顶到卡片上边缘），「显示分类标签」开关挤在首框右侧；预期应为横排一行、开关居右。

## 根因

`theme/problemset.php` 搜索行 markup 多重问题叠加：

1. 每个搜索框各自包在块级 `<form>` 中，form 独占一行 → 竖排；框内 `ui search` 用 `float:left` 无法跨 form 横排；
2. `ui search` 固定 `height:28px` + `margin-top:-5.3px` 负 margin hack → 行重叠；
3. 外层 `ui grid` 的直接子元素是裸 div，`seven wide column`/`nine wide column` 嵌套其内不匹配 Semantic 的直接子选择器，宽度类完全失效；
4. 后两个框用 `ui icon input`（图标居右）、前两个 `ui left icon input`（居左），图标位置不统一；
5. `ui search` 外壳与 `.results`  div 为死markup：全站无任何 JS 绑定 Semantic search 模块（grep 确认），输入框实为普通 GET 表单字段。

## 改动（仅 `src/web/theme/problemset.php`）

- 搜索行重构为单条 flex 横排容器：`display:flex; flex-wrap:wrap; gap:8px; align-items:center`，窄屏自动换行；
- 四个 form 为 flex 项：`flex:1 1 100px; min-width:0; max-width:200px`（**min-width:0 关键**：flex 子项默认 min-width:auto 会被 input 固有宽度≈200px 顶起，导致 4 框+开关≈979px 超出容器必然换行）；
- 删除 float/固定高度/负 margin hack 与失效的 grid/column 嵌套、死 search 外壳；统一 `ui left icon input`；
- 开关 `#show_tag` 保留全部原有 script/localStorage 逻辑，加 `margin-left:auto` 居右；
- 各表单 action/name/value 回填逻辑原样保留。

## 验证方式与结果

- `php -l` 通过；`rsync -a --no-owner --no-group --inplace` 同步实例（属主保持 www-data）。
- 浏览器截图：826px 视口下四框+开关单行等距排列、无重叠、图标统一居左（修复前竖排重叠截图留存 /tmp/ojtest/problemset_before.png）。
- 功能实测：
  - 标题框提交 `?title=SPJ` → 仅 1002，输入值回填 ✓；
  - 编号框 action=problem.php，`?id=1001` 200 ✓；
  - `?source=模拟`、`?algorithm=DP` → 0 数据行无报错，值回填 ✓；
  - 开关点击 → localStorage=0、注入 `width:0` 隐藏规则；再点恢复 =1 ✓；
  - 控制台零 error/warn。
- 说明：自动化浏览器 press_key Enter 未触发隐式提交（按键派发环境问题）；已用 form.requestSubmit() 与 curl 验证提交链路通畅，且单 input 无 submit 按钮的 GET 表单按 HTML 规范必然隐式提交、全站无键盘拦截 JS，真实浏览器回车不受影响。

## 遗留问题与后续建议

- 极窄视口（<约 600px）下 flex-wrap 会换行为多行，属预期响应式行为。
- 上轮报告提及的 `theme/contest.php`、`problemstatus.php`、`userinfo.php` 疑似同类裸 div grid 问题仍未处理（本次范围外）。