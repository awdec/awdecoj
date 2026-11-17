# userinfo 页移除「统计」「通过的题目」「未通过的题目」

## 任务目标

去掉 `http://127.0.0.1/pages/user/userinfo.php?user=` 页面的三个板块：统计（饼图）、通过的题目、未通过的题目。

按板块标题文字精确对应处理：删除的「统计」指标题恰为「统计」的饼图区；标题为「提交统计」的近一年提交日历区保留（其页脚链接「提交列表」一并保留）。

## 改动

### UI（[src/web/theme/user/userinfo.php](file:///home/awdec/zstuoj/src/web/theme/user/userinfo.php)）

- 删除「统计」区（`$MSG_STATISTICS` 标题 + `#pie_chart_legend` / `#pie_chart` 画布）。
- 删除「通过的题目」区（标题 + `#passed-problems-toggle` 按钮 + `#passed-problems-panel` 内联 `p()`/`ptot()` 脚本与其题目查询）。
- 删除「未通过的题目」区（标题 + `#failed-problems-toggle` 按钮 + `#failed-problems-panel` 内联 `p()` 脚本与其查询）。
- `<div>` 开闭数由 42/42 同步降为 26/26，未留下孤立标签。

### 后端逻辑（[src/web/pages/user/userinfo.php](file:///home/awdec/zstuoj/src/web/pages/user/userinfo.php)）

随板块一并删除仅供它们使用的取数：

- `$view_userstat`（`select result,count(1) ... group by result`）——饼图数据，实际页面从未消费。
- `$chart_data_all`、`$chart_data_ac`（按天聚合两条查询）——同样从未被 `theme/user/userinfo.php` 使用；`conteststatistics.php` 用的是自己页面里的同名变量，互不影响。
- `$acc_arr`（当前登录者已 AC 题目集合）——只被「通过的题目」用来区分绿/红标签。

保留：`$AC`/`$Submit`/`$Rank`（卡片「通过 N 题 / 排名」）、`$not_in_noip`（NOIP 屏蔽比赛过滤，仍被上述保留查询与提交日历使用）、管理员登录日志 `$view_userinfo`、成就 `$view_achievements`、提交日历 `$sub_data`。

### 文档

- [docs/web-php-files.md:16](file:///home/awdec/zstuoj/docs/web-php-files.md#L16)：该页描述去掉「通过题目展示」，改为「基础用户资料与提交统计（近一年提交日历）」。
- `docs/frontend-deps.md` 中 ECharts→`theme/user/userinfo.php` 的映射仍成立（日历图仍用 ECharts），未改。

## 验证方式与结果

- `php -l` 两个文件均无语法错误。
- 全仓残留 grep（`*.php/js/css/html/md` + 脚本，排除 `vendor/`）：`passed-problems`、`failed-problems`、`通过的题目`、`未通过的题目`、`pie_chart`（userinfo 上下文）、`view_userstat`、`acc_arr` 在本页链路零残留；`pie_chart` 仅存在于 `theme/problem/problemstatus.php`（题目统计页，独立页面），`$acc_arr` 仅存在于 `pages/problem/portal.php`、`pages/problem/problemset.php` 自己的逻辑。
- 与实例副本逐行 diff：新文件是实例版本的严格子集（0 行新增），确认只做了删除。
- 改动前实测线上页面：`统计` 区只有空画布和空图例、页面未加载 Chart.js，`通过的题目`/`未通过的题目` 内容在 `display:none` 的面板里——即三块本来就不产出可见信息，删除无功能损失。

## 遗留 / 后续

1. **待同步**：本会话 shell 带 `no new privileges`，`pkexec` 报 `must be setuid root`，无 root 权限写 `/home/judge/src/web`。连同上一轮通过率改动，请在终端执行：

   ```sh
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/theme/problem/problemset.php \
     /home/judge/src/web/theme/problem/problemset.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/pages/user/userinfo.php \
     /home/judge/src/web/pages/user/userinfo.php \
     /home/awdec/zstuoj/src/web/theme/user/userinfo.php \
     /home/judge/src/web/theme/user/userinfo.php
   ```

   同步后预期：用户页只剩「提交统计（日历）+ 提交列表链接」「竞赛&作业」「近期登录日志」，不再出现「统计」「通过的题目」「未通过的题目」标题。
2. **疑似既有缺陷（未动，等确认）**：剩余两块的「展开」按钮 `#contest-homework-toggle`、`#login-log-toggle` 在全仓找不到任何点击绑定（`theme/js.php` 里的 `content.toggle()` 只绑 `.hint pre`），面板恒为 `display:none`，点按钮无反应。若要让「竞赛&作业」「近期登录日志」可展开，需要补一段 `*-toggle` → `*-panel` 的通用绑定。
3. **顺带发现的死代码（未动）**：`pages/user/userinfo.php` 第 8 行 `require iplocation.php` 与第 15 行 `new IpLocation()` 结果 `$iplocation` 全页未使用；`$school`/`$group_name` 只出现在已注释掉的 meta 区块里。可按「确认明确无用后删除」口径另行处理。
