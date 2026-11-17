# 运行实例删除 users.starred 列

承接 2215-starred-cleanup.md 的遗留项。用户明确确认："让现有库也完全一致"。

## 操作

1. 删前核对：`select user_id,starred from users` → admin=0、testuser=0（无有效数据）。
2. `ALTER TABLE users DROP COLUMN starred;`（jol 库，经 pkexec + MYSQL_PWD 变量方式执行，未回显凭据）。
3. 删后 `SHOW COLUMNS FROM users`：列已不存在，表结构与 `src/install/db.sql` 的 users 定义完全一致（末两列 activecode、month_ac）。

## 验证

浏览器（admin 登录态）fetch 实测，全部 200 且无 Fatal/Warning/Unknown column：

| 页面 | 耗时 |
|---|---|
| userinfo?user=admin | 11ms |
| userinfo?user=testuser | 8ms |
| /pages/submission/status.php | 7ms |
| /pages/user/online.php | 8ms |
| 首页 | 5ms |

代码侧此前已确认全仓库零 `starred` 引用，缓存中的旧 users 行含 starred 键亦无影响（代码不读，TTL 5s 自然过期）。

## 结论

星标机制至此彻底清除：代码、模板、db.sql、运行库四处一致。无遗留。