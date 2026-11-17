# 部署说明

## 适用环境

- Ubuntu 22.04 或 Ubuntu 24.04。
- root 权限或可用 `sudo` 的用户。
- 建议 2 核 CPU、4 GB 内存与 20 GB 磁盘。
- 建议使用干净的虚拟机；部署会修改 Nginx、MariaDB、PHP-FPM、systemd 与 cron。

## 部署前检查

项目根目录应包含：

```text
install.sh
deploy.sh
data/
src/web/include/db_info.inc.php.example
src/install/db.sql
src/install/judge.conf
src/install/java0.policy
src/core/make.sh
```

`data/` 可以为空，但目录必须存在。仓库只携带 `db_info.inc.php.example` 模板；
`install.sh` 会在部署时从模板生成 `db_info.inc.php` 并写入数据库连接信息。

## 一键部署

```bash
cd /path/to/HUSTOJ-lite
bash deploy.sh \
  --db-name jol \
  --db-user hustoj \
  --db-pass YourDbPassword \
  --admin-user admin \
  --admin-pass YourAdminPassword \
  --admin-email admin@example.com \
  -y
```

部署脚本会先安装系统依赖（含 `rsync`），再把仓库**镜像同步**到 `/home/judge`，随后初始化数据库、编译判题核心、配置 Web 服务并注册 `hustoj-judged` 服务。

镜像同步会删除目标端多余的代码文件（如目录重组前的旧页面、旧 `template/`），但运行时数据与配置受保护，不会被覆盖或删除：`data/`、`etc/`、`run*`、`log/`、`backup/`、`problem_pdf/`、`client*.pid`、`src/web/upload/`（用户上传）、`src/web/admin/msg/`、`src/web/image/bg.url`、`src/web/SaaS/`、`src/web/include/db_info.inc.php`。`.git`、`node_modules` 与开发期产物 `AGENTS.md`、`docs/`、`report/` 不部署到生产服务器，旧部署残留的这三项会被定点清理；`src/` 与安装/卸载脚本保留。

凭据文件 `/root/zstuoj-deploy-credentials.txt` 在安装**成功后**才写入；安装失败时不产生凭据文件，可重新运行部署（数据库密码与管理员密码会重新生成并写入）。

## 部署后检查

```bash
sudo systemctl status hustoj-judged --no-pager
sudo systemctl status nginx mariadb --no-pager
sudo tail -n 50 /var/log/nginx/hustoj.error.log
```

浏览器访问：

```text
http://服务器IP/
```

## 卸载

运行根目录的 `uninstall.sh` 可停止并移除 `hustoj-judged` 服务、judge 用户的出站网络限制 iptables 规则、HUSTOJ cron 任务及 Nginx 站点配置。默认保留 `/home/judge`、数据库、题目数据、上传文件和备份：

```bash
sudo bash uninstall.sh
```

`--purge` 会额外删除 `/home/judge`、日志、HUSTOJ 数据库、数据库用户和 `judge` 系统用户，且不可恢复：

```bash
sudo bash uninstall.sh --purge
```

为避免影响同一服务器上的其他应用，卸载脚本不会自动删除 Nginx、MariaDB、PHP-FPM、memcached、cron 或 Docker，也不会回滚安装脚本修改过的 PHP 全局配置。
安装脚本移除过 Nginx 默认站点但未保存其原始内容，因此卸载后需按服务器实际需要手工启用其他站点。

### 受管卸载

新版 `install.sh` 会记录本次部署新增的软件包、数据库、用户与安装目录。`uninstall-full.sh` 仅清除这些记录项及 HUSTOJ 专属服务、配置、日志和判题工具，不运行 `apt autoremove`，也不会删除共享的 APT 软件源、MariaDB 数据目录/账户或其他开发工具：

```bash
sudo bash uninstall-full.sh
```

旧部署没有资源清单时，脚本会保守地保留数据库、`/home/judge`、`judge` 用户和系统软件包，只移除能明确识别为 HUSTOJ 的资源。

`uninstall-full.sh` 清理的判题二进制包含 `sim_text`，并会移除 `install.sh` 创建的 `gmcs`/`lua`/`luac`/`f95` 符号链接（仅当链接仍指向安装时的目标，避免误删用户自有文件）。重复部署不会丢失首次部署的记录：数据库/用户/目录的创建标志与新增软件包清单会跨部署继承合并。

## 验收

1. 使用管理员账号登录。
2. 在后台「题目-导入」页（`admin/problem/problem_import.php`）导入一道 FPS 题目（.xml 或含 .xml 的 .zip），或在「题目-新增」页手工添加。
3. 将测试数据放入 `/home/judge/data/<problem_id>/`（手工放置时权限要求见下文「判题安全与数据权限」）。
4. 提交一个正确程序，确认结果为 AC。
5. 提交一个错误程序，确认结果为 WA、CE 或 RE。

## 运维

重新编译判题核心：

```bash
cd /home/judge/src/core
sudo ./make.sh
sudo systemctl restart hustoj-judged
```

默认 cron 任务包含每日备份（00:01）、内存保护（每小时）与成就结算（每日 00:00）。当前版本不包含打卡、AI 队列或 Docker 判题。

### 成就结算

`/etc/cron.d/hustoj` 中的 `0 0 * * * root /usr/bin/php ${INSTALL_HOME}/src/install/settle.php` **每天 00:00 执行一次**，按顺序做三件事：

1. **比赛前三**：结算 `end_time < 今日 00:00:00`、尚未结算、公开（`defunct='N'`、`private=0`、无密码）、允许看榜（`contest_type & 20 = 0`、标题不含 NOIP 关键词）的比赛，按 ACM 口径（解题数降序、罚时升序，与 `pages/contest/contestrank.php` 共用 `include/contest_rank_lib.php`）取前三名，分别记 🥇🥈🥉，写入 `achievement(kind=1, ref_id=contest_id)`。
   - 条件用「今日 00:00 之前且未结算」而非「恰好前一天」：正常日子等价于结算昨日结束的比赛，**漏跑一天次日会自动补发**，首次运行也会补发全部历史比赛。
   - **仍有非终态提交的比赛本次跳过**（`result < 4` 或 `result in (15,16,17)`，即待判/重判/编译/运行/提交中/远程待判），次日重试，避免榜单未定就发错牌。
   - 解题数为 0 的用户与 `$OJ_RANK_HIDDEN` 中的用户不发牌。
   - 名次按赛后完整榜单计算，不受封榜期（`OJ_RANK_LOCK_PERCENT`/`OJ_RANK_LOCK_DELAY`）影响。
2. **月度之星（仅每月 1 日）**：先把 `users.month_ac` 重算为**上月完整窗口**的值（补上月最后一天），再按该字段降序取前三（排除隐藏用户、`month_ac=0`、`defunct='Y'`），写入 `achievement(kind=2, ref_id=YYYYMM)`。并列时按 `user_id` 升序，结果确定。
3. **当月计数重算**：把 `users.month_ac` 重算为**当月窗口**的值。月初当月刚开始 → 全为 0，等价于「结算后清空」，当天起即开始累计新月计数。

`users.month_ac` 是**派生字段**（当月首次 AC 的去重题数），每次运行按窗口用一条 `UPDATE users LEFT JOIN (聚合)` 重算，不做增量累加：因此天然抗 rejudge、抗删提交/改判，也不会因 `firstAC` 触发器只置 1 不归零而重复计数。口径与首页本月之星一致——`result=4 and first_time=1`（**历史首次** AC，同题跨月只计一次）、`problem_id>0`，并排除 NOIP 关键词与禁榜（`contest_type & 20`）比赛的提交。

历史月份补发：除当月外的未结算月份用同口径聚合直接补发（每月 1 日的上月由第 2 步按字段结算，不重复处理）。

脚本幂等：唯一键 `(kind, ref_id, place)` + `insert ignore`，重复运行不会重复发牌。启动时执行 `CREATE TABLE IF NOT EXISTS achievement` 与 `ALTER TABLE users ADD COLUMN IF NOT EXISTS month_ac`（MariaDB 语法），因此**已有部署无需手工建表/加列**（`install.sh` 对已存在的数据库会跳过 `db.sql` 导入）。

手工触发与查看结果：

```bash
sudo php /home/judge/src/install/settle.php
mysql jol -e "select * from achievement order by kind, ref_id, place"
mysql jol -e "select user_id, month_ac from users order by month_ac desc"
```

注意：空比赛或无首次 AC 的月份不会产生记录，因此每次运行都会重新扫描这些比赛/月份（各一条索引查询，开销可忽略）。结算与 00:01 的 `bak.sh` 相邻，`mysqldump` 会锁表，用户量极大时留意两者耗时重叠。

## 判题安全与数据权限

- `judge` 系统用户的 UID 必须为 1536（判题核心硬编码）。`install.sh` 会校验：UID 被其他用户占用或已有 `judge` 用户 UID 不符时直接报错退出，需先手工处理。
- 测试数据（`/home/judge/data/`）归 `www-data:www-data`，目录权限 751、文件权限 640。选手代码的运行身份 `judge` 只能穿透目录、不能读取文件，答案不会泄露给提交者；Web 端以属主身份管理数据，`judge_client` 以 root 读取并拷贝数据。
- 通过后台上传的数据会自动按上述权限创建。手工放置数据（含 SPJ 程序）后请执行：

```bash
sudo find /home/judge/data -type d -exec chmod 751 {} +
sudo find /home/judge/data -type f -exec chmod 640 {} +
sudo find /home/judge/data -mindepth 1 -exec chgrp www-data {} +
```

- SPJ/TPJ/UPJ 程序由 `judge_client` 在每次执行前临时授予 `judge` 组读执行权限，执行结束后自动回收为 640，无需手工保持可执行位。
- 每日备份（`bak.sh`）以 `umask 077` 生成，仅 root 可读。
- 隔离模型的细节与残留风险见 `technology-architecture.md` 的「安全提示」。

客户端 IP 只取 Web 服务器写入的 `REMOTE_ADDR`，不再采信 `X-Forwarded-For`、
`X-Real-IP` 等客户端可控请求头（防止伪造 IP 绕过比赛子网限制）。默认 Nginx 直连
客户端的部署不受影响；若置于反向代理/CDN 之后，需自行在可信代理层还原真实客户端
地址到 `REMOTE_ADDR`，否则所有请求会被视为来自代理 IP。
