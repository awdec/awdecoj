# 新增比赛编辑页并验证“添加后可修改起止时间”

## 任务目标

延续 2021 号测试报告发现的缺口（lite 版无比赛编辑入口，添加后一切属性不可改），按用户批准实现**完整比赛编辑页**，并实测“添加 → 修改起止时间”全链路。

## 所做改动

- 新增 `src/web/admin/contest/contest_edit.php`：
  - 参照旧版全量 HUSTOJ `contest_edit.php`（`/home/awdec/zstuoj-old`）移植，按 lite 规范适配：路径 `../../include`、登录跳转 `/pages/auth/loginpage.php`、POST 走 `check_post_key.php`、语言/权限常量与添加页一致。
  - 可编辑属性：标题、起止时间（日期+时+分）、题目列表（重建 `contest_problem` 并同步 `solution.num` 重映射、`c_submit/c_accepted` 重算）、子网、描述、语言掩码、比赛类型（禁止项）、公开/私有、密码、私有用户名单（重建 `c{cid}` privilege）。
  - 权限：administrator、contest_creator，以及该比赛的 `m{cid}` 创建者（添加时自动获得）。
  - 描述 textarea 原样输出（与添加页一致，避免实体二次转义）；标题/密码/子网输出经 `htmlentities`。
- `src/web/admin/contest/contest_list.php`：
  - 表头与行新增「编辑」列，链接 `contest_edit.php?cid=`（GET 仅读，状态变更仍全部走 POST+postkey）。
  - 顺带修复既有显示 bug：`private` 列原用 `=== '0'` 严格比较字符串，而 `pdo_query` 返回整型，导致公开比赛恒显示“私有”；改为 `(int)$row['private'] === 0`。
- `docs/web-php-files.md`：`admin/contest/` 条目补充编辑页说明。

## 验证方式与结果

浏览器（admin 会话）+ 查库全链路：

1. 添加测试比赛 `ZZTEST_编辑测试`（2026-11-20 09:00→11:00）→ cid=1001 精确入库。
2. `contest_edit.php?cid=1001`：表单回填全部正确（标题/日期/时分/cid/postkey/语言选中项），无 PHP 告警。
3. 改标题为 `ZZTEST_编辑测试_已改`、时间 2026-11-21 14:30 → 2026-11-22 18:45 提交 → 查库三字段均已更新。
4. 列表页：出现「编辑」列与链接；修复后“开放”列正确显示“公开”。
5. 前台 `contest.php?cid=1001`：显示修改后的标题与新起止时间。
6. 清理：条件删除 cid=1001 及 `m1001/c1001` 权限、contest_problem 关联，`AUTO_INCREMENT` 恢复 1001，memcached flush_all；复查仅剩 cid=1000。
7. `php -l` 通过；文件已 rsync 同步到本机实例（`--no-owner --no-group --inplace`）。

## 遗留问题 / 后续建议

- 旧版的 `contest_df_change.php`（启用/停用比赛）与 `contest_pr_change.php`（私有切换）仍未移植，列表页“状态”列依旧只读；如需要另行开工单。
- 编辑比赛后前台榜单/状态等页面走 30–60s 查询缓存，短时间内可能看到旧数据，属既有缓存策略。
- 题目列表为空时编辑会清空原题目（与旧版语义一致）；表单已预填现有题单，正常操作不会触发。