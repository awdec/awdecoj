# W0 阶段启动 · B0 基线冻结与回归资产工作报告

## 任务目标

落实「前端重构计划 W0 阶段」。依据 `docs/frontend-modernization-batches.md`，W0「地基」波次由 **B0（基线冻结与回归资产，零运行时改动）→ B1（工程底座、部署接入与灰度框架）** 串行组成，B1 的前置依赖是 B0，且工程决策 D1–D8 必须在 B1 开工前书面定型。

本轮按依赖顺序**完整落地 B0**，并在 B0 内完成 D1–D8 书面定型、依赖版本/性能预算/验收口径冻结，为 B1 铺路。B1 因涉及运行时代码、`install.sh` 同步清单与公共壳改动（AGENTS.md 明确的高风险操作，需用户确认 + dev 实例演练 + G1 门禁签认），本轮**不开工**，列入下一步待确认事项。

## 所做改动

### 新增 `docs/w0-baseline/`（B0 全部交付物，17 个文件）

| 文件 | 内容 |
|---|---|
| `README.md` | 资产索引、交付物↔验收项对照、复测方法、关键结论、进 B1 前提 |
| `01-current-state-inventory.md` | 唯一根入口 `/` + 33 个 `pages/` 入口 + 15 个 `api/` 端点；**47 条旧根路径 301 清单逐条冻结**（前台 28 / 后台 19，全部 `$is_args$args` 透传）；13 类表单目标；深链与锚点；公共壳；页面级缓存参数表 |
| `02-permission-matrix.md` | 7 类角色；判题结果编号 0–17；语言编号 0–25 与 `$OJ_LANGMASK`；`contest_type` 位掩码与 `$contest_locks`；角色×资源权限矩阵；比赛状态矩阵（私有密码/未开始/进行中/已结束/NOIP/封榜/子网/个人限时）；影响权限的配置项；8 项已知偏差 P1–P8 |
| `03-baseline-measurement.md` | dev 实例实测数据（页面 HTML / 接口 / 静态资源）；**首屏基线 983 KiB**；轮询基线；浏览器/设备矩阵、网络档位、数据规模造数要求；可重复性结论；待测项 M1–M8；性能预算与验收口径 |
| `04-regression-suite.md` | 69 条回归用例（AUTH/PROB/WORK/JUDGE/RANK/USER/URL/SEC/QUA），含用例→批次追踪与 G1–G4 门禁必过项 |
| `05-api-v1-openapi.yaml` | OpenAPI 3.0.3 草案：9 个逻辑路径 / 10 个 operation（覆盖主方案 §6.1 全部资源）、20 个 schema、7 类统一错误响应；每个 operation 标注 D1 物理文件映射；固化 D5 缓存隔离约定 |
| `06-design-tokens.md` | 设计令牌表（表面/文本/品牌/判题语义色、间距、圆角、阴影、字体、布局、层级）、浅深映射、作用域隔离、暗色不沿用 filter 反色 |
| `07-motion-spec.md` | 动效令牌、13 项场景实现矩阵、减少动态效果双重控制与禁用/保留清单、工程要求 |
| `08-page-prototypes.md` | 六类页面 + SiteShell 的信息架构线框、区块与组件、五态（正常/空/加载/错/无权限）矩阵、移动端、动效、无 JS 降级；明确像素级高保真稿由 B2 补齐 |
| `09-decision-record.md` | **D1–D8 书面定型**（D2 为修订采纳）、依赖版本冻结、性能预算与验收口径、8 项文档↔代码偏差 V1–V8 登记、评审签认要求与 B1 开工前置清单 |
| `10-rollback-drill.md` | 回滚演练手册 v1：7 条不可逾越原则、B0 只读自检结果、四类故障预案、B1 后的 S1–S7 演练步骤、记录模板与验证清单 |
| `scripts/measure-baseline.sh` | 可复测 HTTP 基线采集（25 项 × N 轮，含可重复性判定） |
| `scripts/check-redirects.sh` | 解析 conf 并校验 47 条 301 与查询串透传 |
| `scripts/rollback-drill.sh` | 回滚前置条件只读自检 + S1–S7 登记 |
| `baseline-data/2026-11-20-run1.tsv` | 2 轮 × 25 项实测数据 |
| `baseline-data/2026-11-20-redirects.txt` | 301 校验实测（结论：dev 未加载兼容层） |
| `baseline-data/2026-11-20-rollback-precheck.txt` | 回滚前置自检结果 |

### 修改的既有文档（均为文档，非运行时代码）

1. `docs/frontend-modernization-batches.md` §8 执行台账：B0 状态 `未开始 → 进行中`，补关键指标、回滚演练、备注（D2 修订、V4/V5 前置整改）；表格下方新增 B0 交付说明与状态保持「进行中」的原因。
2. `README.md`「相关文档」新增 [W0/B0 基线冻结与回归资产](../../docs/w0-baseline/README.md) 链接。

## 验证方式与结果

| 验证项 | 方法 | 结果 |
|---|---|---|
| B0 红线「零运行时改动」 | `find src install.sh deploy.sh uninstall*.sh -newermt '20:30'` | **为空**；`git status` 中大量 PHP/判题改动均为本轮之前工作区既有未提交变更，本批未触碰 |
| 文档链接 | 遍历 `docs/w0-baseline/*.md` + 根 README + batches.md 的相对链接 | **断链 0** |
| 脚本语法 | `bash -n` × 3 | 全部 OK |
| 脚本实跑 | 三个脚本在 dev 实例实际执行并归档 | 采集 2 轮 × 25 项；301 解析 **47 条**；回滚自检 7 项 |
| 基线可重复性 | `measure-baseline.sh --runs 2 --check` | **25 项全部通过**：19 项偏差 0；6 项偏差 3 字节且缓存标记不同，判为确定性「缓存标记差异」，非测量抖动 |
| OpenAPI 草案 | `yaml.safe_load` + 覆盖核对 | 解析通过；9 路径 / 10 operation / 20 schema / 7 错误响应；**每个 operation 均有 `x-physical-file`**，无遗漏 |
| 301 清单 | 逐条核对 conf 第 6–53 行 + 脚本解析 | 47 条连续无缺号，全部带 `$is_args$args` |

### 实测发现的关键事实（已写入资产与台账）

1. **dev 实例在线但无数据**：`127.0.0.1:8080` HTTP 200、`OJ_NAME=MYOJ-DEV`；但 `problem.php?id=1000` 返回「错误信息」页、`status-ajax.php?solution_id=1` 返回 `10, 0, 0,unknown,0`（查无记录）。故本批只能冻结壳层响应与静态资源量级，真实数据规模基线须先建题造数（D8 / 待测项 M2、M4）。
2. **dev 实例未加载 301 兼容层**：47 条旧根路径实测全部 404。清单本身无误，但运行时验证需在加载 `legacy-redirects.conf` 的环境补做（B3/B11 前整改项）。
3. **首屏资源基线**：全站 CSS 641,240 B（`semantic.min.css` 628,345 B 占 98%）+ 全站 JS 365,394 B = **1,006,634 B ≈ 983 KiB**（未压缩，不含字体/图片/内联脚本）；即「混合期不得无评审增加 >10%」的比较基准，上限约 1,081 KiB。
4. **8 项文档↔代码偏差** V1–V8（D2 的 `static/app` 显式同步缺失、D3 的 XFF 缓存键、`cache_end.php` 写入被注释、`portal.php` require 路径、保活双周期、`?q=user_id` 鉴权旁路、`?t=json` 未脱敏、状态机阈值三处不一致、`$OJ_CSRF` 默认关闭等）全部**只登记、不修改**，移交 B1/B4/B10 归属批次处理。
5. **D2 修订采纳**：`install.sh` 现状是 `rsync -a --delete` + 19 条 `--exclude`、**无任何 `--include`**，`static/app/` 不存在且 `docs/deployment.md` 未提；默认「隐式全包含」能工作但不可审计。修订为 B1 必须补显式规则 + 建产物目录 + 同步文档 + dev 演练四项。

## 遗留问题与后续建议

1. **B0 状态保持「进行中」而非「已归档」**：资产已交付但**待评审签认**（D1–D8，尤其 D1/D3/D5 涉及部署与缓存安全）；且 Web Vitals（M1/M5）、真实数据规模（M2/M4）、301 运行时验证（M8）未采集。签认并补齐后更新台账为「已归档」。
2. **B1 开工前置清单**（见 `docs/w0-baseline/09-decision-record.md` §6）：① 资产评审通过 + D1–D8 书面签认；② dev 补 include 301 兼容层并跑 `check-redirects.sh` 全 PASS；③ dev 建题 + 传数据补齐真实基线；④ 精确依赖版本与 lockfile 方案评审；⑤ 确定 G1 门禁签认人；⑥ **按 AGENTS.md 高风险约定单独确认**后，才允许改 `install.sh` 与公共壳并在 dev 实例完整演练 rsync 同步。
3. **像素级高保真视觉稿**由 B2 的设计系统 + Storybook + 视觉回归基线补齐；B0 只冻结信息架构与五态矩阵，未用文字冒充设计稿。
4. 301 兼容层（`legacy-redirects.conf`）与生产配置的复核属上线前事项；所有 Web Vitals 与资源基线最终以生产只读观测复核，不把 dev 数值直接当线上结论。
5. `docs/frontend-modernization-batches.md` 文档头仍标「待评审；本文只做批次拆分，不代表已开始实施」，与「B0 已产出资产」并不冲突（该文档本身仍只做批次拆分），但评审通过后可一并更新文档状态说明。
6. 每完成一个批次应在 §8 台账追加指标对比与回滚演练结果；批次计划如调整需同步更新主方案第 13 章。

## 备注

- 本轮未执行任何部署脚本、未改数据库、未动判题服务、未清理缓存目录、未做破坏性操作。
- `docs/w0-baseline/scripts/` 下脚本为**测试资产**，不由 Web 运行时加载，需人工在 dev 实例执行；`baseline-data/` 为实测归档。
- B0 的回滚方式：删除 `docs/w0-baseline/` 目录即可，无任何运行时影响。
