# 去掉首页底部默认公告区块

日期：2026-11-17 17:29

## 任务目标

调整首页结构：移除首页最底部那个"默认显示的公告"区块。该区块由配置项 `$OJ_INDEX_NEWS_TITLE`（默认值 `'公告'`）驱动，按标题精确匹配 `news` 表并渲染文章正文（`bbcode_to_html`），位于左栏"本月之星"之后。

注意区分：首页另有一个 `$MSG_NEWS` 公告**列表**（标题 + 时间，可点击进详情），属于正常新闻列表功能，**保留不动**。本次只移除底部按标题匹配、直接铺正文的那一块。

## 所做改动

- `src/web/theme/index.php`：删除底部 `$OJ_INDEX_NEWS_TITLE` 公告区块（标题头 + 按 `title='$OJ_INDEX_NEWS_TITLE'` 查询并输出正文的表格）。
- `src/web/include/db_info.inc.php.example`：删除已无引用的配置项 `static $OJ_INDEX_NEWS_TITLE = '公告';`。
- 运行实例 `/home/judge/src/web/include/db_info.inc.php`：同步删除该无用配置行（避免遗留死配置）。

## 验证方式与结果

- `php -l` 对 `theme/index.php` 与 `db_info.inc.php.example` 均通过，无语法错误。
- 用 `rsync -a --no-owner --no-group --inplace`（绝对路径、pkexec）将改动同步到运行实例 web 根。
- 浏览器（browser-use）访问 `http://127.0.0.1/` 并强制刷新：首页现仅存 轮播、公告列表（`$MSG_NEWS`）、本月之星、近期比赛；底部默认公告区块已消失，其余区块与导航、登录态均正常，无回归。
- 全仓库（含 `docs/`、`README.md`）grep `OJ_INDEX_NEWS_TITLE` / 相关文案，无其他引用，无需改文档。

## 遗留问题 / 后续建议

- 无。`news` 表数据与公告列表、公告详情页（`pages/misc/viewnews.php`）不受影响；后台公告管理照常。