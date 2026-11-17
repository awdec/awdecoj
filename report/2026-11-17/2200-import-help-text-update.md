# 问题导入帮助文案更新

时间：2026-11-17 22:00

## 任务

用户要求将问题导入的文案改为「将题目以 fps.xml 文件的形式导入系统。」（替换旧版「导入从官方群共享或tk.hustoj.com下载到的fps.xml文件。」）。

## 改动

- `src/web/lang/cn.php`：$MSG_HELP_IMPORT_PROBLEM 改为「将题目以 fps.xml 文件的形式导入系统。」
- `src/web/lang/en.php`：对应英文改为 "Import problems into the system in the form of fps.xml files."
- cnt.php 已不存在（界面语言仅 cn/en），无需处理；其余语言文件未动。

该键同时用于 help.php 导航说明与 menu2.php 菜单 title 悬停提示，两处一并生效。

## 验证

- `php -l` 两文件通过；`pkexec rsync -a --no-owner --no-group --inplace` 同步实例。
- 浏览器（管理员）打开 `/admin/`：main 框架导入行说明与 menu 框架导入菜单 title 均显示新文案。

## 遗留

无。