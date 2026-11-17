# 遗留三项修复：status 链接 / 死代码 / loginlog password 展示

承接同日用户页系列工作（2146 诊断、2200 修复、2215 星标清理）。用户批准处理此前列出的三项遗留。

## 任务目标与改动

### 1. "提交列表"链接 404

- `src/web/theme/user/userinfo.php`：`/status.php?user_id=...` → `/pages/submission/status.php?user_id=...`（全站唯一一处；status.php 确实接受 user_id GET 参数）。

### 2. runPlatformSpider 死代码

- `src/web/pages/user/userinfo.php`：删除 `runPlatformSpider()` 整个函数（全仓库无调用点，属已移除的外部平台同步残留）。

### 3. loginlog "Password" 列展示（安全评估 + 修复）

**评估结论**：`loginlog.password` 列名误导——核查全部 6 处写入点（api/login.php、api/register.php、admin/user/user_add.php、batch_register.php、contest-check.php），存的都是事件标记（'login ok'/'login fail'/'no save'/'user added'/'batch_register'/'c<cid>'），**不存真实口令**。当前无口令泄露，但页面以 "Password" 表头展示该列既误导也无必要（上游历史版本曾在此存口令哈希，旧部署数据可能含哈希）。

**修复**（DB 列保留——login.php 失败计数与 contest-check.php 依赖它作事件标记）：

- `src/web/pages/user/userinfo.php`：登录日志 SELECT 移除 password 列。
- `src/web/theme/user/userinfo.php`：登录日志表头 UserID/Password/IP/Time → UserID/IP/Time（表体循环按列数自适应）。
- `src/web/pages/user/online.php`：两处 SELECT 移除 password，`$view_online` 映射重排为 用户/IP/时间。
- `src/web/theme/user/online.php`：表头移除 Password；IP 归属地下标 `$i==2` → `$i==1`。

### 4. 顺带修复：online 页既有 500（验证中发现）

- `src/web/theme/user/online.php`：`$l['country'].$l['area']` 把 `getlocation()` 的**字符串**返回值当数组访问，PHP 8 抛 TypeError 致命错误（display_errors=Off 表现为空白 500）。**既有 bug**（旧代码同样写法），改为直接 `echo "<br>".$l;`。全站仅 online.php 两处 getlocation 调用，另一处本就正确。

## 验证方式与结果

- `php -l`：4 个改动文件全部通过；5 个文件 rsync 同步实例。
- 浏览器（admin 登录态）+ curl：
  - userinfo 200：提交列表链接 href 为 `/pages/submission/status.php?user_id=admin`，目标实测 200 无 Fatal；登录日志表头 UserID/IP/Time，首行数据正确，页面无 Password 残留。
  - online.php：admin 分支 200（表头 用户/IP/Time，IP 下正确显示归属地"保留地址"），匿名分支 curl 200/4.6ms；修复前 admin 分支 500。
  - 两页 HTML 均无 Password 字样、无 Fatal/TypeError。

## 遗留问题 / 后续建议

- online.php 匿名分支向未登录访客展示最近 20 条登录日志（用户名+IP），属上游既有设计，建议后续评估是否收紧为仅管理员可见。
- `userinfo.php` 用 `mysql_query_cache` 执行 UPDATE users solved/submit 的可疑写法仍未动（写结果被缓存，TTL 内不真正执行）。
- 运行实例 `users.starred` 列仍在（代码已不读，DROP 待用户确认）。