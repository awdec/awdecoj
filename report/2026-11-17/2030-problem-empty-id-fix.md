# 题目页空 id 渲染成空壳页面（"0："）修复

## 任务目标

排查并修复：访问 `http://127.0.0.1/pages/problem/problem.php?id=`（id 为空）时，管理员会看到一个标题为 `0：`、内容全空的题目页面，而不是错误提示。

## 根因分析

`src/web/pages/problem/problem.php` 中的三点叠加：

1. `if (isset($_GET['id']))`（第 25 行）——`?id=` 的值为空串但键存在，`isset()` 为真，因此进入练习模式分支而不是第 107 行的"无参数"错误分支。
2. `intval("")` = 0，SQL 按 `problem_id=0` 查询，库中无此题（自增从 1 开始），`count($result) != 1` 成立。
3. 原第 138 行 `if (!(administrator || problem_editor)) { require theme/error.php; exit; }`——错误分支只对非管理员中断。管理员穿透到第 178 行 `require theme/problem/problem.php`，此时 `$row` 从未赋值，模板第 43-44 行 `$pr_flag` 分支执行 `echo "$id"."：".$row['title']`，输出 `0：` 与一片空白。

附带确认：本站点没有任何 HTTP 404 语义。`theme/error.php` 只输出内容不设状态码，全站唯一的 `404 Not Found` 头在 `theme/problem/problem.php` 的 PDF 题面分支；nginx 未配 `error_page`，`try_files` 把未知路径兜到 `index.php`，`src/web/404.html` 实为无引用的死文件。

## 所做改动

仅改 `src/web/pages/problem/problem.php`（已同步到运行实例 `/home/judge/src/web/`）：

- 第 27 行后新增入口校验：`$id <= 0` 直接输出 `$MSG_NO_SUCH_PROBLEM` 错误页并 `exit`。覆盖 `?id=`、`?id=0`、`?id=-1`、`?id=abc` 等所有非正整数输入。
- 第 138-141 行：去掉管理员/题目编辑的穿透豁免，改为无条件 `require theme/error.php; exit(0)`。题目行不存在时任何人都不会再渲染空题面。

未改动判题与权限模型；未触碰 `theme/` 模板。

## 验证方式与结果

- `php -l src/web/pages/problem/problem.php` → 无语法错误。
- `git diff` 复核：本文件的改动仅上述两处 hunk（其余 hunk 是此前目录重组遗留的未提交 require 路径调整，非本次引入）。
- HTTP 矩阵（匿名，`curl`）：

  | 请求 | 状态码 | 结果 |
  | --- | --- | --- |
  | `?id=` | 200 | "题目当前不可用"错误块，无空题面 |
  | `?id=abc` / `?id=-1` / `?id=0` / `?id=99999999` | 200 | 同上 |
  | `?id=1001`（回归） | 200 | `h1 = 1001：A+B 测试`，`title = P1001 - A+B 测试` |
  | `?id=1002`（回归） | 200 | `1002：A+B SPJ 测试` |
  | `?cid=1000&pid=0`（比赛分支回归） | 200 | `问题 A: A+B 测试`，比赛分支未受影响 |
  | `?cid=999999&pid=0` | 200 | 错误页 |

  注：匿名 `?id=1` 也返回"题目当前不可用"，属既有数据状态（题 1 不可公开练习），与本次改动无关——该路径改前改后对非管理员完全一致。

## 遗留问题与后续建议

1. **管理员路径未经端到端验证**。本机 `db_info.inc.php` 权限为 `0640 www-data`，PHP CLI 读不到数据库凭据，无法在命令行模拟管理员会话；上面的矩阵是匿名视角。请在已登录管理员的浏览器里刷新 `?id=`，确认现在显示错误页而非 `0：`。
2. **HTTP 语义仍缺失**（即上次讨论的方案 2，未做）。"不存在"与"无权限/比赛中"都返回 200，对爬虫与监控不友好，需要区分状态码并逐页落实。
3. **同类隐患未清扫**：`pages/problem/problemstatus.php:21-22`、`pages/submission/showsource.php:10-16` 等仍是 `isset` + `intval` 模式；本次按约定只改题目页，未扩大范围。
4. `problem.php:96` 在 `contest_problem` 的 `num` 匹配不到题目时会对空结果取 `$result[0]['problem_id']`，产生一条 PHP 告警（页面本身已在第 113 行正确中断）。
5. nginx 无 `error_page`，`src/web/404.html` 无人引用；若后续做方案 2，可一并按需接线或删除。
