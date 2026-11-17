# 星标（starred）机制彻底清理

前置：同日 `2146-userinfo-slowness-diagnosis.md`（诊断）、`2200-userinfo-slowness-fix.md`（移除 GitHub 外呼 + 本地头像）。用户随后要求把星标残留展示与字段一并清理。

## 任务目标

彻底移除上游 HUSTOJ 的 GitHub 点星彩蛋残留：页面星标展示、字段读取、初始化脚本中的列定义。

## 所做改动

| 文件 | 改动 |
|---|---|
| `src/web/pages/user/userinfo.php` | 删除 `$starred = $row['starred'];` |
| `src/web/theme/user/userinfo.php` | 删除排名旁的 star icon（含 active 判断与 title），保留"排名 N"文本 |
| `src/web/pages/submission/status.php` | 两处 SELECT 字段列表移除 `users.starred`；删除用户名前后 ⭐ 的展示块 |
| `src/install/db.sql` | `users` 表删除 `starred` 列定义 |

清理后全仓库 `grep starred` 零引用。

## 验证方式与结果

- `php -l`：3 个改动 PHP 文件全部通过。
- rsync 同步 3 个 PHP 文件到 `/home/judge/src/web`（db.sql 为安装资源，不随 web 同步）。
- 浏览器（admin 登录态）：
  - userinfo 200/8ms，HTML 无 star/星标/starred 残留，DOM 无 star icon，"排名 1"正常，本地头像正常。
  - status.php 200/7ms、`?showsim=1` 200，均无 ⭐/starred、无 Fatal/Warning。

## 遗留问题 / 后续建议

- **运行实例数据库 `users.starred` 列仍在**（值全为 0，代码已不读取，保留无害）。如需与 db.sql 完全一致，可执行 `ALTER TABLE users DROP COLUMN starred;`——属破坏性 schema 变更，待用户确认后执行。
- 既有问题未动：模板"提交列表"链接 `/status.php` 404；`runPlatformSpider` 死代码；`mysql_query_cache` 执行 UPDATE；登录日志展示 password 列。