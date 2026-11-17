# userinfo 清除「等级」死代码链

## 任务目标

按上轮报告列出的待答项，清掉 [src/web/theme/user/userinfo.php](file:///home/awdec/zstuoj/src/web/theme/user/userinfo.php) 里每次访问都计算、但唯一出口是注释块的「等级」死代码。

## 核查

删除前先确认这条链只有两处、且都不可达：

- 计算段：`$calsed`/`$calledid`/`$acneed`/`$accall` + 那个 `for` 循环（原第 11-21 行），文件内 `$calsed` 等变量的唯一读取点是原第 70-74 行的注释表格。
- 显示段：原第 71-81 行整块处于 `<!-- <table class="ui celled selectable table" …> … </table> -->` 注释内，DOM 上不渲染；但 PHP 在 HTML 注释里仍会执行，所以计算段确实在为它空转。
- 同一个 `<?php ?>` 块里还夹着一段 `/* for($i=0..11) $ped[$i] … select * FROM solution … */` 注释查询（原第 23-32 行），`$ped` 全仓无任何其它引用（grep `ped\[` 零命中），属同一类不可达代码，随该块一并清掉。
- 等级名 `锦鲤/萌新/…/神犇` 与门槛数组是文件内硬编码字面量，不是 lang 键：`grep -r 等级|MSG_LEVEL src/web` 零命中，无遗留待清理的语言键。
- `$AC` 与 `$Rank` 仍被头像卡片「通过 N 题 / 排名」使用，未连带删除。

## 改动

- 删掉整个 `<?php … ?>` 计算块（等级计算 11 行 + `/* ped */` 注释查询 10 行 + 包裹的 `<?php`/`?>`），`</style>` 后直接接页面 `<div class="padding">`。
- 删掉注释掉的等级表格整块（11 行）。
- `<div>` 开闭计数由 25/25 保持平衡（本轮删除的两段都不含 div；上轮删 `.meta` 注释块时 26→25 已配平）。

## 验证方式与结果

- `php -l src/web/theme/user/userinfo.php`：无语法错误。
- 残留 grep（全仓，排除 `vendor/` 与 `report/`）：`calsed`、`calledid`、`acneed`、`accall`、`锦鲤`、`神犇`、`萌新` 零命中；`grep -rn '等级' src/web/lang src/web/theme src/web/include` 零命中。
- 卡片区域复查：昵称 `content` 块之后直接是「通过 N 题 / 排名」`content` 块，中间无残留标签。
- 与实例副本 diff：本轮为纯删除（实例独有的行 0 条以上的新增仅来自上轮 toggle 改动的 9 行），未误改其它内容。
- 实例端渲染仍未验证：本会话 `pkexec` 报 `must be setuid root`（`no new privileges`），无 root 写不了 `/home/judge/src/web`。

## 遗留 / 后续

1. **待同步**（累计 3 个文件）：

   ```sh
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/theme/problem/problemset.php /home/judge/src/web/theme/problem/problemset.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/pages/user/userinfo.php /home/judge/src/web/pages/user/userinfo.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/theme/user/userinfo.php /home/judge/src/web/theme/user/userinfo.php
   ```

   同步后预期：用户页外观无变化（等级表格与学校/分组本就不显示），少一次无用的 `QQWry.Dat` 打开与一段无出口的循环。
2. 仍未答项：常显的「竞赛&作业」对无参赛记录用户显示表头 + `0/0` 合计行，是否改为「暂无」提示。
3. 若日后要恢复「等级/距下一级还需 AC 数」这一功能，需要重新设计显示位置——原实现是注释掉的整表，直接反注释已无数据来源。
