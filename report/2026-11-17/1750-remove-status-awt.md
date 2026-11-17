# 清理状态页 AWT（平均等待时间）相关代码

日期：2026-11-17 17:50

## 任务目标

用户评估后认为状态页的 "AWT:xxx s"（Average Wait Time，当前页提交从提交到判题完成的平均耗时）不需要，清理其全部相关代码。

## 所做改动

- `src/web/theme/submission/status.php`：删除搜索按钮旁的 `AWT:xx s` 灰色徽标，以及遗留的死代码 `<script>var AWT=avg_delay*500;</script>`（全站无脚本引用，自动刷新 `auto_refresh.js` 用固定退避间隔）。
- `src/web/pages/submission/status.php`：删除 AWT 统计逻辑——`$avg_delay`/`$total_count` 初始化、循环内 `$used = judgetime - in_date` 累加块、末尾求平均语句，以及引用 `$used` 的注释行。
- 未改 SQL：查询用 `solution.*`，`judgetime` 字段仍随行返回但不再被状态页使用；判题端写回 `judgetime` 的逻辑不受影响。

## 验证方式与结果

- `php -l` 对两个改动文件均通过。
- rsync（`--no-owner --no-group --inplace`、绝对路径、pkexec）同步到运行实例。
- 浏览器（browser-use）验证：
  - 普通状态页 `/pages/submission/status.php`：无 AWT 文案、`window.AWT` 为 undefined、无 PHP 报错，结果表格正常渲染。
  - 比赛状态页 `?cid=1000`（共用入口、走 `conteststatus.php` 模板）：同样无 AWT、无报错。
  - 控制台仅有 `auto_refresh.js` 的正常 "no more" 日志。
- 全仓库 PHP grep `avg_delay|total_count|AWT` 无残留。

## 遗留问题 / 后续建议

- 无。`solution.judgetime` 字段及判题端写回保留（其他功能/统计可能用到），仅状态页不再展示等待时间。