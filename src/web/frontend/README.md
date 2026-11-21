# 前端工程底座（W0 / B1 · W1 扩展 · L10/G2 补齐 · G2 第二轮）

本目录是前端渐进重构的**构建期工程**，不是 Web 运行时代码。它只产出静态资源到
`src/web/static/app/`，由 PHP 侧的 manifest loader 决定是否注入页面。

## 命令

```bash
cd src/web/frontend
npm ci                 # 可复现安装（package-lock.json 固化精确版本）
npm run typecheck      # vue-tsc --noEmit
npm run lint           # ESLint
npm run stylelint      # Stylelint
npm run format:check   # Prettier（CI 强制，源码改动后须先 npm run format）
npm test               # Vitest 单测
npm run build          # 多入口构建 -> ../static/app/（manifest.json + hash 资源）
npm run check:bundle   # 产物门禁：manifest / hash / 存在性 / 体积预算
npm run storybook      # 本地 Storybook（:6006）
npm run build:storybook   # 构建 storybook-static/（CI 重建，不入库）
npm run a11y:components   # 逐 story 跑 axe（WCAG 2.0/2.1/2.2 A+AA，需 Chromium）
npm run visual:baseline   # 生成浅/深 × 桌面/移动 × full/reduced 视觉基线
npm run visual:check      # 逐字节复测基线（差异 0 才 PASS）
npm run measure:vitals    # Web Vitals 真测（Slow 4G + CPU 4×，需 dev 在线）
npm run probe:l11         # L11 治理可行性探针（6 组 × 5 次，不落盘公共壳，需 dev 在线）
node scripts/diagnose-lcp.mjs   # LCP 超预算时做归因诊断
/usr/bin/python3 ../../../docs/w0-baseline/scripts/g2-relative-check.py  # G2 判定证据（只读归档数据）
```

Node 22 LTS（本机 managed Node 22.22.2）。**生产机不安装 Node、不执行构建**（D2）：
产物随发布包交付，线上只做 PHP 读取 manifest。

**任何 `src/` 下源码改动后必须重跑 `npm run build` 再灰度**：W1 曾出现 W1 岛屿源码已写完、
`static/app/` 却仍是 B1 占位产物（home JS 仅 1 B）的情况，灰度页虽注入了路径但交互并未生效。
`verify-w1.py` 的 T7 已补上真实 GET 并校验产物内容的防护。

## 产物约定

| 项 | 值 |
|---|---|
| 输出目录 | `src/web/static/app/`（`emptyOutDir: false`，保留上一版 hash 产物以支持回滚，不手工修改） |
| manifest | `src/web/static/app/manifest.json`（非隐藏文件名，避免 nginx `deny` 规则） |
| 入口 | `home` / `problemset` / `problem`，对应 `src/app/<page>.ts` |
| 资源 | `assets/[name]-[hash].js` / `.css`，URL 一律根绝对路径 `/static/app/...` |
| 注入 | 由 `src/web/include/frontend_v2.php` 按页面级开关决定；**开关全关时不注入任何资源** |

入口现状（W1 收尾）：

- `home`：真实入口。`src/app/home.ts` 挂载 `HomeIslands.vue` 交互岛屿（轮播、倒计时、
  减少动态效果），首屏 HTML 仍由 `theme/index_v2.php` 服务端输出，Vue 只做增强。
- `problemset` / `problem`：仍为占位（导出入口标记，不渲染组件、不修改 DOM），B5/B6 起接入。
- `src/styles/`（tokens / base / motion / components）、`src/lib/`（tokens / verdicts / motion /
  pagination / countdown / focusTrap / componentManifest）为 B2 设计令牌、组件样式与工具函数；
  `src/components/`（ui / feedback / data / motion）、`src/layouts/SiteShell.vue` 与
  `.storybook/` 为 **L10 补齐的 22 个组件与 23 个 story**，清单与用法见 [COMPONENTS.md](COMPONENTS.md)。
  `src/features/submissions/` 为 B4 状态 DTO 的 TypeScript 类型、API 与轮询 composable。
- `src/app/telemetry.ts` 为 **G2 前端遥测**：Web Vitals / `window.error` / `unhandledrejection` /
  `mount_error` → 脱敏 → `sendBeacon` 或 `fetch(keepalive)` → `/api/v1/telemetry.php`；
  `home.ts` 安装并在 `pagehide` 释放。新增生产依赖 `web-vitals`。

## 门禁与预算

`scripts/check-bundle.mjs` 校验：每个入口 `isEntry`、产物 hash 命名、文件存在、
初始 JS gzip ≤ 170 KiB、混合期新增资源 raw ≤ 98 KiB（基线 983 KiB 的 +10%）。
**G2 遥测接入后实测（`home-Chpi3IpT.js`）**：初始 JS raw 78,774 B / gzip 30,840 B，
新增资源 raw 90,142 B，均在预算内。

CI 工作流见 `.github/workflows/frontend-ci.yml`（16 steps）：除原有门禁外，已纳入 Storybook 构建、
组件级 axe（Playwright Chromium）、视觉基线资产完整性、`api/v1/telemetry.php` 语法、
B3/B4 契约单测、监控告警规则 `--selftest`，以及 **G2 判定证据一致性护栏**
（重跑 `g2-relative-check.py` 并断言 A/C/D/E 仍 PASS、结论仍「未放行」，防止悄悄改阈值或伪造通过）。**像素级 `visual:check` 因 runner 字体/浏览器
版本差异会产生伪差异，默认不在 CI 跑，仅在 `workflow_dispatch` 显式勾选时执行**；
dev 参考机的实测为 37 张差异 0 通过。

组件门禁实测：Storybook 23 story / 7 docs；axe 23/23 PASS（serious/critical/minor/moderate 全 0）；
视觉基线 37 张 + `--check` 差异 0、320px 横向溢出 0；组件测试 13 项（前端单测合计 69 PASS）。

黑盒 HTTP 验收与回滚演练（需 dev 实例在线，不在 CI 运行）：

```bash
/usr/bin/python3 docs/w0-baseline/scripts/verify-w1.py           # T1–T7，56 PASS / 0 FAIL
/usr/bin/python3 docs/w0-baseline/scripts/rollback-s4-drill.py   # S4 真实两版产物切换，20 PASS
/usr/bin/python3 docs/w0-baseline/scripts/monitor-dashboard.py --selftest  # G2 告警规则演练
```

## G2 门禁状态（必读）

**G2（B3 → W2）已于 2026-11-21 12:14 由项目所有者书面签认「采用分支 2」→ 有条件放行；W2（B5/B6）解锁，可开工。生产全量灰度未放行。**

- **判定路径**：分批计划 §5 B3 验收标准第一条为 **OR 双分支** ——「预算达标」**或**「与经批准的服务端基线偏差有整改项」。签认人批准 [16 · L11 整改项](../../../docs/w0-baseline/16-l11-remediation.md) 第 2 项、不选第 3 项 ⇒ 分支 2 成立；主方案 §12.2「比较新旧版本」提供相对判定依据。逐条裁定见 [11 §9](../../../docs/w0-baseline/11-review-signoff.md) / [16 §6.1](../../../docs/w0-baseline/16-l11-remediation.md)，判定书见 [14 §2.2](../../../docs/w0-baseline/14-g2-metrics.md)。
- **实测**：dev 预演值（Slow 4G + CPU 4×、双版本各 5 次、10/10 版本断言 MATCH）legacy LCP p75 8424 ms / gray 7592 ms；INP 16 ms、CLS 0.036 达标、无 P0 缺陷；逐次相对不劣化 **5/5**；产物预算 PASS（`check:bundle`）。
- **分支 1 仍 FAIL，不得洗白**：绝对 LCP 7592 ms > 2500 ms，03 §8 阈值一字未改，复核顺延 **B11 退场 Semantic UI** 后（[16 §5](../../../docs/w0-baseline/16-l11-remediation.md) 触发条件 1）。`npm run probe:l11`（不落盘公共壳、6 组 × 5 次）实测：即使最大阻塞 CSS 异步化 + LCP 图 `preload`，gray LCP 仍 **6504 ms**（2.5 s 预算的 2.6 倍），legacy CLS 会升到 **0.5793** ⇒ 分支 1 在 D1 混合期物理不可达。
- **`A-LCP` 保持启用**：告警链路已可用（真实遥测 19 事件 → `A-LCP` critical 触发、selftest 3/3 PASS），但它**如实报告未达标**；放行后不静默、不调参，看板继续显示超标。
- **生产全量灰度未放行**：V5 造数、生产只读观测 p75、真实灰度窗口（M9/M10/M12 错误率 / 回退率）、V4 301 实测与 P7 补丁灰度，保留为**生产放量与 W5 终验**的独立前置，不免除、不伪造、不视为已测；它们**不构成 W2 开工门禁**（该门禁已由本次签认解除）。
- **复测**：`python3 docs/w0-baseline/scripts/g2-relative-check.py`（读取机器可读签认记录，输出 A / B / B2 / C / D / E 与结论）、`--fail-on-gate` 值守模式。CI 的「G2 judgement evidence consistency」护栏会校验签认记录字段，并断言 B 分支 1 仍 FAIL、F/G 仍 N/A、生产放量未放行 —— 防止借签认之名把绝对 LCP 洗成达标。

判定书 [14](../../../docs/w0-baseline/14-g2-metrics.md) · 签认 [11 §9](../../../docs/w0-baseline/11-review-signoff.md) · 整改项 [16](../../../docs/w0-baseline/16-l11-remediation.md) ·
判定证据 [`2026-11-21-w1-g2-relative.txt`](../../../docs/w0-baseline/baseline-data/2026-11-21-w1-g2-relative.txt) ·
签认记录 [`2026-11-21-g2-branch2-signoff.json`](../../../docs/w0-baseline/baseline-data/2026-11-21-g2-branch2-signoff.json)。

## 与安装脚本的关系

`install.sh` 的 rsync 同步清单**默认冻结**（AGENTS.md）：当前 `static/` 不在排除清单，
按 rsync 默认全包含语义，`static/app/` 会随发布包同步；`node_modules/` 已被排除。
显式 `--include` 规则与 dev 完整 rsync 演练属于 D2 的冻结待办，**须用户人为指定
需要更新安装/卸载脚本后才实施**。本目录不修改任何安装/卸载脚本。
