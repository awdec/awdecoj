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

镜像同步会删除目标端多余的代码文件（如目录重组前的旧页面、旧 `template/`），但运行时数据与配置受保护，不会被覆盖或删除：`data/`、`etc/`、`run*`、`log/`、`backup/`、`problem_pdf/`、`client*.pid`、`src/web/upload/`（用户上传）、`src/web/admin/msg/`、`src/web/SaaS/`、`src/web/include/db_info.inc.php`。`.git`、`node_modules` 与开发期产物 `AGENTS.md`、`docs/`、`report/` 不部署到生产服务器，旧部署残留的这三项会被定点清理；`src/` 与安装/卸载脚本保留。

**前端构建产物（B1 起）**：`src/web/static/app/`（含 `manifest.json` 与内容 hash 资源）属发布包内容，随 `src/` 一起同步到生产；`src/web/frontend/node_modules/` 已被排除，生产机不安装 Node、不执行 `npm ci` / `npm run build`。当前 rsync 用默认全包含语义**隐式**同步 `static/app/`，并未设置显式 `--include` 规则；按 [AGENTS.md](../AGENTS.md)「安装/卸载脚本默认冻结」约定，显式规则与 dev 完整 rsync 演练列为**待用户人为指定**的待办（见 [09 决策记录](w0-baseline/09-decision-record.md) D2），本批不修改脚本。

凭据文件 `/root/zstuoj-deploy-credentials.txt` 在安装**成功后**才写入；安装失败时不产生凭据文件，可重新运行部署（数据库密码与管理员密码会重新生成并写入）。

## 前端构建产物（B1 起）

前端渐进重构的工程底座位于 `src/web/frontend/`（Vite 多入口 + TypeScript），构建产物输出到 `src/web/static/app/`：

```text
src/web/static/app/
├── manifest.json                 # 入口清单，PHP 侧 loader 读取
└── assets/
    ├── home-<hash>.js / .css
    ├── problemset-<hash>.js
    └── problem-<hash>.js
```

- **构建只在 CI / 开发机执行**：`cd src/web/frontend && npm ci && npm run build`，Node 22 LTS；生产机不安装 Node、不执行构建。
- **产物随发布包交付**：PHP 侧 `src/web/include/frontend_v2.php` 读取 `manifest.json`，按页面级开关决定是否注入资源；开关全关时输出与旧模板完全一致。
- **产物目录不手工修改**；`manifest.json` 使用非隐藏文件名，避免 nginx `location ~ /\.(?!well-known).*` 拒绝规则。内容 hash 资源保留上一稳定版本以支持「切回上一版产物」回滚。
- **开关配置**：仓库只提交 `src/web/include/frontend_v2.inc.php.example`；真实配置由部署时按环境生成、不入库，默认全关，生产与 dev 相互独立。
- 命令与体积预算见 [前端工程底座](../src/web/frontend/README.md)；验收与回滚见 [W0/B0 资产索引](w0-baseline/README.md) 与 [10 · 回滚演练手册](w0-baseline/10-rollback-drill.md)。

## /api/v1 端点（W1 / W2 起）

新增扁平 PHP 端点位于 `src/web/api/v1/`（D1：资源 ID 走 query 参数，不新增 nginx rewrite）：

| 逻辑资源 | 物理文件 | 批次 | 说明 |
|---|---|---|---|
| `GET /api/v1/session` | `session.php` | B3 | 会话摘要，不返回完整 SESSION |
| `GET /api/v1/home` | `home.php` | B3 | 首页 DTO（近期比赛 / 轮播 / 本月之星） |
| `GET /api/v1/submissions/{id}` | `submission.php?sid=` | B4 | 单条状态 DTO |
| `POST /api/v1/submissions/status:batch` | `submission-status-batch.php` | B4 | 批量状态，最多 200 项 |
| `POST /api/v1/telemetry` | `telemetry.php` | G2 | 前端 Web Vitals / 异常遥测接收，按天写 JSONL；事件与字段白名单、脱敏、`private, no-store` |
| `GET /api/v1/problems` | `problems.php` | B5 | ProblemListDTO：分页/筛选走 query，纯文本字段（模板/前端转义），不引入共享缓存 |
| `GET /api/v1/problems/{id}` | `problem.php?id=1000` | B6 | ProblemDTO：题面 sections、PDF 元信息、练习/比赛权限与 NOIP 统计掩码均由服务端判定（D1 逻辑→物理映射） |

- **缓存隔离（D5）**：所有 `/api/v1/*` 端点不引入 `include/cache_start.php`，统一由 `src/web/include/submission_dto.php` 的响应层声明 `Cache-Control: private, no-store, max-age=0` 与 `Content-Type: application/json; charset=utf-8`。
- **权限**：状态 DTO 的 `visibility` 字段全部由服务端判定（复用 `$OJ_PUBLIC_STATUS`、提交所有者、`source_browser`、NOIP 与 `contest_locked`），前端不得推断；DTO 不返回 `solution` 整行。
- **旧端点不变**：`api/status-ajax.php` 的默认 CSV 文本协议与 `?t=json` 分支保持原样；`api/session.php` 的保活 iframe 与 `theme/js.php` 的 `#csrf` 注入在 B10 之前不迁移（D6）。
- 契约见 [05 · OpenAPI](w0-baseline/05-api-v1-openapi.yaml)，前置整改与权限约束见 [12 · W1 前置整改复核](w0-baseline/12-w1-precondition-review.md)。

**W1 服务端 DTO 与新版首页模板**（2026-11-21 收尾补充）：

| 文件 | 作用 |
|---|---|
| `src/web/include/home_dto.php` | HomeDTO / SessionDTO 构建层：把旧 `theme/index.php` 直连 SQL 的「本月之星 / 近期比赛 / 轮播探测」收回服务端，模板不再拼 SQL；`home_v1_build()` 供 `api/v1/home.php` 与新版模板共用。 |
| `src/web/include/submission_dto.php` | W1 统一响应层（`submission_v1_send` / `submission_v1_error`）、SubmissionDTO 白名单与 `visibility` 服务端判定；所有 `/api/v1` 端点经它输出。 |
| `src/web/theme/index_v2.php` | `frontend_v2.home` 命中时由 `theme/index.php` 切换的新版首页模板；首屏全部服务端输出、内容置于 `.oj-v2` 作用域，Vue 只做轮播/倒计时交互岛屿。 |
| `src/web/frontend/src/app/home.ts` | 首页交互岛屿入口；产物为 `static/app/assets/home-<hash>.js`。 |

- **页面级开关**：`frontend_v2.inc.php` 中 `pages.home = true` 才灰度首页；关闭即回旧模板（R1）。开关只影响呈现，不参与授权判断。
- **产物必须与源码同步**：`src/web/frontend/src/` 任何改动后须在 CI/开发机 `npm ci && npm run build`，并把 `static/app/` 随发布包同步；生产机不构建。W1 曾出现「源码已写完但产物仍是 B1 占位版（home JS 仅 1 B）」导致灰度页交互不生效，已由 [`verify-w1.py` T7](w0-baseline/README.md) 补上产物内容校验。
- **回滚**：产物按内容 hash 保留上一稳定版本（`emptyOutDir: false`），真实「两版产物切换」演练见 [10 · 回滚手册 §4/§7](w0-baseline/10-rollback-drill.md)。
- 未闭环验收项（47 条 301 HTTP 实测、真实数据规模端到端判题与压测、P7 补丁灰度、**生产 Web Vitals p75 与真实灰度窗口**）见 [12 §5](w0-baseline/12-w1-precondition-review.md) 与 [14 · G2 判定书](w0-baseline/14-g2-metrics.md)，不伪造实测数据。

**W2（B5/B6）服务端 DTO、新版模板与灰度开关**（2026-11-21 收尾补充）：

| 文件 | 作用 |
|---|---|
| `src/web/include/problem_list_dto.php` | B5 ProblemListDTO 纯函数层与查库 build；复刻旧列表的筛选优先级（`search > title > algorithm > source > resource > all`）、`page_cnt=50`、`LIMIT offset,50`、三分支隐藏题规则与 `MIN(result)>=4` 的 AC/尝试状态。**不返回** `$view_problemset` 的拼好 HTML 行。 |
| `src/web/include/problem_dto.php` | B6 ProblemDTO 纯函数层与查库 build；练习/比赛权限、`private='1'` 比赛、`contest_problem.num`、`problem_locked()` 与 NOIP `stats_masked` 全部服务端判定；`hint` 经 `bbcode_to_html()` 标记 `html_sanitized`。 |
| `src/web/theme/problem/problemset_v2.php` | B5 新版列表模板；首屏服务端输出筛选栏/表格/分页/空态，无 JavaScript 时仍可读；320px 表格转摘要卡片；初始数据岛用 `JSON_HEX_TAG/AMP/APOS/QUOT`。 |
| `src/web/theme/problem/problem_v2.php` | B6 新版详情模板；**在任何输出之前**等价复刻 `statement_pdf=1` 的 PDF 直出与 404，题面首屏以 `<pre class="oj-pd-raw">` 纯文本输出，保留 `#description` 锚点与 `$OJ_AINO` 反作弊脚本。 |
| `src/web/frontend/src/app/problemset.ts` / `problem.ts` | W2 渐进增强入口（原生 DOM，非 Vue 岛屿）；产物为 `static/app/assets/{problemset,problem}-<hash>.js`，与 `telemetry` 共享 chunk。 |

- **页面级开关**：`frontend_v2.inc.php` 中 `pages.problemset = true` / `pages.problem = true` 分别灰度题目列表与详情页；关闭即回旧模板（R1），3 页 HTML 与 `pre-b1-html` 基线零差异已由 `verify-w2.py` T1 实测。开关只影响呈现，不参与授权判断。
- **渲染链**：Markdown/MathJax/代码高亮/复制沿用 `theme` 目录既有全局脚本，B5/B6 专用 CSS 内联在 PHP 模板，**均不进 Vite 产物**，以守住 98 KiB 混合期预算；`check:bundle` 实测新增资源 raw **90,110 B / 上限 100,352 B**。前端注入内容一律经 `DOMPurify.sanitize()` → `DOMParser` → `DocumentFragment`，零 `innerHTML`。
- **PDF 权限**：PDF 直出在 v2 模板首个 PHP 块，早于任何 HTML 输出；题目不存在时旧入口仍由 `theme/error.php` 结束，行为不变。
- **dev 边界（不伪造）**：dev 的 `problem` 表为空（V5 造数受阻），`/api/v1/problems.php` 实测 `items=[] / total=0`、`/api/v1/problem.php?id=1000` 为 404。B6 真实题面首屏、PDF 权限与懒加载、恶意 Markdown/BBCode 样本、私有题/比赛题权限、NOIP 统计隐藏、管理员内联编辑与真实数据行回归的 HTTP 实测顺延，由 `verify-b5.php` / `verify-b6.php` 契约单测与 `verify-w2.py` 黑盒脚本覆盖。

**G2 遥测端点的部署注意事项**（2026-11-21 补齐）：

- 端点写入 `src/web/var/telemetry/YYYY-MM-DD.jsonl`，该目录须允许 **PHP-FPM 运行用户**（dev 为 `www-data`）写入；本轮用 `setfacl -m u:www-data:rwx` + 默认 ACL 对 dev 目录精确授权，**未写入任何安装/卸载脚本**（AGENTS.md 默认冻结）。生产部署前须另行评审目录属主、容量上限与日志轮转策略。
- 隐私约束：不记录源码、stack、token、密码、cookie、Authorization、POST body 与表单内容；URL 只保留 path；客户端 IP 只取 `REMOTE_ADDR` 且以 `ip_hash` 入档。详见 [13 §3](w0-baseline/13-monitoring-dashboard.md)。
- 看板与告警：`python3 docs/w0-baseline/scripts/monitor-dashboard.py`（生成 `dashboard/index.html` + `alerts.json`）、`--selftest`（规则演练）、`--fail-on-alert`（值守，有 critical 退出 1）；可选 `OJ_ALERT_WEBHOOK`，**默认不外发**。
- **门禁状态**：G2 已于 2026-11-21 12:14 由项目所有者书面签认「采用分支 2」→ **有条件放行、W2（B5/B6）解锁**；签认记录 [11 §9](w0-baseline/11-review-signoff.md)、判定 [14 §2.2](w0-baseline/14-g2-metrics.md)、整改项 [16 · L11（已签认）](w0-baseline/16-l11-remediation.md)。**生产全量灰度仍未放行**：dev 预演 LCP p75 7592 ms > 2500 ms、分支 1 仍记 FAIL（阈值未改，复核顺延 B11 退场 Semantic UI 后），`A-LCP` 保持启用、不静默不调参、看板继续如实显示超标；V5 造数、生产只读观测、真实灰度窗口（M9/M10/M12）、V4 301 实测与 P7 补丁灰度为**生产放量与 W5 终验的独立前置**，不因签认免除，**部署侧不得据 dev 预演值宣称性能达标或据此全量放量**。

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

`make.sh` 默认安装到 `/usr/bin`；用 `INSTALL_DIR=/usr/local/bin ./make.sh` 可装到别处（第二套开发实例即用此方式避免覆盖生产二进制，详见 [第二套（开发）实例](development-instance.md)）。

默认 cron 任务包含每日备份（00:01）与内存保护（每小时）；安装时还会注册状态页计数预热（每 5 分钟），但 2026-11-19 状态页窗口化后预热不再被需要，现有实例已将该行注释暂停（可恢复）。当前版本不包含打卡、AI 队列、成就结算或 Docker 判题。

容量调优（`install.sh` 自动应用，依据 2026-11-18 五百人压测，见 `report/2026-11-18/1905-perf-500users.md`）：Nginx `worker_connections 4096`（默认 768 在 500 并发突发下耗尽）；PHP-FPM `pm.max_children=128 / start_servers=16 / min_spare=8 / max_spare=32`（默认 spare 过小导致突发爬坡排队）。状态页自 2026-11-19 起仅考虑最新 10000 条提交（窗口条件 `solution_id > MAX(solution_id)-10000` 作用于全部视图），任何过滤的计数与扫行都被限制在 ≤1 万行，直接 COUNT 精确且毫秒级，不再依赖 SWR 缓存/分块计数/预热。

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
