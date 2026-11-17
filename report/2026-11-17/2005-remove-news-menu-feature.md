# 移除公告“展示到菜单”功能及相关逻辑

## 任务目标

去掉后台公告添加/编辑页的“是否展示到菜单”复选框，并清理整条菜单新闻链路：`news.menu` 字段的读写、站点头部导航的菜单新闻查询与渲染、`OJ_MENU_NEWS`/`OJ_MENU_DROPDOWN` 配置、语言文本与建库脚本。

## 所做改动

后台公告：

- `src/web/admin/news/news_add_page.php`：删除 `showInMenu` 复选框区块。
- `src/web/admin/news/news_add.php`：删除 `showInMenu`/`$menu` 处理，INSERT 不再写 `menu` 列，删除 `_MENU_NEWS_CACHE` session 缓存清除。
- `src/web/admin/news/news_edit.php`：删除 POST 中的 `menu` 更新、GET 回显 `$showInMenu`、表单复选框及缓存清除。
- `src/web/admin/news/news_list.php`：两处 SELECT 去掉 `menu` 列，删除表头 MENU 列与行内 `fd='menu'` 单元格，双击内联编辑 `fd_array` 去掉 `"menu"`。

前台展示：

- `src/web/theme/header.php`：删除 `get_menu_news()` 函数、`OJ_MENU_NEWS` 的 Redis/Session 缓存装载块、导航栏「学习资料」下拉/平铺渲染块（约 90 行）。
- `src/web/pages/misc/viewnews.php`：删除 `$OJ_MENU_NEWS` 分支；保留的默认查询由字符串拼接改为 `?` 参数绑定（`$news_id` 本就经 `intval`，属顺带加固，行为不变：仅 `defunct!='Y'` 可见）。

配置与数据：

- `src/web/include/db_info.inc.php.example`：删除 `$OJ_MENU_NEWS`、`$OJ_MENU_DROPDOWN` 两项。
- `src/web/lang/{cn,cnt,en,ko,th,ru,ug,fa}.php`：删除 `$MSG_NEWS_MENU` 文本（8 个文件）。
- `src/install/db.sql`：`news` 表删除 `menu` 列；HelloWorld 种子数据 INSERT 同步去掉 `menu` 列与对应值。

`admin/ajax.php` 的 `try_ajax` 为通用字段更新入口，无 menu 专属代码，未改动；双击内联编辑仍支持 `importance`。

## 验证方式与结果

1. 全库正则复查 `OJ_MENU_NEWS|OJ_MENU_DROPDOWN|MSG_NEWS_MENU|showInMenu|MENU_NEWS_CACHE|get_menu_news` 及 db.sql 中 `menu`：零残留。
2. 15 个改动 PHP 文件 `php -l` 全部通过。
3. `pkexec rsync -a --no-owner --no-group --inplace` 同步至本机实例（admin/news 4 文件、theme/header.php、viewnews.php、lang 8 文件；`.example` 与 db.sql 为安装期文件不同步）。
4. 浏览器（管理员会话）逐页断言：
   - `news_add_page.php`：无 `showInMenu` 控件、无 PHP 告警，页面正常。
   - `news_list.php`：表头无 MENU、无 `fd='menu'` 单元格，列表现为 ID/TITLE/UPDATE/NOW/COPY/IMPORTANCE。
   - `news_edit.php?id=1004`：GET 渲染无复选框、无告警。
   - 首页头部：导航无「学习资料」下拉、无菜单新闻链接，渲染正常（残留 dropdown 为用户菜单）。
   - `viewnews.php?id=1004`：参数化查询后公告内容正常显示（HelloWorld，无“公告不存在”）。

## 遗留问题 / 后续建议

- **已部署实例的数据库**仍保留 `news.menu` 列（代码已不再读写，无害）。如需彻底清理可手工执行 `ALTER TABLE news DROP COLUMN menu;`——属破坏性结构变更，未代为执行；新装实例由更新后的 db.sql 保证无此列。
- 实例上的 `db_info.inc.php` 若仍声明 `$OJ_MENU_NEWS`/`$OJ_MENU_DROPDOWN`，现为无引用死配置，可在下次配置整理时一并移除（见 [[project-config-cleanup]] 风格）。
- 行为变化：此前“菜单新闻即使 defunct='Y' 也可经链接访问”的后门随分支删除而消失，公告可见性统一为仅 `defunct!='Y'`。