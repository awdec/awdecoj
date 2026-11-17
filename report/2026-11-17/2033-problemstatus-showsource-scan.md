# problemstatus.php / showsource.php 参数校验扫描

## 任务目标

沿用上轮 `problem.php` 空 id 问题的排查思路，扫 `pages/problem/problemstatus.php` 与 `pages/submission/showsource.php` 的 `isset` + `intval` 模式，找出同类缺陷并给出修复范围。**本轮只分析，未改任何代码。**

## 关键前提：pdo_query 的失败契约

`include/pdo.php:50-64` 捕获 `PDOException` 后 **`return -1`**（整数），而不是抛异常或返回空数组。全仓库普遍按数组消费返回值（`count($result)`、`$result[0]`、`foreach`），因此任何 SQL 出错都会退化成 500 或静默 null。这是下面多个现象的共同根因，也是所有逐页防御都无法根治的那一层。

附带：`include/pdo.php:55-58` 在 SQL 失败且访问者是管理员时，会把完整 SQL 与 PDO 报错 `echo` 到页面里。管理员可见、匿名不可见，属上游既有设计，本轮不动。

## problemstatus.php

| # | 位置 | 现象 | 性质 |
| --- | --- | --- | --- |
| P1 | 第 21-22 行 | `?id=` / `?id=abc` → `$id=0`，全套统计查询照跑，渲染出一张全 0 的统计页（实测 HTTP 200，13137B） | 与上轮 problem.php 同类 |
| P2 | 第 21-22 行 + 第 122-124 行 | **无任何 id 参数 → HTTP 500**（实测响应 2 字节） | 崩溃 |
| P3 | 第 122 行 | `$sql = "... WHERE problem_id=$id AND ..."` 是全页唯一把 `$id` 裸拼进 SQL 的地方（其余均用 `?` 占位） | 当前被 `intval` 兜住，属定时炸弹 |
| P4 | 第 35 行 vs 第 123 行 | `$now` 只在 `if ($OJ_NOIP_KEYWORD)` 块内定义；该配置为空时第 123 行 `pdo_query($sql, $now, $now)` 绑定 null → 查询恒 0 行 → `$flag` 恒 true → 比赛进行中也不会把内存/时间/长度屏蔽成 `------` | 功能性失效 |
| P5 | 第 239 行 | `$source = $result[0][0]` 对不存在题目得到 null → 第 241 行 `LIKE '%%'` 匹配全表 → 推荐列表返回任意 10 题 | 数据错乱（轻） |
| P6 | 第 57-58、92-93 行 | GET 页面对 `problem` 表执行 `update ... set submit=?` / `set accepted=?` | 上游自刷新计数设计，爬虫 GET 即可触发写；`$id=0` 时写 0 行无实害，本轮不建议动 |

**P2 的确切链条**（已由 `/var/log/nginx/hustoj.error.log` 证实，今天 4 次）：

```
$id 未定义 → 第122行拼出 "... WHERE problem_id= AND ..." → MySQL 语法错误
→ PDOException → pdo_query 捕获后 return -1 → 第124行 count(-1)
→ TypeError: count(): Argument #1 ($value) must be of type Countable|array, int given
  in /home/judge/src/web/pages/problem/problemstatus.php:124
```

今日日志中 `problemstatus.php` 相关 fatal 计数：4。

## showsource.php

| # | 位置 | 现象 | 性质 |
| --- | --- | --- | --- |
| S1 | 第 10-16 行 | `!isset($_GET['id'])` 能挡住"无参数"，但 `?id=` 空串通过检查 → `$id=0` | 同类 |
| S2 | 第 19-28 行 | 空结果集上取 `$result[0]` → `null`，随后 `language/result/time/user_id/nick/memory/problem_id/contest_id` 九个字段全为 null，页面标题渲染成 `0 - 源代码`（实测 HTTP 200） | 空壳页面 |
| S3 | 第 96 行 | `$_SESSION[$OJ_NAME.'_user_id']` 未加 `isset` 直接读 → **每一次匿名访问**都产生一条未定义键告警 | 告警噪音 |
| S4 | 第 105、116 行 | "题目/提交不存在"与"存在但无权查看"返回同一页面、同一句硬编码英文 `I am sorry, You could not view this code!`（未走 `$MSG_*`，未本地化） | 语义与文案 |

**权限模型经核查是闭合的，本轮未发现源码泄露。** 判定不在页面里，而在模板 `theme/submission/showsource.php:25` 的 `if ($ok == true)`；`$ok` 仅在"本人提交 / source_browser / 管理员 / 有 `s<problem_id>` 权限"时置真，默认 false。我顺带查了同族的 `pages/submission/getsource.php:38`（直接 echo 源码的那个端点），同样有 `if ($ok == true)` 把关，无绕过。

结构债：`include/my_func.inc.php:202` 已有一个更严格的 `source_available($solution_id, $contest_id)`（空结果 `return false`、非本人 `return false`），但没有任何页面使用它；`showsource.php`、`showsource2.php`、`getsource.php` 各抄了一份近似但不完全一致的权限逻辑（例如只有 `showsource.php` 做 `problem_locked()` 比赛锁检查）。

## 同族文件顺带结论

- `pages/submission/showsource2.php`、`pages/submission/getsource.php`：与 `showsource.php` 同构（第 10 行 `!isset` + `$id=intval` + `$result[0]` 无保护），修复形态一致。
- `pages/submission/submitpage.php`：第 43-44 行同样只判 `isset`，但第 179 行 `if ($result == false)` 对不存在题目已 fail-closed 到 "No Such Problem!"（`array() == false` 成立），**本轮无需改**。
- `pages/submission/status.php` 等未在本轮范围内。

## 复现记录（本机 127.0.0.1 实例，匿名）

| 请求 | 状态码 | 体积 | 结果 |
| --- | --- | --- | --- |
| `problemstatus.php`（无 id） | **500** | 2B | 崩溃，见 P2 |
| `problemstatus.php?id=` | 200 | 13137B | 全 0 空统计页 |
| `problemstatus.php?id=999999` | 200 | 13142B | 同上 |
| `problemstatus.php?id=1001` | 200 | 13352B | 正常（回归基线） |
| `showsource.php?id=` | 200 | 9370B | 标题 `0 - 源代码`，正文拒绝查看 |
| `showsource.php?id=999999` | 200 | 9375B | 同上 |

所有响应 `leaks=0`：页面正文未出现 Warning/Fatal 文本（fpm 未开 display_errors），错误只进日志。

## 建议的修复范围（待批准）

- **方案 A（最小，与上轮同形）**：`problemstatus.php` 入口要求 id 存在且 `> 0`，否则出错误页；`showsource.php` / `showsource2.php` / `getsource.php` 把 `!isset` 收紧为"未设置或 `intval <= 0`"，并在查询结果为空时走 "无此提交" 错误页。约 4 文件 20 行。此方案同时消掉 P1、P2、P5、S1、S2。
- **方案 B（A + problemstatus 两处确定 bug）**：再把第 122 行改成 `?` 参数绑定（P3），并把 `$now = date('Y-m-d H:i', time());` 提到文件顶部（P4，与 `problem.php:15` 的写法对齐）。
- **方案 C（结构性，建议单独一轮）**：三处权限克隆收敛到 `source_available()`，并决定 `pdo_query` 失败契约是否从 `-1` 改为抛异常/返回空数组。这两项都会改变判题可见的行为，需要完整手工回归，不宜和参数校验混在一次改动里。

推荐 **方案 B**：A 只是把空壳页面换成错误页，B 才修掉那个真实存在的 500 和比赛屏蔽失效；C 另开。

## 遗留

- S3 的匿名告警、S4 的未本地化文案，属于本文件内的低优先项，可与 A/B 一并顺手处理，也可留到 C。
- `pdo_query` 返回 `-1` 的契约意味着 `count($result)` 在 SQL 出错时同样会 500（上轮修的 `problem.php:113` 也有这个形状，未动）。
