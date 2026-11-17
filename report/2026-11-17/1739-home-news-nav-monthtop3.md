# 首页去公告 + 公告独立导航页 + 本月之星前三

日期：2026-11-17 17:39

## 任务目标

1. 首页不再显示公告（列表）。
2. 公告新增一个导航栏可达的独立页面。
3. 本月之星只展示通过题数最多的前三人。

## 所做改动

**新增公告列表页**
- `src/web/pages/misc/news.php`（新）：入口。沿用现有页头/缓存/权限引导；从首页迁移公告计数与分页计算（每页 15、分页框 5）；对 `$_GET['page']` 做 `max(1, intval(...))` 下限保护，避免负页码产生非法 `LIMIT`。
- `src/web/theme/misc/news.php`（新）：模板。公告标题+时间表格，标题 `htmlspecialchars` 转义、`news_id` 用 `intval`；分页链接指向 `/pages/misc/news.php?page=N`。

**导航栏**
- `src/web/theme/header.php`：非比赛菜单在"状态"后新增"公告"入口（`newspaper` 图标，`$MSG_NEWS` 文案，`news.php` 高亮）。顺带修复 `get_menu_news()` 中菜单公告仍指向旧根路径 `/viewnews.php` 的失效链接，改为 `/pages/misc/viewnews.php`。

**首页**
- `src/web/theme/index.php`：删除公告列表块及其分页块；本月之星查询 `limit 10` → `limit 3`。
- `src/web/index.php`：删除已迁走的新闻翻页计算；移除不再使用的 `require bbcode.php` 与 `$result=false` 初始化。

**文档**
- `docs/web-php-files.md`：`index.php` 条目注明不再展示公告；新增 `pages/misc/news.php` 行。

## 验证方式与结果

- `php -l` 对 `index.php`、`theme/index.php`、`theme/header.php`、`pages/misc/news.php`、`theme/misc/news.php` 全部通过。
- rsync（`--no-owner --no-group --inplace`、绝对路径、pkexec）同步到运行实例。
- 浏览器（browser-use）验证：
  - 首页：无公告区块，仅轮播、本月之星、近期比赛；导航出现"公告"入口。
  - `/pages/misc/news.php`：正常列出公告（HelloWorld!），导航项 `active` 高亮，无控制台错误。
  - 公告详情 `/pages/misc/viewnews.php?id=1004`：标题与正文正常渲染。
  - 边界 `news.php?page=0`：被钳到第 1 页，正常渲染无 SQL/PHP 报错。
- 全仓库 grep 确认无遗留 `index.php?page` 或旧根路径 `/viewnews.php` 引用。

## 遗留问题 / 后续建议

- 本月之星"前三"在实例上仅能观察到现有测试用户（当前 AC 用户不足 3 人），`limit 3` 逻辑已就位；待有多名 AC 用户时自然生效。
- 公告分页在公告数 > 15 时才出现分页控件，当前数据量小未触发，属预期。