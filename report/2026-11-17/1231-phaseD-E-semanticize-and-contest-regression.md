# Phase D + E：补差层 Semantic 化（删除 compat.css）+ 比赛 fixture 回归 contest

日期：2026-11-17 12:31
范围：用户指示"先做第 1 条（compat 遗留组件 Semantic 化），再做第 3 条（补比赛回归 contest），第 2 条（Fomantic-UI）后面做"。
前置：Phase A(1018)/B(1036)/C-front(1157) 已完成。

## 一、Phase D：compat.css 遗留组件 Semantic 化并删除补差层

### 改动
- **legacy-input → Semantic 表单样式**：filter 表单本为 `ui mini form`（status/conteststatus 的 id=simform），modifypage/registerpage 为 `ui form`；Semantic 样式 `.ui.form input/select`，故直接移除 `legacy-input` 类与漏网的转义 `class=\"form-control\"`（status:59、conteststatus:58），由 Semantic 接管。
- **legacy-progress → `ui tiny green/red progress`**：problemset 通过率条改 Semantic progress（bar 内联 width + label），**去掉 `margin-bottom:-20px` hack**；实测 label 不再与表格行重叠（progBottom < tdBottom），绿(33,186,69)/红(219,40,40)正确。
- **BS 色名变量 → Semantic 色**（删 compat 的色名映射）：
  - `include/const.inc.php`：`$color_theme` → grey/blue/green/teal/orange/red；`$judge_color` → `ui label grey/teal/orange/green/red`（含修正原 `lable-gray` 拼写）。
  - `theme/submitpage.php` `resultClass`：warning/success/info/danger → orange/green/teal/red。
  - `include/my_func.inc.php` Y/N/? 徽章、`pages/problem/{portal,problemset,problem}.php`、`pages/submission/status.php` 相似度标签、`theme/js.php` source 标签：`label label-*` → `ui label <色>`。
  - 各处 `default` 回退 → `grey`。
- **删除 `theme/css/compat.css`** 与 `css.php` 的 compat 引用。前台零 Bootstrap 痕迹、零补差层。
- **admin 的 BS label 保留**（user_list/ajax 等，后台有 BS CSS），未动。

### 验证
- `php -l` 全过；同步实例。
- problemset：`ui tiny green/red progress` + `ui label green`，无 compat/legacy/bootstrap；浏览器几何校验 progress 不溢出行、label 20px 在条下。
- status / status?cid=1000：结果链接为 `ui label green/grey/orange/red/teal`，select 无 legacy-input/form-control，`ui pagination menu` 在。
- registerpage：`ui form`、无 legacy-input/compat。

## 二、Phase E：补测试比赛 fixture 并回归 contest 系

### fixture
- 插入进行中公开比赛 `contest_id=1000`「测试比赛」（start=NOW-1h、end=NOW+1h、private=0），description 含 `[md]`+表格+内联样式；`contest_problem` 映射 1001(num0)/1002(num1)。**保留作回归 fixture**。

### 回归结果（转换后的 markup 首次真正渲染）
- `contest.php?cid=1000`：`ui buttons` ×2 渲染。
- `conteststatistics.php?cid=1000`：`ui buttons`(inline-flex) + 5 个 `ui small primary button`(蓝 33,133,208) + `ui celled striped selectable table`（条纹交替底色实测）；无 bootstrap CSS、无控制台错误。
- `contestrank.php?cid=1000`：`center aligned` 就位、无 text-center/bootstrap。
- `conteststatus` 经 `status.php?cid=1000` 进入：`ui pagination menu` + Semantic 结果标签；无 legacy/form-control/bootstrap。
- 说明：根路径 `conteststatus.php` 本就无兼容壳（nginx 404，既有路由），实际入口为 `status.php?cid=`，非本次回归缺口。

## 三、新发现（未擅自修，待批准）

**contest description 原始 echo，无任何过滤**：`include/contest-check.php:30`、`theme/conteststatistics.php:49`、`pages/submission/status.php:47` 均 `$view_description = $row['description'];` 后由 `theme/contest.php:71` 等直接 echo——**不经 bbcode_to_html/RemoveXSS**，比公告（有 bbcode+RemoveXSS）更裸，属 stored-XSS 面（需 contest_creator 权限，中等severity）。亦因此 contest 的 `[md]` 客户端消毒闭环未被触发（无 .md div）。
**建议（Phase F，待批准）**：三处赋值改 `bbcode_to_html($row['description'])`（复用 Phase B 闭环：md 转义+客户端 DOMPurify，非 md 走 RemoveXSS），并确保引入 bbcode.php；随后用 fixture 1000 回归 contest md 渲染与消毒。

## 四、遗留
- 第 2 条 Fomantic-UI 升级：按用户指示后面做。
- contest description 过滤（Phase F）待批准。
- fixture contest 1000 保留；如不需可删（`DELETE FROM contest/contest_problem WHERE contest_id=1000`）。
- 内置浏览器视口间歇不可用，部分回归以 curl 结构 + evaluate 几何/样式校验代替截图。