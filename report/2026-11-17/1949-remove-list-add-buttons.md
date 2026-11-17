# 移除后台题目/比赛列表页的“添加”按钮

## 任务目标

去掉 `admin/problem/problem_list.php` 与 `admin/contest/contest_list.php` 两个列表页搜索表单中的“添加”按钮（`$MSG_ADD` 链接）。

## 所做改动

- `src/web/admin/problem/problem_list.php`：删除搜索表单中指向 `problem_add_page.php` 的 `<a class="btn btn-primary">` 添加按钮（原第 55 行）。
- `src/web/admin/contest/contest_list.php`：删除搜索表单中指向 `contest_add.php` 的 `<a class="btn btn-primary">` 添加按钮（原第 51 行）。

仅移除入口链接，`problem_add_page.php`、`contest_add.php` 等添加页面本身未改动，后台菜单（menu2.php）中的添加入口不受影响。

## 验证方式与结果

1. `php -l` 两个文件均无语法错误。
2. 通过 `pkexec rsync -a --no-owner --no-group --inplace`（绝对路径、单文件）同步到本机实例 `/home/judge/src/web/admin/...`。
3. 浏览器（管理员会话）直接访问两页面，用脚本断言：
   - `problem_list.php`：指向 `problem_add_page` 的链接数为 0，搜索按钮保留，列表正常（1001/1002 两题）。
   - `contest_list.php`：指向 `contest_add` 的链接数为 0，搜索按钮保留，列表正常（cid=1000）。

## 遗留问题 / 后续建议

- 无。若后续希望彻底收敛添加入口，可考虑同步审视 menu2.php 中的添加菜单项，但本次任务范围仅为列表页按钮。