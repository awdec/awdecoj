# HUSTOJ-lite

HUSTOJ-lite 是基于 HUSTOJ 精简维护的在线评测系统。当前版本保留题库、代码提交、判题、比赛、排名、后台管理和基础用户资料，采用 PHP Web 端、C/C++ 判题核心与 MySQL/MariaDB 数据库。

## 当前功能

- 用户注册、登录、资料修改与权限管理。
- 题库浏览、题目提交、编译错误与运行结果查看。
- ACM/OI 比赛、排名、提交状态与统计。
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
- `src/web/frontend/` 是前端构建期工程（Node 22 + Vite 多入口），产物输出到 `src/web/static/app/`；构建只在 CI/开发机执行，**生产机不安装 Node**。
- `src/web/include/frontend_v2.inc.php` 是页面级灰度开关配置，默认全关、不入库；模板见 `frontend_v2.inc.php.example`。
- **W1 已落地**（默认关闭、不影响线上）：`src/web/api/v1/` 提供 `session` / `home` / 判题状态 DTO 四个 JSON 端点；`include/home_dto.php`、`include/submission_dto.php` 收口数据构造与权限判定；`theme/index_v2.php` 是 `frontend_v2.home` 命中时的新版首页（Vue 交互岛屿 + 服务端首屏）。详见 [前端重构分批落地计划](docs/frontend-modernization-batches.md) 与 [W0/W1 资产索引](docs/w0-baseline/README.md)。
- **W2 已落地**（默认关闭、不影响线上）：B5 题目列表与 B6 题目详情/内容渲染链新增 `api/v1/problems.php` / `api/v1/problem.php`、`include/problem_list_dto.php` / `problem_dto.php`、`theme/problem/{problemset,problem}_v2.php` 与 `frontend/src/app/{problemset,problem}.ts`；首屏服务端输出、无 JavaScript 可读，Markdown 经 DOMPurify → DOMParser → DocumentFragment 消毒后注入，零 `innerHTML`。灰度开关为 `frontend_v2.problemset` / `frontend_v2.problem`，关闭时 3 页 HTML 与 W0 基线逐字节一致。验收与 dev 边界见 [W2 工作报告](report/2026-11-21/1617-w2-completion.md) 与 [黑盒验收归档](docs/w0-baseline/baseline-data/2026-11-21-w2-verification.txt)。
- 前端源码改动后须在 CI/开发机执行 `cd src/web/frontend && npm ci && npm run build`，并把 `src/web/static/app/` 产物随发布包同步；生产机不安装 Node。
- **B2 组件库与 G2 观测（2026-11-21 补齐，默认关闭、不影响线上）**：`src/web/frontend/COMPONENTS.md` 与 `.storybook/` 提供 22 个 `.oj-v2` 作用域组件、23 个 story、组件级 axe 与 37 张视觉回归基线；`src/web/api/v1/telemetry.php` + `src/web/frontend/src/app/telemetry.ts` + `docs/w0-baseline/scripts/monitor-dashboard.py` 组成 Web Vitals / 异常遥测 → 看板 → 告警链路（M1–M13、A-* 规则）。监控规格见 [13](docs/w0-baseline/13-monitoring-dashboard.md)，门禁判定见 [14](docs/w0-baseline/14-g2-metrics.md)，依赖评审见 [15](docs/w0-baseline/15-b2-dependency-review.md)。
- **当前门禁状态**：G1 已书面签认通过；**G2（B3 → W2）已于 2026-11-21 12:14 由项目所有者书面签认「采用分支 2」→ 有条件放行，W2（B5/B6）解锁可开工**。依据为分批计划 §5 B3 验收标准的 OR 分支 2「与经批准的服务端基线偏差有整改项」：签认记录见 [11 §9](docs/w0-baseline/11-review-signoff.md) 与 [`2026-11-21-g2-branch2-signoff.json`](docs/w0-baseline/baseline-data/2026-11-21-g2-branch2-signoff.json)，整改项见 [16 · L11（已签认）](docs/w0-baseline/16-l11-remediation.md)，判定书见 [14 §2.2](docs/w0-baseline/14-g2-metrics.md)。**这是有条件放行，不是性能达标**：dev 预演 LCP p75 7592 ms > 2500 ms、分支 1 仍记 FAIL（03 §8 阈值未改，复核顺延 B11 退场后），`A-LCP` 保持启用、看板继续如实显示超标；V5 造数 / 生产只读观测 / 真实灰度窗口 / V4 / P7 保留为**生产全量放量与 W5 终验**的独立前置（不免除、不伪造、不视为已测），**生产全量灰度未放行**。

## 相关文档

- [部署说明](docs/deployment.md)
- [第二套（开发）实例](docs/development-instance.md)
- [安装资源说明](docs/install-resources.md)
- [技术架构](docs/technology-architecture.md)
- [Web 文件说明](docs/web-php-files.md)
- [前端现代化重构方案](docs/frontend-modernization-plan.md)
- [前端重构分批落地计划](docs/frontend-modernization-batches.md)
- [W0/B0 基线冻结与回归资产](docs/w0-baseline/README.md)
- [回滚演练手册 v2](docs/w0-baseline/10-rollback-drill.md)
- [前端工程底座（W0/B1）](src/web/frontend/README.md)
