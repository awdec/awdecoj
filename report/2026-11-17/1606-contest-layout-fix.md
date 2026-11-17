# contest.php 同类布局问题检查与修复

时间：2026-11-17 16:06
任务：检查 contest.php 是否存在与 problem.php / problemset.php 同类的布局问题，确认后修复。

## 检查结论（浏览器截图确认，实例既有比赛 cid=1000 用于验证）

contest.php 按参数加载两个模板，**两处均存在同类问题**：

1. **详情页 `theme/contest.php`（?cid=）**：`ui grid` 的三个子 div（按钮行、信息与公告卡片、题目表）全为裸 div，flex 横排挤压——截图显示公告卡与题目表被压成左右半宽、按钮行挤在上方。与 problem.php 同根因（Semantic column 类缺失）。
2. **列表页 `theme/contestset.php`（无 cid）**：搜索行与 problemset 修复前同族——裸 div 包裹嵌套 seven/nine column（宽度类失效）、`ui search` 固定 28px 高 + `margin-top:-5.3px` hack；且「我的作业比赛/所有作业比赛」按钮被塞在 `ui left icon input` 容器内部（成为 input 的 flex 子项，错位溢出于输入框外）。

## 改动

- `src/web/theme/contest.php`：三个 grid 子 div 加 `sixteen wide column`（按钮行/公告/题目表各占整行）。
- `src/web/theme/contestset.php`：搜索行重构为 flex 横排（`flex-wrap:wrap; gap:8px; align-items:center`）；keyword 表单为 flex 项（`flex:1 1 200px; min-width:0; max-width:320px`，min-width:0 理由同 problemset 报告）；按钮移出 input 容器成为独立 flex 项；删除死 search 外壳与固定高/负 margin；保留 `method=post action=contest.php`（keyword 仅走 POST，pages/contest/contest.php:6 确认）与 my/all 条件分支。
- **顺带修复（同文件相邻缺陷，非布局类）**：`theme/contest.php:157` 倒计时分支 `Math.floor(time_left/60))+` 多一个右括号，触发时（`$OJ_CONTEST_LIMIT_KEYWORD` 命中）整段内联 script SyntaxError，时钟与 markdown 渲染全部失效。删除多余括号。

## 验证方式与结果

- `php -l` 两文件通过；`rsync -a --no-owner --no-group --inplace` 同步实例（属主保持 www-data）。
- 详情页截图：按钮行整行（左按钮组+右状态组）、公告卡整行、题目表整行，纵向堆叠无挤压；控制台零 error/warn（progress/clock 脚本正常）。
- 列表页截图：搜索框与按钮单行垂直居中对齐，无溢出。
- 功能实测：POST `keyword=测试` 命中 1000；`keyword=不存在zzz` 0 行无报错；`?my` 视图显示 admin 的比赛且按钮切换为「所有作业比赛」；全量视图按钮 href 正确。
- 倒计时 JS：剥离 PHP 标签并代入 time_left 后 `node --check` 通过（修复前该片段括号不平衡）。

## 遗留问题与后续建议

- 倒计时分支的运行时行为未实测（需进行中的比赛且命中限制关键词）；语法已校验，逻辑未动。
- 上轮提及的 `theme/problemstatus.php`、`theme/userinfo.php` 疑似同类裸 div grid 问题仍未检查（本次范围外）。
- 比赛管理仍无删除/停用界面（既有缺口）；本次未创建任何临时比赛，无清理需求。