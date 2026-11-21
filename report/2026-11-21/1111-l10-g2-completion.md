# 工作报告 · 补齐 L10 / 修复 G2（W1 后续轮次）

- 时间：2026-11-21 11:11 CST
- 任务来源：用户指令「补齐 L10，修复 G2」
- 范围：W1 之后的前端组件库补齐、G2 观测链路与门禁判定、CI 扩展、全量复验与文档台账回填
- 环境：dev `127.0.0.1:8080` / `myoj_dev` / **空库** / 单机系统 Chromium；未触碰生产

---

## 1. 任务目标

1. 补齐 W1 收尾登记的 **L10**：B2 交付物与 `docs/frontend-modernization-batches.md` §5 的差距（完整组件库、Storybook、组件级 axe 报告、视觉回归基线）。
2. 修复 **G2**：B3 → W2 指标门禁「首页灰度指标达标、无 P0 缺陷、监控与告警可用」。
3. 按 AGENTS.md 要求回填台账、同步文档、归档实测证据、撰写工作报告。

---

## 2. 所做改动

### 2.1 L10：B2 完整交付（已闭环）

| 类别 | 文件 |
|---|---|
| 组件与清单 | `src/web/frontend/src/components/{ui,feedback,data,motion}/*.vue`（22 个）、`src/layouts/SiteShell.vue`、`src/lib/componentManifest.ts`、`src/components/index.ts`、`src/styles/components.css` |
| 文档 | `src/web/frontend/COMPONENTS.md`、`docs/w0-baseline/15-b2-dependency-review.md` |
| Storybook | `.storybook/main.ts`、`.storybook/preview.ts`、7 个 `*.stories.ts`（23 story / 7 docs） |
| 测试/门禁 | `src/components/__tests__/components.test.ts`（13 项）、`scripts/a11y-components.mjs`、`scripts/visual-baseline.mjs` |
| 基线资产 | `docs/w0-baseline/visual-baseline/manifest.json` + 37 张 PNG；`baseline-data/2026-11-21-w1-component-axe.{txt,json}`、`…-visual-baseline.txt` |
| 配置 | `package.json` / `package-lock.json`（新增脚本与依赖，`web-vitals` 归入 `dependencies`）、`eslint.config.mjs`、`.gitignore`（忽略 `storybook-static/`、遥测运行时数据、Playwright 产物） |

### 2.2 G2：观测链路与判定（可代码闭环部分已交付）

| 类别 | 文件 |
|---|---|
| 规格 | `docs/w0-baseline/13-monitoring-dashboard.md`（链路、事件模型、隐私约束、M1–M13、A-* 规则、通道） |
| 判定书 | `docs/w0-baseline/14-g2-metrics.md`（实测、归因、门禁结论、放行前置） |
| 前端采集 | `src/web/frontend/src/app/telemetry.ts`、`src/app/home.ts`（接入与 `pagehide` 释放）、`src/app/__tests__/telemetry.test.ts` |
| 接收端点 | `src/web/api/v1/telemetry.php`；运行时数据 `src/web/var/telemetry/*.jsonl`（不入库） |
| 聚合与告警 | `docs/w0-baseline/scripts/monitor-dashboard.py`；产物 `docs/w0-baseline/dashboard/{index.html,alerts.json}` |
| 测量与归因 | `src/web/frontend/scripts/measure-web-vitals.mjs`、`scripts/diagnose-lcp.mjs` |
| 证据 | `baseline-data/2026-11-21-w1-{web-vitals.txt,web-vitals.json,lcp-diagnosis.json,monitoring-dashboard.txt,alert-selftest.txt,l10-g2-verification.txt}` |

### 2.3 CI 与脚本健壮性

- `.github/workflows/frontend-ci.yml`：新增 Storybook 构建、Playwright Chromium 安装、组件 axe、视觉基线资产完整性、`telemetry.php` 语法、监控告警 `--selftest`；`visual:check` 因 runner 字体/浏览器差异设为 `workflow_dispatch` 显式勾选才执行；路径白名单补 13/14/15、监控脚本与视觉基线目录。
- `docs/w0-baseline/scripts/verify-w1.py`、`rollback-s4-drill.py`、`src/web/frontend/scripts/measure-web-vitals.mjs`：修复三处会造成假 PASS / 假数据的缺陷（见 §4）。
- `docs/w0-baseline/scripts/rollback-s4-drill.py`：W1 hash 改为从 `manifest.json` 运行时推导。

### 2.4 台账与文档回填

`docs/frontend-modernization-batches.md` §8（B2/B3 行 + 专项回填）、`docs/w0-baseline/README.md`（资产清单 / 复测命令 / 新 §7）、`11-review-signoff.md` §6（L5/L10/G2/L11）、`12-w1-precondition-review.md` §5/§6、`README.md`、`docs/deployment.md`、`docs/technology-architecture.md`、`docs/web-php-files.md`、`docs/development-instance.md`、`src/web/frontend/README.md`。

**安装/卸载脚本（`deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh`）本轮零改动**，符合 AGENTS.md 冻结约定。dev 遥测目录写权限用 `setfacl` 精确授予 `www-data`，未写入任何部署脚本；生产部署前需另行评审目录属主与轮转策略。

---

## 3. 验证方式与结果

汇总证据：`docs/w0-baseline/baseline-data/2026-11-21-w1-l10-g2-verification.txt`。

| 项目 | 结果 |
|---|---|
| `npm ci --dry-run`（lockfile 同步校验） | PASS（exit 0） |
| 前端全门禁 format/typecheck/lint/stylelint/format:check/test/build/check:bundle | 全 PASS；单测 **69 PASS** |
| `check:bundle` | 初始 JS raw 78,774 B / gzip 30,840 B（上限 174,080 B）；新增资源 raw 90,142 B（上限 100,352 B） |
| Storybook 构建 | PASS，23 story / 7 docs |
| 组件级 axe | **23/23 PASS**，serious/critical/minor/moderate 全 0，含 `incompleteRules` 明细 |
| 视觉基线 | 37 张，`--check` 差异 0，320px 横向溢出 0 |
| `php -l telemetry.php` | PASS |
| 监控看板生成 | PASS；19 事件 / page_view 10，`A-LCP` critical 真实触发 |
| 告警规则 `--selftest` | CASE1/2/3 全 PASS |
| `verify-w1.py` | **56 PASS / 0 FAIL** |
| `rollback-s4-drill.py` | **20 PASS / 0 FAIL** |
| Web Vitals 真测 | **FAIL（门禁不通过）**；10/10 版本断言 MATCH |
| CI YAML 解析 | PASS（1 job / 15 steps / 3 triggers） |
| 全库 Markdown 本地链接 | 41 文件 / **184 链接 / 0 失效** |

### Web Vitals（dev 预演，Slow 4G + CPU 4×，各 5 次取 p75）

| 版本 | LCP | INP | CLS | consoleErr / pageErr / 4xx·5xx |
|---|---:|---:|---:|---|
| legacy | 8424 ms | 152 ms | 0.0362 | 0 / 0 / 0 |
| gray | **7592 ms** | **16 ms** | **0.036** | 0 / 0 / 0 |

INP / CLS 达标、无 P0 缺陷；**LCP 绝对预算两版均不达标**。灰度相对旧版 LCP −832 ms、INP −136 ms、CLS −0.0002，无劣化。

### LCP 归因

TTFB 12 ms（服务端不慢），load 8307 ms；最终 LCP 元素为遗留公共壳的 `DIV.carousel-slide.active` @8432 ms（背景 `/image/slide0.jpg` 310,060 B）。关键路径为 `semantic.min.css` 628,645 B 渲染阻塞 + `semantic.min.js` 276,030 B + jQuery 89,964 B + 字体约 199 KiB，18 个资源约 1.7 MB。**结论：LCP 由遗留公共壳主导，不是 v2 岛屿回归**（v2 新增资源仅 90,142 B 且在预算内）。

---

## 4. 本轮发现并修复的三处验收可信度缺陷

1. **沙箱批量删除守卫**：`verify-w1.py` / `rollback-s4-drill.py` 的 `CONF.unlink()` 在删除次数超阈值时使进程被直接终止（无 traceback），并留下「灰度开启」脏配置，导致黑盒脚本中途退出。改为写入显式全关配置（`frontend_v2_config()` defaults 即 `enabled=false / pages=[]`，与文件不存在等价）；`measure-web-vitals.mjs` 的 `rmSync` 同步改掉。
2. **PHP opcache 秒级 mtime**：同一秒内覆写 `frontend_v2.inc.php` 被 opcache 判为未变更，导致「灰度开启」却采到旧版页面（初测 `gray #1` 的 8388 ms 属此类污染）。三个脚本统一在写入前跨过 1 秒边界；`measure-web-vitals.mjs` 新增 `variantMatch` 断言并纳入 `pass`，复测 10/10 MATCH。
3. **硬编码 hash 失效**：`rollback-s4-drill.py` 写死 `home-D9KjCSTq.js`，G2 遥测接入后产物变为 `home-Chpi3IpT.js`，S4-0 即 FAIL。改为从 `manifest.json` 的 `src/app/home.ts` 推导 `file` 与 `css`。

另：`build:storybook` 在已有 `storybook-static/` 上重建会触发同一删除守卫；清空目录后构建 PASS。CI 为干净 checkout，不受影响，已在文档标注。

---

## 5. 结论与遗留问题

### 5.1 结论

- **L10 已补齐闭环**：§5 B2 交付物差距消除，不再需要「书面裁剪」决定。
- **G2 由「无采集能力 / 无验收规格」收敛为「指标已可采、告警已可用，绝对预算未达标且缺生产窗口」**，但**门禁结论仍为未达标，W2（B5/B6）不得开工**。按 03 §8「服务端基线问题单独治理，不得通过延迟前端指标定义掩盖」，如实保留 FAIL，未伪造生产 p75、真实用户错误率或回退率，未自行放宽口径。
- 新登记 **L11**：遗留公共壳 LCP 基线问题（`semantic.min.css` 629 KiB 渲染阻塞 + `slide0.jpg` 310 KiB 轮播背景），归 B10–B11 退场期独立治理，不并入 B2/B3 验收。

### 5.2 放行前置（非本轮可完成，须运维 / 项目所有者）

1. **V5 造数**：≥1000 题 / ≥10000 提交 / ≥500 用户 / ≥20 比赛后重采 p75（当前四重运维权限受阻）。
2. **生产只读观测复核**真实用户 p75；本机单机 Chromium 不可代表。
3. **真实灰度窗口**采 M9 JS 错误率 / M10 API 失败率 / M12 回退率；本轮 0/10 为演练值，不视为已测。
4. **L11 治理**或由项目所有者**书面**调整 LCP 验收口径（属验收口径变更，须 G1 同一签认人确认，代理不得自批）。
5. V4（47 条 301 HTTP 实测）、P7（`cache_start.php` XFF 补丁灰度）仍受运维权限硬阻；**P7 补丁草案本轮仍未应用**。

### 5.3 其他遗留

- 全量 `npm audit` 18 项 dev/CI 工具链告警（需 major 升级，与 09 §3.2 冻结大版本冲突），生产依赖 `--omit=dev` 为 0；已在 `15-b2-dependency-review.md` 登记，**未静默升级**。
- `monitor-dashboard.py` 的 gzip（Python zlib）为 30,756 B，`check-bundle.mjs`（Node zlib）为 30,840 B，差 84 B 属实现差异；**以 `check-bundle` 为预算门禁权威值**，raw 两者一致。
- `visual:check` 依赖参考机固定 Chromium 与字体，CI 默认不跑像素比对，仅在人工派发且勾选时执行。
- 安装/卸载脚本默认冻结；D2 脚本类待办仍「待用户人为指定」。
- 工作区 `install.sh` 及大量 `report/2026-11-17/` 删除条目为早于本轮的历史未提交改动，本轮未修改、未回滚。

---

## 6. 参考

- 判定书：[`docs/w0-baseline/14-g2-metrics.md`](../../docs/w0-baseline/14-g2-metrics.md)
- 监控规格：[`docs/w0-baseline/13-monitoring-dashboard.md`](../../docs/w0-baseline/13-monitoring-dashboard.md)
- 依赖评审：[`docs/w0-baseline/15-b2-dependency-review.md`](../../docs/w0-baseline/15-b2-dependency-review.md)
- 资产索引：[`docs/w0-baseline/README.md`](../../docs/w0-baseline/README.md)
- 执行台账：[`docs/frontend-modernization-batches.md`](../../docs/frontend-modernization-batches.md) §8
