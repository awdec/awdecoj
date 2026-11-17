# online 登录日志权限收紧 + UPDATE 直执行修复

承接 2225-leftover-three-fixes.md 的两项遗留，用户批准修复。

## 改动

### 1. online 页登录日志仅管理员可见

- `src/web/pages/user/online.php`：删除非管理员分支的 loginlog 查询（原向匿名/普通用户展示最近 20 条用户名+IP）；查询与 `$view_online` 映射整体移入管理员分支。顺带 `$_GET['search']` 改 `?? ''` 消除未定义索引警告。
- `src/web/theme/user/online.php`：登录日志表格整体包进管理员 session 判断，非管理员不再渲染空表。
- 缓存安全性核查（include/cache_start.php）：管理员页面缓存键含 session_id+ip+user_id，匿名共享缓存只含匿名内容，收紧后无跨权限串扰风险；并已实测验证。

### 2. UPDATE 经 mysql_query_cache 的可疑写法

- `src/web/pages/user/userinfo.php`：`UPDATE users SET solved/submit` 由 `mysql_query_cache($sql,$user)` 改为 `pdo_query($sql,$user)` 直接执行。原写法把写语句结果当查询缓存，TTL（5s）内 UPDATE 不真正执行，solved/submit 与排名可能滞后。
- 全站排查：其余写语句（problemset、problemstatus、api/*、admin/* 等）均已正确使用 pdo_query，此为唯一一处。

## 验证

- `php -l` 3 文件通过；rsync 同步实例。
- 匿名 curl online.php：200，无登录日志表，在线用户表正常。
- admin 浏览器：online 200，两表齐全，日志表 3 列 6 行；userinfo 200、排名 1、无警告。
- **缓存串扰测试**：admin 访问后匿名再访问，仍无日志表（0 匹配）。
- testuser（普通登录用户，curl 登录）：online 200，无日志表，在线表正常。
- UPDATE 落库核对：users.solved/submit（admin 1/1、testuser 1/1）与 solution 实际统计一致。

## 遗留

无新增。此前系列工作的全部遗留项至此清零（users.starred 列已于 2235 报告删除）。