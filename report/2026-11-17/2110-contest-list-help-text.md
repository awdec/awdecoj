# 更新后台“竞赛&作业-列表”帮助描述

## 任务目标

将 admin 管理页中“作业-列表”的描述文本改为：“查看、检索和编辑已有的竞赛&作业。”

## 所做改动

- `src/web/lang/cn.php`：`$MSG_HELP_CONTEST_LIST` 由「查看和检索已有的竞赛与作业。」改为「查看、检索和编辑已有的竞赛&作业。」。

该键同时用于 `admin/help.php` 的描述列与 `admin/menu2.php` 菜单项的 title 提示，两处自动生效；新文案与列表页已具备的编辑入口（contest_edit.php）相符。其余语言文件未动。

## 验证方式与结果

1. `php -l` 通过；`pkexec rsync -a --no-owner --no-group --inplace` 同步至实例。
2. 浏览器访问 `admin/help.php`：「竞赛&作业-列表」行描述已显示新文本，旧文本不再出现。

## 遗留问题

无。