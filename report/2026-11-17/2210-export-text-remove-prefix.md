# 导出文案去掉「导出将」前缀

时间：2026-11-17 22:10

## 任务

用户要求去掉导出文案的「导出将」前缀（承接 2205 的语义重复提醒）。

## 改动

- `src/web/lang/cn.php`：$MSG_HELP_EXPORT_PROBLEM 由「导出将系统中的题目以 fps.xml 文件的形式导出。」改为「系统中的题目以 fps.xml 文件的形式导出。」
- en.php 无重复问题，未动。

## 验证

- `php -l` 通过；`pkexec rsync -a --no-owner --no-group --inplace` 同步实例。
- 浏览器（管理员）`/admin/`：main 框架导出行说明与 menu 框架导出菜单 title 均显示新文案。

## 遗留

无。