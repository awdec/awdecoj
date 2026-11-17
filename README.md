# HUSTOJ-lite

HUSTOJ-lite 是基于 HUSTOJ 精简维护的在线评测系统。当前版本保留题库、代码提交、判题、比赛、排名、后台管理和基础用户资料，采用 PHP Web 端、C/C++ 判题核心与 MySQL/MariaDB 数据库。

## 当前功能

- 用户注册、登录、资料修改与权限管理。
- 题库浏览、题目提交、编译错误与运行结果查看。
- ACM/OI 比赛、排名、提交状态与统计。
- 成就系统：比赛前三与月度之星以 🥇🥈🥉 记录在用户信息页头像下方，由每日 00:00 的 cron 结算（`src/install/settle.php`）。
- 后台题目、公告、用户与比赛管理。
- 本机判题：`judged` 负责调度，`judge_client` 负责编译、运行和结果写回。
- 相似度检测与代码对比工具。


## 目录

```text
.
├── deploy.sh                 # 推荐部署入口
├── install.sh                # Ubuntu 安装脚本
├── uninstall.sh              # 安全卸载脚本
├── data/                     # 题目测试数据目录，初始为空
├── etc/                      # 判题配置示例
├── docs/                     # 项目说明
└── src/
    ├── core/                 # 判题核心与相似度检测
    ├── install/              # 当前部署使用的最小资源
    └── web/                  # PHP 站点、模板和后台
```

## 部署

建议在干净的 Ubuntu 22.04 或 24.04 上执行。脚本会安装 Nginx、PHP-FPM、MariaDB、memcached、编译环境并注册判题服务。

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

部署完成后访问 `http://服务器IP/`，并检查：

```bash
sudo systemctl status hustoj-judged --no-pager
sudo systemctl status nginx mariadb --no-pager
```

## 卸载

默认卸载仅移除 HUSTOJ 的 systemd 服务、cron 任务和 Nginx 站点配置，保留数据库、题目数据、上传文件与备份：

```bash
sudo bash uninstall.sh
```

如需删除所有 HUSTOJ 数据，请先备份，再明确执行：

```bash
sudo bash uninstall.sh --purge
```

脚本不会自动移除 Nginx、MariaDB、PHP-FPM 等共享系统软件包，也不会回滚 PHP 全局配置。
安装时被移除的 Nginx 默认站点没有备份；卸载后请按服务器实际需要手工启用其他站点。

如需移除本次部署引入的 HUSTOJ 资源和软件包，可使用受管卸载：

```bash
sudo bash uninstall-full.sh
```

新版安装会记录本次新增的软件包和资源；卸载仅清理这些记录项，不运行 `autoremove`，不会删除开发环境或共享服务。旧部署没有清单时，脚本仅清理可明确识别的 HUSTOJ 服务与文件。

## 注意

- 默认使用本机判题，不启用 Docker。
- `src/web/include/db_info.inc.php` 是全局配置；部署脚本会写入数据库连接信息。

## 相关文档

- [部署说明](docs/deployment.md)
- [安装资源说明](docs/install-resources.md)
- [技术架构](docs/technology-architecture.md)
- [Web 文件说明](docs/web-php-files.md)
