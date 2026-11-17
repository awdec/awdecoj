# 「竞赛&作业」无记录改为暂无提示

## 任务目标

常显后的「竞赛&作业」板块，对没有参赛记录的用户原本会显示表头 + 一行 `0/0` 合计（等于误导性的空表）。按要求改为「暂无」提示。

## 改动

[src/web/theme/user/userinfo.php:77-134](file:///home/awdec/zstuoj/src/web/theme/user/userinfo.php#L77-L134)：

- 把竞赛查询（`$sql` + `$contests = pdo_query($sql, $user)`）从「表格已输出之后」上移到面板 `<div class="ui bottom attached segment">` 内侧最前面，这样能在输出任何表格标记之前判断有没有记录。
- 分支：`empty($contests)` → 只输出 `<div class="ui tiny message">暂无竞赛&作业</div>`；否则照旧输出表格（表头 5 列、逐行参赛统计、末尾合计行都在 `else` 分支内，合计行不再可能单独出现）。
- 文案：你只给了「暂无 提示」的风格、没给逐字文案，我按板块标题取 `暂无竞赛&作业`（对应 `$MSG_CONTEST` 的中文值）；要换成「暂无参赛记录」等直接说。
- 该提示与本页另一处空状态提示同为硬编码中文（`$MSG_CONTEST` 本身在 en.php 是 "Contest"，en 用户此处会看到中文）——这是本页「近期登录日志」等文案沿用下来的既有做法，未额外引入机制。

## 验证方式与结果

- `php -l src/web/theme/user/userinfo.php`：无语法错误。
- 配平：`<?php`/`?>` 40/40，`<div>` 26/26（新增 1 个提示 div），`<table>` 2/2。
- 分支复查：合计行（`$total`/`$total_ac`）位于 `else` 内且紧跟 `foreach` 之后，`$total = $total_ac = $cnt = 0;` 初始化仍在循环前，有记录时输出与改动前逐字节等价（只是被 `<?php } else { ?>` 包住）。
- 无实例端验证：本会话 `pkexec` 仍报 `must be setuid root`（`no new privileges`），无 root 写不了 `/home/judge/src/web`，也拿不到 DB 凭据自建验证实例（`include/db_info.inc.php` 为 640 www-data，`judge.conf` 600，`mysql -uhustoj` 无密码被拒）。

## 遗留 / 后续

1. **待同步**（累计 3 个文件，与上轮同一批）：

   ```sh
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/theme/problem/problemset.php /home/judge/src/web/theme/problem/problemset.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/pages/user/userinfo.php /home/judge/src/web/pages/user/userinfo.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/judge/src/web/theme/user/userinfo.php /home/judge/src/web/theme/user/userinfo.php
   ```

   同步后建议两条路径都看一次：无参赛记录的普通用户 → 只看到「暂无竞赛&作业」；有记录的 `testuser`（比赛 cid=1000）→ 表头 + 1 行 + 合计行正常。
2. 前一轮的可选项仍挂着：登录日志空提示现为逐字 `最近登录日志`（不含「暂无」，且与标题「近期登录日志」近似重复），是否改成「暂无最近登录日志」或统一两处措辞。
