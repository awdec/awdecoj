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

部署脚本会将项目同步到 `/home/judge`，安装系统依赖，初始化数据库，编译判题核心，配置 Web 服务并注册 `hustoj-judged` 服务。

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

## 验收

1. 使用管理员账号登录。
2. 在后台导入一道题目。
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

默认 cron 任务仅包含每日备份与内存保护。当前版本不包含打卡、AI 队列或 Docker 判题。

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
