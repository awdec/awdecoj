# 语言掩码机制分析与统一方案（暂缓执行）

## 任务目标

解释 OJ_LANGMASK 机制；评估"全局与比赛统一只接受 C/C++/Java/Python"的可行性。只读分析，用户决定**先保留**，未改任何代码。

## 分析结论

1. `OJ_LANGMASK=33554356` 为禁用位掩码（置 1=禁用），默认恰只放行 C(0)/C++(1)/Java(3)/Python(6)，无需修改即满足用户意图。
2. 建赛 UI 已受全局掩码约束（contest_add.php:178 跳过禁用位），新建比赛只能勾选这 4 种语言。
3. **发现执行漏洞**：api/submit.php:119 比赛提交直接用 `contest.langmask`，不叠加全局掩码；db.sql:20 该字段默认 0（全放行）。掩码为 0 的比赛（旧数据/脚本建赛）可被绕过前端提交任意语言。
4. 关联小边界：language=25（UnknownLanguage）可越过 api/submit.php:165 的 `> count()` 判断入库（判题端必失败，无安全危害）。

## 已提出但暂缓的方案

- api/submit.php:119 改 `$langmask = $row['langmask'] | $OJ_LANGMASK;`（全局掩码作下限，一行根治）。
- api/submit.php:165 `>` 改 `>=`（堵 25 号边界）。
- 可选存量数据归一：`UPDATE contest SET langmask = langmask | 33554356`（有第一条后非必需）。

## 用户决定

2026-11-17：先保留，不执行。已记入项目备忘 project-config-cleanup.md，后续会话未经新批准不得实施。

## 验证

仅只读代码核查（contest_add.php、api/submit.php、db.sql、const.inc.php），未改动文件，无需语法检查。