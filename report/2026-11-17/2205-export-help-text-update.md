# 问题导出帮助文案更新

时间：2026-11-17 22:05

## 任务

用户要求将问题导出文案改为「导出将系统中的题目以 fps.xml 文件的形式导出。」（按用户给定原文照录）。

## 改动

- `src/web/lang/cn.php`：$MSG_HELP_EXPORT_PROBLEM 改为「导出将系统中的题目以 fps.xml 文件的形式导出。」
- `src/web/lang/en.php`：对应英文改为 "Export the problems of the system in the form of fps.xml files."

该键同时用于 help.php 导航说明与 menu2.php 菜单 title 悬停提示。

## 验证

- `php -l` 两文件通过；`pkexec rsync -a --no-owner --no-group --inplace` 同步实例。
- 浏览器（管理员）打开 `/admin/`：main 框架导出行说明与 menu 框架导出菜单 title 均显示新文案。

## 遗留

- 用户给定句首「导出」与句尾「导出」语义重复（「导出将…导出。」），已按原文照录；如需精简为「将系统中的题目以 fps.xml 文件的形式导出。」可随时再改。