# 本机部署测试可行性评估

## 任务目标

评估在当前开发机上直接运行 `deploy.sh` 做部署测试的可行性与影响面。本次为只读评估，未执行任何部署操作。

## 本机状态（只读检查所得）

| 项目 | 状态 |
| --- | --- |
| 系统 | Ubuntu 22.04.5 LTS，systemd，GNOME 桌面（日常使用机） |
| 资源 | 16 核 / 13 GB 内存 / 397 GB 空闲磁盘，远超脚本建议的 2 核 4 GB 20 GB |
| LEMP 栈 | nginx、mariadb-server、php8.1-fpm、memcached 均已安装且 active；docker.io 也在运行 |
| 编译器包 | install.sh 清单中除 similarity-tester 外全部已安装（mono-devel、octave、r-base、gnucobol、gnustep、golang、guile、clang、fp-compiler 等） |
| PHP 配置 | php.ini 的 upload/post=500M、timezone=Asia/Shanghai，www.conf 的 max_children=128、terminate_timeout=128、backlog=4096 —— 全部已是 install.sh 的目标值 |
| vm.swappiness | 100（oomsaver.sh 的设定值） |
| 端口 | 80 空闲（nginx 无启用站点，sites-available/default 保留）；3306/11211 仅本机监听；8080 为无关的 uvicorn 服务 |
| OJ 应用层 | judge 用户、UID 1536、/home/judge、hustoj-judged 服务、/etc/cron.d/hustoj、安装状态目录均不存在 |
| 权限/虚拟化 | 用户在 sudo/docker/lxd 组，sudo 需密码；/dev/kvm 可用；multipass/lxd/qemu 均未安装 |

**关键判断：本机此前完整部署过 OJ 并已卸载**（PHP 配置、swappiness、全套编译器是残留证据），应用层已清理干净，系统层保留。本机实质上是一个现成的 OJ 测试环境。

## 直接部署的边际改动（很小）

1. apt 基本只补 similarity-tester（失败则走源码编译，make.sh 有 fallback）。
2. 创建 judge 用户（UID 1536 空闲，满足新加的强校验）并同步仓库到 /home/judge。
3. MariaDB 创建或复用 jol 库、创建 hustoj 用户、写入管理员。
4. 注册 nginx hustoj 站点（80 端口）、hustoj-judged systemd 服务、cron 任务。
5. 生成 judge.conf 与 db_info.inc.php。

## 风险与注意事项

- **旧数据库未知**：卸载默认保留数据库，MariaDB 中可能仍有旧 jol 库。若存在，部署会复用并执行 apply_schema_fixes（改 solution/news 数据）、重置 admin 密码。需 sudo 登录后先确认并按需备份。
- **桌面副作用**：bak.sh 每日 `journalctl --vacuum-time=7d` 会清除 7 天前的系统日志（不可逆）；oomsaver 每小时调 swappiness/oom_score_adj；judged 每次启动追加 iptables 规则。若只测判题功能，可在部署后注释 /etc/cron.d/hustoj 的两条任务规避。
- sudo 需密码，deploy.sh 的 sudo 重执行会正常提示。
- 8080 的 uvicorn 与 OJ 无端口冲突；nginx 当前无站点，部署不影响现有 Web 服务。

## 回滚路径

- `uninstall.sh --purge` 或 `uninstall-full.sh` 可移除应用层资源。
- 由于 LEMP 栈与编译器均为预装，install.sh 的包差分清单会很小，uninstall-full 不会误删现有栈。
- PHP 全局配置不回滚，但本机已是目标值，无实际差异。

## 替代方案对比

| 方案 | 优点 | 代价 |
| --- | --- | --- |
| 本机直接部署 | 环境 90% 就绪，最快验证判题/Web/权限改动 | 桌面副作用（日志清理、cron、iptables）；旧库需先确认 |
| multipass VM | 干净环境、可快照回滚、零桌面影响，适合反复测试安装/卸载脚本本身 | 需 sudo 安装 multipass；VM 内全量 apt 安装耗时较长 |
| LXD 特权容器 | 轻量、隔离 | lxd 未安装；judged 的 mount --bind 需 security.privileged=true，保真度不如 VM |
| 普通 Docker 容器 | docker 已装 | install.sh 依赖 systemd，不适用 |

## 结论与建议

**可行性高**。本机就是为这套系统准备过的测试环境，直接部署的增量改动小、回滚路径完整。

- 目标是验证判题功能、Web 流程、本轮安全改动 → 本机直接部署最快；部署前用 sudo 确认旧 jol 库，按需注释 cron。
- 目标是反复验证安装/卸载脚本本身 → multipass VM 更合适（/dev/kvm 可用）。

按 AGENTS.md 要求，实际执行部署前必须获得用户明确确认。