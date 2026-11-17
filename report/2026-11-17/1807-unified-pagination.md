# 问题 / 比赛 / 状态 分页统一（底部 + 页号 + 二倍倍增跳页）

日期：2026-11-17 18:07

## 任务目标

统一问题列表、比赛列表、状态页三处的分页设计：
1. 分页控件统一放在页面**底部**；
2. 使用**页号跳转**；
3. 支持**页码差值二倍倍增跳转**（与当前页差值 ±1、±2、±4、±8）。

## 所做改动

**新增统一组件**
- `src/web/theme/pagination.php`（新）：底部居中分页条。候选页号 = 当前页 ±{1,2,4,8} 并收敛到 [1,总页数]、去重升序；含首页/末页图标、当前页高亮、"跳转到第 N 页"数字输入框（回车/按钮触发，JS 钳制边界）、"第 x / y 页"提示。调用前设 `$page`、`$view_total_page`、`$pagination_base`（以 `?` 或 `&` 结尾的 URL 前缀，组件拼 `page=N`，`htmlspecialchars`/`json_encode` 转义）。

**问题列表**
- `src/web/theme/problem/problemset.php`：删除顶部分页块；底部替换为统一组件（保留 `search/title/algorithm/source` 等 `$postfix` 筛选参数）；`list` 模式仍不显示分页。

**比赛列表**
- `src/web/theme/contest/contestset.php`：分页从顶部移到底部并换统一组件（保留 `?my`）。
- `src/web/pages/contest/contest.php`：修总页数 off-by-one（`intval(total/25)+1` → `max(1,ceil(total/25))`，整除时不再多出空页）；`page` 下限钳制并在算出总页数后上限钳制。

**状态页（含比赛状态）**
- `src/web/pages/submission/status.php`：由 `top/prevtop`（solution_id 游标）分页改为**页码分页**——新增 `COUNT(1)` 求总页数，`LIMIT offset,50`（每页 50 保持原展示量）；扁平化原嵌套子查询（去掉内层 `LIMIT 50/1500` 上限与重复 WHERE/参数），JOIN 改为单层 `solution INNER JOIN users [LEFT JOIN sim]`；移除 `$top/$bottom` 游标变量。`page` 上下限钳制。
- `src/web/theme/submission/status.php`、`src/web/theme/contest/conteststatus.php`：底部 Top/Prev/Next 换统一组件（保留 `$str2` 全部筛选参数）。
- 兼容：提交成功跳转 `api/submit.php` 与重判跳转 `admin/problem/rejudge.php` 仍带 `?top=`，该参数现被忽略、落地第 1 页（最新提交），行为可用。

**文档**
- `docs/web-php-files.md`：主题框架文件清单加 `pagination.php`，并说明统一分页与状态页页码化。

## 验证方式与结果

- `php -l` 对 7 个改动/新增文件全部通过。
- rsync（`--no-owner --no-group --inplace`、绝对路径、pkexec）同步到运行实例。
- **临时多页夹具**（标记 `PAGETEST`，验证后已清理）：60 题、30 比赛、520 提交，并 `flush_all` 刷新 memcached。浏览器（browser-use）端到端：
  - 状态页：11 页；第 5 页页号恰为 {1,3,4,5,6,7,9}（差值 1/2/4 倍增，±8 越界自动省略）；输入框跳第 8 页成功；`page=99` 钳到末页 11（23 行）；`user_id/jresult/cid` 筛选在分页链接中保持；结果按 solution_id 降序、每页 50 行。
  - 问题列表：2 页，底部**单个**分页条（顶部已无），第 2 页 12 行；`title=PAGETEST` 筛选保持。
  - 比赛列表：2 页（off-by-one 修复生效），底部单分页条，第 2 页 6 行；`?my` 保持。
  - 单页场景（清理后）：状态页 3 行、"第 1 / 1 页"，无 PHP 报错。
- **清理与还原**：带条件守护 DELETE 三类标记行（删前 SELECT 确认身份），残留 0；`ALTER TABLE ... AUTO_INCREMENT` 还原 problem=1003 / solution=1005 / contest=1001；再次 flush 缓存；实例恢复原有 4 提交 / 2 题 / 1 比赛。临时 SQL 文件已删。

## 遗留问题 / 后续建议

- 比赛列表总页数按全部比赛计数，`?my` 无参与时回退展示全部（原有行为，未改）；POST `keyword` 搜索不进分页链接（原有行为）。如需"按筛选结果计页"可后续单独处理。
- 状态页深翻页用 `LIMIT offset` + 全量 COUNT，数据量极大时成本上升；当前规模无碍，已去掉原内层 50/1500 行上限使翻页可浏览全部历史。
- `solution.judgetime`、`$last`、`$need_refresh_remote` 等非分页逻辑保留未动。