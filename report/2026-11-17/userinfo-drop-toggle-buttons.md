# userinfo 去掉两个「展开」按钮，板块默认全显示

## 任务目标

`http://127.0.0.1/pages/user/userinfo.php?user=` 页剩余两块的「展开」按钮在全仓没有任何点击绑定（面板恒为 `display:none`，点不动）。按要求去掉「竞赛&作业」「近期登录日志」的展开按钮，两块内容默认全部显示。

## 改动

全部在 [src/web/theme/user/userinfo.php](file:///home/awdec/zstuoj/src/web/theme/user/userinfo.php)：

- 「竞赛&作业」：删掉 `#contest-homework-toggle` 按钮，标题收成单行 `<h4 …><?php echo $MSG_CONTEST; ?></h4>`；面板去掉 `id="contest-homework-panel" style="display:none;"`，改为普通 `<div class="ui bottom attached segment">`。
- 「近期登录日志」：同样删掉 `#login-log-toggle` 按钮与 `style="display:none;"` 的面板 id。
- 顺带两处配套处理（因为面板由隐藏变为常显，不做就成了新问题）：
  1. 整块「近期登录日志」外层改为 `<?php if (isset($_SESSION[$OJ_NAME.'_'.'administrator'])) { ?>` 包裹——原来管理员判断只在面板内部，去掉 `display:none` 后普通用户会看到一个空白盒子；现在非管理员完全不渲染该块（数据 `$view_userinfo` 本来也只有管理员才查，[src/web/pages/user/userinfo.php:74-76](file:///home/awdec/zstuoj/src/web/pages/user/userinfo.php#L74-L76)）。
  2. 「最近 7 天暂无登录日志」提示原为 `id="login-log-empty-tip" style="display:none;"` 且无 JS 驱动（永不显示）。现改为数据判断：`$view_userinfo` 为空 → 只显示该提示；非空 → 只显示日志表格。提示文案未改（沿用原措辞；注意它实际是 `LIMIT 0,50` 的最近登录记录，并非 7 天过滤，措辞与实际范围的出入留给你决定是否改）。
- 页面上已无任何 `display:none` / `展开` 残留；`<div>` 开闭仍为 26/26，`<?php`/`?>` 43/43 配平。

文档与 `docs/` 无涉及「展开」按钮或该两块的描述，未改动。

## 验证方式与结果

- `php -l src/web/theme/user/userinfo.php`：无语法错误。
- 残留 grep：`toggle`、`display:none`、`展开`、`contest-homework`、`login-log-panel`、`login-log-empty-tip` 在本文件零命中；全仓（排除 `vendor/`）对这些标识符也只有本文件的历史命中，现已清空。
- 标签配平计数见上。
- 未做实例端验证：本会话 `pkexec` 仍报 `must be setuid root`（shell 带 `no new privileges`），无 root 写不了 `/home/judge/src/web`。

## 遗留 / 后续

1. **待同步**（累计 4 个文件，含前两轮改动）：

   ```sh
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/theme/problem/problemset.php \
     /home/judge/src/web/theme/problem/problemset.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/pages/user/userinfo.php \
     /home/judge/src/web/pages/user/userinfo.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/theme/user/userinfo.php \
     /home/judge/src/web/theme/user/userinfo.php
   ```

   同步后预期：用户页右栏为「提交统计（日历+提交列表链接）」「竞赛&作业」两块常显；管理员额外看到常显的「近期登录日志」，无记录时只显示提示；页面上不再有「展开」按钮。
2. 「竞赛&作业」对该用户无参赛记录时，会显示表头加一行 `0/0` 合计（原本因面板隐藏而不可见）。要不要也改成「暂无」提示，等你定。
3. 上一轮已报告、仍未处理：`pages/user/userinfo.php` 的 `$iplocation`（含 `require iplocation.php`）与只出现在注释块中的 `$school`/`$group_name` 属死代码。
