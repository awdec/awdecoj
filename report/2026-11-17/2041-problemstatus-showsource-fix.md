# problemstatus / showsource 参数校验修复（方案 B）

## 任务目标

承接 `2033-problemstatus-showsource-scan.md` 的扫描结论，按批准的**方案 B** 实施：A 档的入口校验收紧，加上 `problemstatus.php` 的两处确定性 bug（裸拼 SQL、`$now` 作用域）。方案 C（权限克隆收敛到 `source_available()`、`pdo_query` 的 `-1` 失败契约）本轮明确不做。

## 所做改动

### `src/web/pages/problem/problemstatus.php`

1. **入口校验 + 题目存在性检查**（原第 21-22 行）。`$id` 改为无条件赋值，非法或不存在的题目直接出错误页并 `exit`：

   ```php
   $id = isset($_GET['id']) ? intval($_GET['id']) : 0;
   $sql = "SELECT 1 FROM `problem` WHERE `problem_id`=?";
   if ($id <= 0 || empty(pdo_query($sql, $id))) {
       $view_errors = "<h2>$MSG_NO_SUCH_PROBLEM!</h2>";
       require("theme/error.php");
       exit(0);
   }
   ```

   一次覆盖 P1（空 id 渲染全 0 统计页）、P2（无 id → HTTP 500）、P5（`$source` 取到 null 后 `LIKE '%%'` 推荐任意 10 题）。存在性查询不过滤 `defunct`，管理员仍可查看停用题目的统计。

2. **`$now` 提到文件顶部**（P4）。原先只在 `if ($OJ_NOIP_KEYWORD)` 块内赋值，该配置为空时第 123 行绑定 null，导致比赛锁定判定恒为"未锁定"、内存/用时/长度不再屏蔽成 `------`。现改为在入口附近统一 `$now = date('Y-m-d H:i', time());`，并删掉 NOIP 块内的重复赋值（与 `problem.php:15` 的写法对齐）。

3. **裸拼 SQL 改参数绑定**（P3，原第 122-124 行），同时把 `count()` 换成 `empty()`：

   ```php
   $sql = "SELECT 1 FROM `contest_problem` WHERE `problem_id`=? AND ...";
   $rrs = pdo_query($sql, $id, $now, $now);
   $flag = empty($rrs);
   ```

   `empty()` 还额外抗住 `pdo_query` 失败返回 `-1` 的情形：`count(-1)` 是本轮 500 的直接死点，而 `empty(-1)` 为假 → `$flag=false` → 屏蔽统计，方向上是 fail-closed。

### `src/web/pages/submission/showsource.php`

4. 入口收紧为 `!isset($_GET['id']) || intval($_GET['id']) <= 0`（S1）。
5. 查询后新增空结果守卫，不存在的提交走 "No such code!" 错误页而不是渲染 `0 - 源代码` 空壳（S2）。副作用：现在"提交不存在"与"存在但无权查看"两种情况可区分（后者仍是模板 `$ok` 把关的那句提示）。

### `src/web/pages/submission/showsource2.php`、`getsource.php`

6. 只加入口收紧（同 4），**不加空结果守卫**。理由：这两个是 XHR 端点（分别由 `theme/submission/ceinfo.php:390` 的 `.load()` 和 `theme/submission/comparesource.php:33-34` 消费），空结果时 `$ok` 恒为 false，输出恰好是它们本来就会给的 `I am sorry, You could not view this code!` 片段/纯文本；改成错误页会把整张 HTML 页面塞进代码面板。

未改动：P6（GET 页 `update problem set submit/accepted`，上游自刷新计数设计）、S3（匿名会话读 `$_SESSION[...user_id]` 未判 isset）、S4 的未本地化文案、方案 C 全部。

## 验证方式与结果

- `php -l` 四个文件全部通过。
- 已同步到运行实例（`pkexec rsync --no-owner --no-group --inplace`，两次授权），`diff` 逐一确认四个文件与仓库一致，属主仍为 `www-data:www-data`。
- HTTP 矩阵（本机 127.0.0.1，匿名；每条带唯一 `&t=` 绕开 30 秒页面缓存）：

  | 请求 | 改前 | 改后 |
  | --- | --- | --- |
  | `problemstatus.php`（无 id） | **HTTP 500 / 2B** | HTTP 200，"题目当前不可用" |
  | `problemstatus.php?id=` / `0` / `abc` / `-1` | 200，全 0 空统计页（13137B） | 200，"题目当前不可用"（8494B） |
  | `problemstatus.php?id=999999` | 200，空统计页 + `LIKE '%%'` 任意推荐 | 200，"题目当前不可用" |
  | `problemstatus.php?id=1001`（回归） | 200 / 13352B | 200 / **13352B**，统计行 `1 / 1001(3) / 2220 KiB / 6 ms / C++ / 124 bytes` 逐格不变 |
  | `problemstatus.php?id=1001&page=1`（回归） | 200 | 200，同上 |
  | `showsource.php?id=` / `0` / `abc` | 200，标题 `0 - 源代码` 空壳 | 200，"No such code!" |
  | `showsource.php?id=99999999` | 200，标题 `99999999 - 源代码` 空壳 | 200，"No such code!" |
  | `showsource.php?id=1001`（回归） | 200，`1001 - 源代码` + 拒绝查看 | **完全一致** |
  | `showsource2.php?id=` / `getsource.php?id=` | 200 空壳片段 | 200，"No such code!" |
  | `showsource2.php?id=1001` / `?id=99999999` | 97-98B `I am sorry` 片段 | **一致**（片段端点未被破坏） |
  | `getsource.php?id=1001` / `?id=99999999` | `I am sorry` 纯文本 | **一致** |

- 测试窗口（20:39 之后）nginx 错误日志中**本轮新增 fatal：0**；上一轮确认存在的 4 次 `problemstatus.php:124` fatal 之后未再出现。
- 权限侧未回退：`showsource` 系列仍由 `theme/submission/showsource.php:25` 与 `theme/submission/showsource2.php:2`、`pages/submission/getsource.php:38` 的 `$ok` 把关，匿名访问有效提交照旧拒绝。

## 遗留问题与后续建议

1. **P4 的正向效果未能实测**。修复"比赛进行中应屏蔽为 `------`"需要一道正在进行且引用该题的比赛；本机 fixture（比赛 1000）不满足条件，因此只验证到"查询正确绑定 + 页面输出逐字节不变"，没验证到屏蔽真的生效。要确认需在建一场进行中比赛的实例上看一次。
2. **`getsource.php` / `showsource2.php` 对"正数但不存在"的 id 仍会打 8-9 条 PHP 告警**（日志实证：`getsource.php on line 19..26`， Trying to access array offset on value of type null）。页面输出本身是对的。若要清掉，最省事的是在空结果处直接 `echo "I am sorry, You could not view this code!"; exit(0);`——对这两个片段端点而言输出逐字节不变，但没有获得本轮批准，未做。
3. S3（匿名会话未判 `isset`，每次匿名访问产生告警）、S4（`No such code!` / `I am sorry...` 硬编码英文未走 `$MSG_*`）按约定留待后续。
4. 方案 C 待议：三处 source 权限克隆 → `include/my_func.inc.php:202` 的 `source_available()`；`include/pdo.php:64` 的 `return -1` 契约（这是 P2 这类"一个参数问题升级成 500"的真正放大器，全仓库 `count($result)` / `$result[0]` 都暴露在同一形状下）。
5. 上一轮的管理员视角仍未端到端验证（`db_info.inc.php` 为 `0640 www-data`，CLI 无法模拟会话）。本轮改动不依赖权限分支，匿名矩阵已覆盖全部新路径。
