# 比赛添加流程与时间修改能力测试

## 任务目标

测试 `admin/contest/contest_add.php`：比赛添加后，能否正常修改开始时间和截止时间。

## 测试过程

1. 基线：实例 `jol.contest` 仅有 cid=1000「测试比赛」，AUTO_INCREMENT=1001。
2. 浏览器（admin 会话）填写添加表单：标题 `ZZTEST_时间修改`，开始 2026-11-18 10:00，结束 2026-11-18 12:30，其余默认，经 CSRF postkey 正常提交。
3. 查库验证：新比赛 cid=1001 创建成功，`start_time=2026-11-18 10:00:00`、`end_time=2026-11-18 12:30:00`，时间入库精确无误；`contest_type=32`、`user_id=admin` 等字段正常，创建者获得 `m1001` 权限。
4. 寻找“修改时间”入口：
   - `src/web/admin/contest/` 仅有 `contest_add.php`、`contest_list.php`（运行实例同）；
   - `contest_list.php` 为只读列表，行内无任何编辑/开关链接；
   - 后台菜单 menu2.php 比赛组只有「列表」「添加」；
   - 全库无任何 `UPDATE \`contest\`` 语句；`admin/ajax.php` 的通用 `try_ajax` 无 contest 调用方；
   - git 历史（重写后两次提交）从未包含比赛编辑页；旧版全量 HUSTOJ 参考副本 `/home/awdec/zstuoj-old` 中存在 `contest_edit.php`、`contest_df_change.php`、`contest_pr_change.php`，lite 版未移植。
5. 清理：条件删除 cid=1001（含 privilege/contest_problem 关联行），`ALTER TABLE contest AUTO_INCREMENT=1001` 恢复，memcached flush_all；复查仅剩 cid=1000。

## 结论

- **添加**：正常。表单时间按分秒精确入库。
- **修改**：**不能**。当前后台没有比赛编辑功能，添加后无法通过任何 UI 修改开始/截止时间（标题、密码、子网等同样不可改），这是一个功能缺口而非 bug。

## 建议

如需修改能力，可移植/重写 `contest_edit.php`（旧版参考在 zstuoj-old，注意 lite 的路由目录 `admin/contest/`、CSRF 与 `h()` 转义约定），并给 `contest_list.php` 加编辑链接；顺带可考虑移植 defunct 开关（列表页 NOW 列目前也无法切换状态）。待用户确认后实施。