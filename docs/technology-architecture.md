# 技术架构

## 总体结构

```text
浏览器
  -> Nginx
  -> PHP-FPM
  -> PHP Web 站点
  -> MariaDB/MySQL
  -> judged
  -> judge_client
```

项目是传统单体 OJ：PHP 负责页面、账户、题库、比赛和后台；C/C++ 判题核心负责编译、运行、资源限制与结果写回。

## Web 层

- PHP：页面入口、表单处理、后台管理与数据库访问。
- Nginx + PHP-FPM：HTTP 服务与 PHP 执行。
- Semantic UI 2.4.2、jQuery、ACE Editor、MathJax、DOMPurify：前台主题与提交页面使用的前端资源（前台单框架 Semantic UI；Phase D 已删除过渡补差层 `theme/css/compat.css`，前台零 Bootstrap 痕迹）；Bootstrap 3 仅后台管理外壳使用。库版本与引入位置见 `docs/frontend-deps.md`。
- `src/web/include/`：配置、数据库连接、权限、会话和公共函数。
- `src/web/theme/`：唯一主题（原 `template/syzoj/`，已合并 `template/bs3/` 的共享前端资源）。

## 渐进式前端重构层（W0 / W1 / W2 起）

采用「PHP 服务端壳 + Vue 3 交互岛屿 + `/api/v1` JSON DTO + 页面级灰度开关」的混合架构，旧模板与旧端点在任何开关状态下都保持可用：

| 层 | 位置 | 职责 |
|---|---|---|
| 构建期工程 | `src/web/frontend/`（Node 22 + Vite 多入口 + TypeScript） | 只在 CI/开发机执行 `npm ci && npm run build`；生产机不安装 Node、不构建 |
| 静态产物 | `src/web/static/app/`（`manifest.json` + 内容 hash 的 JS/CSS） | 随发布包同步；`emptyOutDir: false` 保留上一版 hash 以支持回滚 |
| PHP 门面 | `src/web/include/frontend_v2.php` | 读取 manifest、按 `frontend_v2.<page>` 开关决定是否注入资源；manifest 缺失/损坏一律静默降级，只渲染旧模板（D4） |
| 开关配置 | `src/web/include/frontend_v2.inc.php`（仓库只提交 `.example`） | 默认全关、按页面覆盖、按用户组/用户白名单；只影响呈现，不参与授权判断（D3/D8） |
| 缓存隔离 | `frontend_v2_prepare()` | 灰度命中页声明 `private, no-store` 并撤销 `$GLOBALS['cache_file']`，避免新版 HTML 写入共享缓存串给未命中用户 |
| JSON API | `src/web/api/v1/`（扁平 PHP，D1） | W1 已落地 `session` / `home`（B3）、`submission` / `submission-status-batch`（B4）、`telemetry`（G2）；W2 新增 `problems`（B5）、`problem`（B6）。不引入 `cache_start.php`（D5），旧 `api/status-ajax.php` 文本协议不变 |
| DTO 层 | `include/home_dto.php` / `include/submission_dto.php` / `include/problem_list_dto.php` / `include/problem_dto.php` | 服务端收口 SQL 与权限判定；DTO 只暴露页面所需字段，`visibility` 全部服务端判定。W2 的 `title` / `source` / `tags` 只返回纯文本，HTML 由模板或前端转义（B5 XSS 回归） |
| 新版模板 | `theme/index_v2.php`（B3）、`theme/problem/problemset_v2.php`（B5）、`theme/problem/problem_v2.php`（B6） | 首屏由 PHP 输出、内容限定 `.oj-v2` 作用域；关闭开关时旧模板逐字节不变。B6 在任何输出前等价复刻 PDF 直出，题面首屏以纯文本 `<pre>` 可读 |
| 交互增强 | `src/web/frontend/src/features/`（W1 Vue 岛屿） + `src/app/problemset.ts` / `src/app/problem.ts`（W2 原生 DOM 渐进增强） | W1 首页轮播/倒计时、状态轮询 composable；W2 列表无刷新筛选/分页/`AbortController` 取消/迟到响应忽略/`pushState` URL 同步/滚动恢复，详情 Markdown → DOMPurify → DOMParser → DocumentFragment → MathJax/高亮/样例复制/B9 上下文保留；**零 `innerHTML`**，无 JavaScript 时首屏仍可读 |
| 设计系统 | `src/web/frontend/src/components/` + `.storybook/`（B2/L10） | 22 个 `.oj-v2` 作用域组件、`--oj-*` 语义令牌、`COMPONENT_MANIFEST` 单一事实源；Storybook 23 story / 7 docs、组件级 axe、37 张视觉基线；不覆盖 Semantic UI、不改公共壳 |
| 观测层 | `src/app/telemetry.ts` → `api/v1/telemetry.php` → `src/web/var/telemetry/*.jsonl` → `monitor-dashboard.py`（G2） | Web Vitals / `window.error` / `unhandledrejection` / `mount_error` → 脱敏白名单 → 按天 JSONL → M1–M13 聚合、A-* 告警、`dashboard/index.html` + `alerts.json`；默认不外发 |

约束：D6（B10 前保留 session iframe 与 `theme/js.php` 的 `#csrf`）、D7（改公共壳后跑后台代表性页面视觉回归）、
性能预算（混合期新增资源 raw ≤ 98 KiB、初始 JS gzip ≤ 170 KiB）。分批计划、门禁与遗留项见
[前端重构分批落地计划](frontend-modernization-batches.md)、[W0/W1 资产索引](w0-baseline/README.md) 与
[14 · G2 指标实测与门禁判定](w0-baseline/14-g2-metrics.md) 与 [16 · L11 服务端基线偏差整改项（已签认）](w0-baseline/16-l11-remediation.md)（2026-11-21 12:14 项目所有者书面签认 **采用分支 2** ⇒ **G2 有条件放行、W2 解锁可开工**；但**分支 1 绝对 LCP 仍 FAIL**、7592 ms > 2500 ms 且 03 §8 阈值未改，复核顺延 B11 退场公共壳后；V5 造数 / 生产观测 / 真实灰度窗口 / V4 / P7 保留为生产放量与终验前置，**生产全量灰度未放行**，`A-LCP` 保持启用。签认记录见 [11 §9](w0-baseline/11-review-signoff.md)）。

## 判题层

- `src/core/judged/`：判题调度守护进程。
- `src/core/judge_client/`：代码编译、运行、资源限制、结果比对与回写。
- `src/core/sim/`：代码相似度检测。
- `etc/judge.conf`：判题服务运行配置。
- `data/`：题目测试数据目录；部署后使用 `/home/judge/data/`。

## 数据与部署

- MariaDB/MySQL：保存用户、题目、提交、比赛、源码、编译信息、运行信息。
- `src/install/db.sql`：基础数据库初始化脚本。
- `install.sh`：安装系统依赖、配置 Nginx/PHP-FPM/MariaDB、编译判题核心并注册服务。
- `deploy.sh`：部署参数校验、凭据生成与安装入口。
- `systemd`：管理 `hustoj-judged`。
- `cron`：运行备份（每日 00:01）、内存保护（每小时）与状态页计数预热（每 5 分钟）任务。

## 当前范围

当前版本不包含训练队管理、打卡、用户画像、推荐、AI 辅助、外部平台同步、文档站或 Docker 判题。默认采用本机判题。

## 安全提示

部署前必须更新数据库密码与管理员密码。不要将生产配置、测试数据、用户上传文件或备份文件提交到代码仓库。

本机判题的隔离模型：

- 选手代码以 `judge` 用户（UID 固定为 1536，`judge_client` 硬编码）运行，受 ptrace 系统调用白名单、rlimit 与独立网络命名空间约束；C/C++ 等编译型语言额外 chroot 到工作目录。`judged` 启动时维护一条 judge 用户出站 DROP 的 iptables 规则（先删尽再追加，幂等不累积），卸载脚本负责清理。
- 编译同样在 `judge` 用户下执行，不以 root 编译。
- 测试数据目录为 `www-data:www-data`，目录 751、文件 640，`judge` 用户不可读取答案；`judge_client` 以 root 拷贝数据，SPJ 执行前临时授权、执行后回收。每日备份以 `umask 077` 生成。
- Java、Bash、PHP、C#、Octave、Cobol、R 及 Python（`OJ_PYTHON_FREE=1`）不 chroot，依赖上述数据权限防止答案泄露；`OJ_COMPILE_CHROOT` 保持关闭（扩展语言兼容性差，且编译已降权）。
- 残留风险：不 chroot 的语言仍可读取系统上其他 world-readable 文件，以及同一 `judge` UID 下其他并行判题的工作目录；SPJ 执行期间被授权的个别文件存在短暂可读窗口。
