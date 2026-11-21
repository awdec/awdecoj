# 15 · W1/L10 新增依赖评审（09 §3.2 冻结规则 2）

- 日期：2026-11-21
- 触发：补齐 B2 组件库（Storybook / axe / 组件测试）与 G2 遥测（web-vitals）需新增 npm 依赖。[09 · 决策记录](09-decision-record.md) §3.2 冻结规则 2 要求「新增依赖须做漏洞扫描与许可证检查；不引入未经评审的重依赖（GSAP、**Storybook** 等须单独证明体积/维护收益）」。
- 结论：**批准引入**，精确版本由 `package-lock.json` 固化；生产依赖漏洞 0；全量告警均为开发/CI 工具链且需 major 升级才能修复，与冻结大版本冲突，登记为遗留而不静默升级。

---

## 1. 新增依赖清单与归类

| 包 | 版本 | 依赖类型 | 许可证 | 用途 |
|---|---|---|---|---|
| `web-vitals` | 6.2.3 | **dependencies（运行时）** | Apache-2.0 | G2 匿名 Web Vitals 采集（唯一进入产物的新增依赖） |
| `storybook` | 8.6.19 | devDependencies | MIT | B2 组件文档与示例 |
| `@storybook/vue3-vite` | 8.6.19 | devDependencies | MIT | Vue 3 + Vite 5 适配 |
| `@storybook/addon-essentials` | 8.6.19 | devDependencies | MIT | controls / docs |
| `@storybook/addon-a11y` | 8.6.19 | devDependencies | MIT | Storybook 内 axe 面板 |
| `playwright` | 1.65.1 | devDependencies | Apache-2.0 | 组件级 axe、视觉基线、Web Vitals 真测 |
| `axe-core` | 4.14.1 | devDependencies | MPL-2.0 | WCAG 2.x A/AA 规则引擎 |
| `@axe-core/playwright` | 4.14.0 | devDependencies | MPL-2.0 | axe 与 Playwright 集成（备用） |
| `@vue/test-utils` | 2.6.0 | devDependencies | MIT | 组件行为测试 |
| `happy-dom` | 21.0.4 | devDependencies | MIT | 组件测试的 DOM 环境 |

技术线对齐：09 §3.2 冻结的「测试 = Vitest + Vue Test Utils + Playwright + axe-core + Lighthouse CI」——本轮采用 **Playwright + CDP 节流 + 原生 PerformanceObserver + web-vitals** 完成性能采集，未引入 Lighthouse CI（需独立服务与 Chrome launcher；dev 复用系统 Chromium 更可控，阈值与口径仍沿用 03 §8）。此为工具选型差异，不是阈值变更。

## 2. 漏洞扫描（实测）

```
npm audit --omit=dev --json   → { info:0, low:0, moderate:0, high:0, critical:0, total:0 }
npm audit --json              → { moderate:15, high:1, critical:2, total:18 }
```

| 告警包 | 级别 | 是否直接依赖 | 建议修复 | 本轮处置 |
|---|---|---|---|---|
| `vite` 5.4.21 | high | 是 | Vite 8（major） | **不升级**：09 §3.2 冻结 Vite 5 大版本 |
| `vitest` 2.1.9 | critical | 是 | Vitest 5（major） | **不升级**：同上，冻结 Vitest 2 |
| `tinypool` | critical | 否（vitest 传递） | 随 vitest 5 | 同上 |
| `@storybook/*`、`@vue/test-utils`、`vue-tsc`、`esbuild`、`minimatch` 等 | moderate | 混合 | 多为 major 或降级 | **不升级**：Storybook 8.6.x 与 Vue 3/Vite 5 兼容线已验证 |

**影响面评估**：以上全部位于 `devDependencies` 或其传递链，**不进入 `src/web/static/app/` 产物**；按 D2，生产机不安装 Node、不执行构建，仅 CI runner 与开发机执行 `npm ci`。`npm audit --omit=dev` 为 0，说明交付产物依赖树无已知漏洞。

**缓解措施**：`npm ci` 从 lockfile 复现；CI 不接收外部输入执行这些工具；告警在台账中登记，待冻结大版本统一评审时一并处理，**不在本批次夹带 major 升级**。

## 3. 许可证检查（实测读取各包 `package.json` 的 `license` 字段）

| 许可证 | 涉及包 | 风险 |
|---|---|---|
| MIT | Storybook 4 包、`@vue/test-utils`、`happy-dom` | 宽松，无传染 |
| Apache-2.0 | `web-vitals`、`playwright` | 宽松；保留 NOTICE 即可 |
| MPL-2.0 | `axe-core`、`@axe-core/playwright` | **文件级弱 copyleft**：只作为测试工具在 CI/开发机运行，不修改其源码、不打包进产物 → 无传染风险 |

未引入 GPL / AGPL / SSPL / 商业许可依赖。`web-vitals` 是唯一运行时依赖，Apache-2.0 与项目现有第三方资源（MIT/BSD 系）无冲突。

## 4. Storybook 的「体积 / 维护收益」单独证明（冻结规则 2 点名项）

### 4.1 体积：对交付产物零影响

| 项 | 引入前（W1 收尾） | 本轮 | 差值 |
|---|---|---|---|
| 三入口 JS gzip 合计 | 26,749 B | 30,840 B | +4,091 B |
| 新增资源 raw 合计 | 78,883 B | 90,142 B | +11,259 B |
| 预算 | gzip ≤ 174,080 B / raw ≤ 100,352 B | **均通过** | 余量 10,210 B |

增量全部来自 `web-vitals`（运行时）+ `telemetry.ts`（G2 采集），**Storybook 及 axe / Playwright / happy-dom 贡献 0 B**——它们不被 `src/app/{home,problemset,problem}.ts` 引用，`check-bundle.mjs` 只统计 manifest 引用的产物。`storybook-static/` 由 CI 重建、已加入 `.gitignore`，不入库也不随部署包交付。

### 4.2 维护收益

1. **可复测的组件级回归资产**：23 个独立 story 让 QUA-02（axe）、QUA-03/04/05（动效 / 320px / 视觉矩阵）从「人工核对」变成 `npm run a11y:components` + `npm run visual:check` 一条命令复测；本轮实测 23 story 的 serious/critical 违规全为 0、37 张基线在 320px 下横向溢出 0。
2. **单一事实源**：`src/lib/componentManifest.ts` 同时驱动组件文档、Storybook 目录与组件测试，避免「清单写了但没实现 / 实现了但没示例」漂移（组件测试会逐项校验 22 个文件与 Storybook 覆盖）。
3. **不接管线上页面**：B2 Out 约束保持，组件库不被任何入口引用，回滚只需停用引用，无需数据库或产物回退。

### 4.3 成本

- 新增约 157 个 npm 包（audit 全量 468 包），全部在 `devDependencies`；
- CI 增加一次 `storybook build`（实测约 7s）与 Playwright 扫描；
- ESLint / Prettier glob 需显式纳入 `.storybook/*.ts`、显式忽略 `storybook-static/**`（本轮已同步）。

**结论**：收益（可自动复测的组件级无障碍/视觉资产）大于成本（纯开发依赖 + 一次 CI 构建），批准引入并冻结在 Storybook 8.6.x。

## 5. 精确版本固化与复现

- 09 §3.2 规则 1/3：精确 patch 由 `package-lock.json` 固化，技术线与大版本不变；
- 本轮 `npm install` 后已更新 lockfile；干净环境 `npm ci` + `npm run build` 复现结果见 `baseline-data/2026-11-21-w1-reproducible-build.txt`；
- `@storybook/vue3-vite` 8.6.19 与 Vite 5.4.21 / Vue 3.5 兼容已由 `npm run build:storybook` 实测通过。

## 6. 遗留

| # | 遗留 | 处置 |
|---|---|---|
| D-1 | 全量 `npm audit` 18 项告警（含 2 critical） | 仅开发/CI 工具链、不进产物；修复需 major 升级，与 09 §3.2 冻结冲突 → 登记，待大版本统一评审 |
| D-2 | Storybook 静态站点依赖 CI 重建 | `storybook-static/` 已忽略；CI 新增 `npm run build:storybook` step |
| D-3 | 生产机 `src/web/var/telemetry/` 目录属主/ACL | 部署清单项；安装/卸载脚本按 AGENTS.md 默认冻结，本轮不修改 |
