# 第二套（开发）实例

本机可以同时跑两套互不干扰的 HUSTOJ-lite：**生产实例**对外服务，**开发实例**只监听 `127.0.0.1`，用于改代码、造数据、反复判题。

## 为什么可以并存

判题链路本身就是多实例设计，不需要改一行代码就能起第二套：

- `judged` 的 `main()` 接收第一个参数作为判题主目录（默认 `/home/judge`），`chdir` 后所有相对路径（`etc/judge.conf`、`run*`、`log`）都基于它解析。
- `judged` 拉起客户端时把该目录透传给 `judge_client`（帮助信息里写作 `Multi OJ with Specific home`）。
- 两者都是同一份二进制，隔离靠「启动参数 + 配置 + 数据库」。

Web 侧同样不需要改代码：库名、测试数据目录、OJ 名称都在 `include/db_info.inc.php` 里。

## 隔离参数

| 维度 | 生产 | 开发 |
| --- | --- | --- |
| HTTP | `0.0.0.0:80`（default_server） | `127.0.0.1:8080` |
| Nginx 站点 | `sites-available/hustoj.conf` | `sites-available/myoj-dev.conf` |
| Web 根 | `/home/judge/src/web`（部署副本） | 仓库 `src/web`（直接跑工作区） |
| PHP-FPM | pool `www` → `php8.1-fpm.sock` | pool `myoj-dev` → `php8.1-fpm-dev.sock`，独立 session 目录与日志 |
| 数据库 | `jol` / 用户 `hustoj` | `myoj_dev` / 用户 `myoj_dev` |
| 判题主目录 | `/home/judge` | `/home/judge-dev` |
| 测试数据 | `/home/judge/data` | `/home/judge-dev/data` |
| 判题服务 | `hustoj-judged` → `/usr/bin/judged` | `hustoj-judged-myoj-dev` → `/usr/local/bin/judged-dev` |
| 判题客户端 | `/usr/bin/judge_client` | `/usr/local/bin/judge_client-dev`（`OJ_CLIENT_PATH`） |
| UDP 唤醒 | 1536 | 1537 |
| OJ 名称 | `ZSTUOJ` | `MYOJ-DEV` |

`$OJ_NAME` 是会话键、CSRF 键、memcache 键的前缀（`include/init.php`、`csrf_check.php`、`set_get_key.php`、`memcache.php`），所以两套实例在同一个浏览器里同时登录也不会互相顶号。

## 一次性创建

```bash
sudo bash scripts/setup-dev-instance.sh
```

脚本做的事（全部是「新增」，不修改生产配置）：

1. 建库 `myoj_dev` 与同名用户；把 `src/install/db.sql` 的库名替换后导入（**不会**碰 `jol`）。
2. 建 `/home/judge-dev/{etc,data,log,backup,problem_pdf,run0..3}`，权限照 `install.sh` 的规则。
3. 写 `/home/judge-dev/etc/judge.conf`（库名、UDP 1537、`OJ_CLIENT_PATH` 指向开发二进制）。
4. 在仓库生成 `src/web/include/db_info.inc.php`（已被 `.gitignore` 忽略）。
5. 编译 `judged`、`judge_client` 并安装到 `/usr/local/bin/*-dev`，**不覆盖 `/usr/bin`**。
6. 写 PHP-FPM pool、nginx 站点、systemd 单元，`nginx -t` 通过后 `reload`（不是 `restart`）。
7. 生成开发管理员账号，凭据写入 `/root/myoj-dev-credentials.txt`。

常用参数：

```bash
# 换端口 / 换库名 / 关掉判题编译
sudo bash scripts/setup-dev-instance.sh --port 8081 --db myoj_dev2 --no-build

# 只预览生成结果，不建库、不编译、不改服务
bash scripts/setup-dev-instance.sh --dry-run --home /tmp/judge-dev --webroot /tmp/devweb
```

`--dry-run` 会把 `/etc` 下的三个配置写到 `$JUDGE_HOME/dryrun-preview/` 供检查。

## 日常开发

**只改 PHP / 前端 / 主题**：直接编辑仓库，刷新 `http://127.0.0.1:8080/` 即可，无需重启任何服务（生产读的是 `/home/judge/src/web` 副本，不受影响）。

**改判题核心**：

```bash
cd src/core/judge_client && make judge_client && sudo install -m 755 judge_client /usr/local/bin/judge_client-dev
sudo systemctl restart hustoj-judged-myoj-dev
```

只编 `judge_client` 目标，避免默认目标顺带重编仓库中被跟踪的 `judge_client.http`。

只有开发实例会用到 `*-dev` 二进制；生产的 `/usr/bin/judged`、`/usr/bin/judge_client` 保持不变。

**前端工程底座与产物（B1 起）**：`src/web/frontend/` 是构建期工程。dev 实例直接以仓库 `src/web` 为 Web 根，所以在开发机构建后刷新页面即生效，无需重启服务、无需同步到 `/home/judge`：

```bash
cd src/web/frontend
npm ci                  # Node 22 LTS；package-lock.json 固化精确版本
npm run build           # 产物 -> src/web/static/app/（manifest.json + hash 资源）
npm run check:bundle    # 产物门禁
```

前端全门禁：`npm run typecheck && npm run lint && npm run stylelint && npm run format:check && npm test && npm run build && npm run check:bundle`。

页面级开关配置 `src/web/include/frontend_v2.inc.php` 不入库（仓库只提交 `.example`），dev 与生产各自独立、默认全关。B1 验收：

```bash
/usr/bin/python3 docs/w0-baseline/scripts/verify-b1.py                  # 黑盒 HTTP 验收（需 dev 在线）
PHP_BIN=/usr/bin/php bash docs/w0-baseline/scripts/verify-b1-php.sh     # PHP 侧确定性单测
```

**W1（B2/B3/B4）验收**：

```bash
/usr/bin/php docs/w0-baseline/scripts/verify-b3.php      # 首页 / 会话 DTO 契约单测（不连库）
/usr/bin/php docs/w0-baseline/scripts/verify-b4.php      # 状态 DTO 契约与权限矩阵单测（不连库）
/usr/bin/python3 docs/w0-baseline/scripts/verify-w1.py   # W1 黑盒 HTTP 验收（需 dev 在线；T1–T7，临时写开关配置，finally 恢复）
/usr/bin/python3 docs/w0-baseline/scripts/rollback-s4-drill.py  # S4 真实两版产物切换回滚演练（需两版 hash 产物共存，finally 恢复）
```

**前端源码变更后必须先重建产物**：`cd src/web/frontend && npm run build`（`emptyOutDir: false` 会保留旧 hash）。
W1 收尾时发现 `static/app/` 曾长期停留在 B1 占位产物（home JS 仅 1 B），灰度页虽注入路径但岛屿交互未生效；
重建后 W1 版 home JS 为 67,483 B / gzip 26.7 KiB；**本轮 G2 遥测接入后再次重建为 `home-Chpi3IpT.js`（78,742 B / gzip 30,840 B）**。`verify-w1.py` 的 T7 会真实 GET 注入的 JS/CSS 并校验内容非空且含岛屿代码。
S4 演练依据 `baseline-data/2026-11-20-b1-manifest.json` 快照切回上一稳定版本，实测 20 PASS / 0 FAIL。

`verify-b3.php` / `verify-b4.php` 用 fixture 驱动纯函数层，**不需要 dev 有题目数据**；真实数据规模下的端到端判题与**生产 Web Vitals p75** 仍须按 [12 · W1 前置整改复核](w0-baseline/12-w1-precondition-review.md) §4 造数后补采。W1 的 301 兼容层（V4）、dev 造数（V5）与 `cache_start.php` XFF 整改（P7）在本环境受运维权限限制，见该文档 §1/§2。

**L10 / G2 专项（2026-11-21 补齐）**：

```bash
cd src/web/frontend
npm run build:storybook && npm run a11y:components && npm run visual:check
npm run measure:vitals        # dev 预演：Slow 4G + CPU 4×，双版本各 5 次；需 dev 在线
node scripts/diagnose-lcp.mjs # LCP 归因（输出 JSON 到 baseline-data/）
cd ../../..
/usr/bin/python3 docs/w0-baseline/scripts/monitor-dashboard.py
/usr/bin/python3 docs/w0-baseline/scripts/monitor-dashboard.py --selftest
```

- 遥测端点写入 `src/web/var/telemetry/`。dev 的 PHP-FPM 以 `www-data` 运行、CLI 为 `awdec`，本轮用 `setfacl -m u:www-data:rwx` + 默认 ACL 精确授权该目录；**未修改任何安装/卸载脚本**。目录已被 `.gitignore` 忽略。
- 开关脚本（`verify-w1.py` / `rollback-s4-drill.py` / `measure-web-vitals.mjs`）均写入 `src/web/include/frontend_v2.inc.php` 并在 finally 恢复为**显式全关配置**（`pages => []`），而非删除文件——本机沙箱的批量删除守卫会终止删除进程并留下灰度残留；PHP opcache 以秒级 mtime 判定变更，脚本在写入前统一跨过 1 秒边界，Web Vitals 另有 `variantMatch` 断言。**中断后请确认该文件 `pages` 为 `[]` 再复测。**
- **门禁状态：G2 已放行（分支 2，有条件），W2（B5/B6）解锁可开工** —— 2026-11-21 12:14 项目所有者书面签认「采用分支 2」，见 [11 §9](w0-baseline/11-review-signoff.md)、[14 §2.2](w0-baseline/14-g2-metrics.md)、[16 · L11 整改项（已签认）](w0-baseline/16-l11-remediation.md)。**但 dev 预演 LCP p75 7592 ms > 2500 ms 仍记 FAIL**（分支 1 绝对预算未达标，03 §8 阈值未改，复核顺延 B11 退场后），`A-LCP` 保持启用、不静默不调参；`npm run probe:l11`（不落盘公共壳）实测 6 组 × 5 次证明局部治理后 LCP 仍 6504 ms、绝对预算在 混合期物理不可达。**生产全量灰度未放行**：V4/V5/P7 权限硬阻无变化、P7 补丁仍未应用，连同生产只读观测与真实灰度窗口（M9/M10/M12）保留为生产放量与 W5 终验的独立前置，不免除、不伪造、不视为已测。

`src/web/frontend/node_modules/` 已被 `.gitignore` 与部署 rsync 排除；**不要在 dev 实例上执行 `deploy.sh` / `install.sh`**（见上文「对上线的影响」）。

**看日志**：

```bash
journalctl -u hustoj-judged-myoj-dev -n 50
tail -f /home/judge-dev/log/judge.log
tail -f /var/log/nginx/myoj-dev.error.log
```

## 对上线的影响

代码与数据完全隔离，但机器是同一台，存在四个共享面：

| 共享面 | 影响 | 控制手段 |
| --- | --- | --- |
| CPU / 内存 | 判题编译与运行是 CPU 密集；开发侧跑满会拖慢生产判题 | 开发实例 `OJ_RUNNING=4`（生产 16），FPM pool 上限 8 个子进程 |
| MariaDB | 同一实例、同一 buffer pool；开发跑大查询会占用连接与 IO | 独立库、独立用户；避免在生产高峰跑全表统计 |
| memcached | 共用 11211，开发写入会挤掉生产缓存（只是变慢，不会读到脏数据，因为键含 `$OJ_NAME`） | 开发侧 `$OJ_MEMCACHE=false` |
| nginx / php-fpm | `reload` 是平滑的；配置语法错误会导致 reload 失败 | 脚本先 `nginx -t`；只新增 server 块，不改 `hustoj.conf` |

真正会波及生产的只有一种情况：**在开发实例上执行 `deploy.sh` / `install.sh`**。这两个脚本的 `INSTALL_HOME` 固定为 `/home/judge`，会重写生产目录、nginx 站点、systemd 单元并重启服务。日常开发不要跑它们；需要更新生产时按部署流程单独执行。

另外，部署脚本的 `rsync` 已排除 `src/web/include/db_info.inc.php`，所以仓库里的开发配置不会被同步到生产目录。

## 清理

```bash
sudo systemctl disable --now hustoj-judged-myoj-dev
sudo rm -f /etc/systemd/system/hustoj-judged-myoj-dev.service
sudo rm -f /etc/nginx/sites-enabled/myoj-dev.conf /etc/nginx/sites-available/myoj-dev.conf
sudo rm -f /etc/php/8.1/fpm/pool.d/myoj-dev.conf
sudo systemctl daemon-reload && sudo nginx -t && sudo systemctl reload nginx
sudo systemctl reload php8.1-fpm
sudo mysql -e "DROP DATABASE myoj_dev; DROP USER 'myoj_dev'@'localhost';"
sudo rm -rf /home/judge-dev /var/lib/php/sessions-myoj_dev
sudo rm -f /usr/local/bin/judged-dev /usr/local/bin/judge_client-dev
```

生产侧无需任何回滚动作。

## 已知限制

- 开发实例不配备份与 `oomsaver` cron（`/etc/cron.d/hustoj` 仍指向生产路径）。
- 两套实例共用 `judge` 用户（uid 1536，`judge_client` 内 `setuid(1536)` 硬编码）与同一条 iptables 出网封锁规则，这是判题沙箱的前提，不影响隔离。
- `problem_pdf` 目录已改为跟随 `$OJ_DATA` 的上级目录，生产仍是 `/home/judge/problem_pdf`，开发是 `/home/judge-dev/problem_pdf`。
- 相似度检测（`sim.sh`）只安装在 `/usr/bin`，开发实例默认关闭 `OJ_SIM_ENABLE`。
