# 比赛列表按筛选结果计页（含关键词 GET 化）

日期：2026-11-17 18:18

## 任务目标

承接上一轮统一分页的遗留项：比赛列表总页数改为按筛选（`?my`、关键词）后的结果计数，而非全部比赛；并让关键词能随分页链接传递，使筛选后的翻页真正生效。

## 所做改动

- `src/web/pages/contest/contest.php`（列表分支）：
  - 关键词解析提前，**GET 优先、兼容 POST**（`$keyword_raw` → `$keyword` LIKE 模式 → `$view_keyword` 供模板回填/拼链接）。
  - 把 COUNT 移到 `mycontests/wheremy` 确定之后，**与列表查询复用同一 WHERE**（`defunct='N' $wheremy [and title LIKE ?]`），按筛选结果算 `$view_total_page`；`page` 上下限钳制后再算 `$pstart`。
  - 删除原死代码 `SELECT * ... LIMIT 1000`（两分支都会覆盖）。
- `src/web/theme/contest/contestset.php`：
  - 搜索表单 `method=post` → `get`，关键词输入框回填 `$view_keyword`（转义），`?my` 时加隐藏 `my` 字段使搜索保留"我的"范围。
  - `$pagination_base` 携带 `my` 与 `keyword`（urlencode）。
- `docs/web-php-files.md`：分页说明补充"三处均按筛选结果计页；比赛关键词改 GET、my 与关键词可叠加"。

说明：问题列表（COUNT 与列表同 `$filter_sql`+同参数）与状态页（上一轮 COUNT 已用完整 WHERE）本就按筛选计页，本轮无需改动。

## 验证方式与结果

- `php -l` 两个改动文件通过；rsync（`--no-owner --no-group --inplace`、绝对路径、pkexec）同步实例。
- **临时夹具**（标记 `PAGETEST`，验证后清理）：30 场 admin 的 `PAGETEST-A` + 30 场 testuser 的 `PAGETEST-MY` + 1 条 testuser 在比赛 1000 的提交（使 `mycontests` 非空），连同原有 1 场共 61 场；`flush_all` 刷新缓存。浏览器端到端：
  - 关键词 `PAGETEST-A`：30 场 → **2 页**，第 2 页 5 行全为 A；分页链接与输入框均保留关键词。
  - `?my`（testuser）：匹配比赛 1000 + 30 场 MY = 31 场 → **2 页**（区别于全部 61 场的 3 页）；第 2 页含"测试比赛"；链接保留 `my`。
  - `my`+关键词 `PAGETEST-MY`：30 场 → 2 页，链接保留两者；`my`+`PAGETEST-A` 交集为空 → 0 行（正确）。
  - 表单 GET 提交闭环：提交后 URL 带关键词、结果按筛选计页、输入框回填、隐藏 `my` 生效。
- **清理还原**：删前 SELECT 确认身份，带守护 DELETE 60 场比赛 + 1 条提交，残留 0；`ALTER TABLE AUTO_INCREMENT` 还原 contest=1001 / solution=1005；flush 缓存；实例恢复 1 比赛 / 4 提交。清理后比赛列表单页（1 行、"第 1 / 1 页"）无回归。

## 遗留问题 / 后续建议

- 全局 [theme/js.php:31](../../src/web/theme/js.php) 会给所有 form 注入隐藏 `csrf` 字段，GET 搜索表单提交后 URL 会带上 `csrf=…`。搜索为只读、入口不校验 csrf，分页链接本身不含 csrf（点任意页号即脱落），属无害的既有全局行为，未改动该安全机制。如需 URL 完全干净，可后续单独评估对只读搜索表单排除注入。
- `?my` 在用户无任何"我的比赛"（`mycontests` 为空）时按原有逻辑回退展示全部比赛，本轮保留该行为。