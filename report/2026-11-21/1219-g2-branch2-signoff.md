# G2 分支 2 书面签认与放行落盘 · 工作报告

> 日期：2026-11-21 12:19　轮次：第三轮（承接 [1207-g2-round2.md](1207-g2-round2.md)）
> 触发：项目所有者于 12:14 下达「**采用分支 2**」指令
> 关联：[14 · G2 判定书](../../docs/w0-baseline/14-g2-metrics.md) §2.2 · [11 · 签认记录 §9](../../docs/w0-baseline/11-review-signoff.md) · [16 · L11 整改项 §6.1](../../docs/w0-baseline/16-l11-remediation.md) · [验证汇总](../../docs/w0-baseline/baseline-data/2026-11-21-w1-g2-branch2-verification.txt)

---

## 1. 任务目标

将项目所有者对 [16 §6](../../docs/w0-baseline/16-l11-remediation.md) 五条待签认事项的书面裁定**精确落盘**，并据此更新 G2 门禁判定链、执行台账、全部状态文档与 CI 护栏。核心要求是**签认生效但不越权**：既让「采用分支 2」产生应有的解锁效果，又不借签认之名把绝对 LCP 的 FAIL 洗成 PASS、不伪造生产数据、不免除仍需运维窗口的前置项。

## 2. 判定逻辑（落盘前先确定边界）

复核 [16 §6](../../docs/w0-baseline/16-l11-remediation.md) 原文后确认两处必须同时遵守的约束：

- §6 第 2 项（本次被批准）定义了分支 2 的判定口径与「绝对 LCP 在 B11 退场后复核」；
- §6 末句白纸黑字写着「V5 造数、生产只读观测、真实灰度窗口、V4/P7 仍为 G2 放行的独立前置，**不因本整改项而免除**」。

因此采用**分层放行**，把闸门拆开而非笼统改一个状态：

| 闸门 | 签认前 | 签认后 | 依据 |
|---|---|---|---|
| G2（B3 → W2） | 未放行 | **放行（分支 2，有条件）** | §5 B3 验收标准 OR 分支 2「与经批准的服务端基线偏差有整改项」两半齐备 |
| W2（B5/B6）开工 | 冻结 | **解锁，可开工** | 分支 2 相对分支 1（冻结至 B11）的实质区别 |
| 生产全量灰度放量 | 未放行 | **未放行（不变）** | §6 末句四项独立前置，不免除、不伪造、不视为已测 |
| 绝对 LCP 复核 | 阻塞 G2 | **顺延 B11 退场后** | §6 第 2 项原文；分支 1 仍记 FAIL、03 §8 阈值未改 |

## 3. 所做改动

### 3.1 签认事实源（新增 / 主记录）

| 文件 | 改动 |
|---|---|
| `docs/w0-baseline/baseline-data/2026-11-21-g2-branch2-signoff.json` | **新建**机器可读签认记录：裁定条目、签认人/时间（`2026-11-21 12:14 CST`）、`signatory_same_as_g1=true`、`agent_self_approval=false`、生效闸门、7 项 unchanged_facts。供判定脚本与 CI 读取，避免「文档一句话就算签了」 |
| `docs/w0-baseline/11-review-signoff.md` | §7 签认栏新增一行；**新增 §9** 完整签认记录（五条逐项裁定、生效范围、5 条「不因签认改变」清单、机器可读记录索引、不追溯修改 §8）；§6 遗留项表 G2/L11 行更新；追加第三轮复核注 |
| `docs/w0-baseline/16-l11-remediation.md` | 标题/状态由「待签认稿」转「**已签认 · 分支 2 生效**」；§1 结论改写；§6 改「已裁定」并**新增 §6.1**（裁定表、精确到闸门的生效范围表、5 条不改变事项、不掩盖声明复核）；§7 风险条目按已批准更新 |

### 3.2 判定链与防伪造护栏

| 文件 | 改动 |
|---|---|
| `docs/w0-baseline/scripts/g2-relative-check.py` | **重写**：`read_signoff()` 读取签认记录并 fail-closed 校验；新增 `[B2]` 分支 2 判定；结论改为「**G2 放行（分支 2，有条件）/ W2 解锁 / 生产全量灰度未放行**」；**如实保留 `[B] 分支 1 绝对预算：FAIL`、F/G N/A、独立前置清单**；`--fail-on-gate` 改为「放行且证据完整才 exit 0」 |
| `docs/w0-baseline/baseline-data/2026-11-21-w1-g2-relative.txt` | 由新脚本重生成 |
| `.github/workflows/frontend-ci.yml` | 头部注释同步；push/pr 路径白名单两处显式加入签认 JSON；「G2 judgement evidence consistency」护栏**加强**：新增签认记录字段断言、`[B] 仍 FAIL` / `[B2] PASS` / F·G N/A / 生产放量未放行 / `A-LCP` 保持启用等 11 条断言 |
| `docs/w0-baseline/14-g2-metrics.md` | §1 结论重写为放行 + **三轮判定演进表**（保留前两轮 FAIL 历史）；顶部状态行；§2.1 矩阵状态列；**新增 §2.2** 签认与生效范围；§5 前置重新分组（第 4 项已完成、其余为生产放量前置）；§8 复测命令；§9 关系 |

### 3.3 台账与状态文档

| 文件 | 改动 |
|---|---|
| `docs/frontend-modernization-batches.md` | §8 台账 B3 行门禁列与备注列更新；追加**第三轮回填**（裁定、判定链同步、不改变事项、历史注记时点说明） |
| `docs/w0-baseline/12-w1-precondition-review.md` | §5 G2/L11 行更新；§6 结论追加第三轮签认补充（V4/V5/P7 仍受阻） |
| `docs/w0-baseline/README.md` | 交付日期行、资产表（新增签认 JSON 与第三轮验证汇总行、16/判定脚本/证据描述更新）、§6 未完成项定位、§8.2 交付表、**新增 §8.5 第三轮签认**、复测命令补 `--fail-on-gate` |
| `README.md` / `docs/deployment.md` / `docs/technology-architecture.md` / `docs/development-instance.md` | 「当前门禁状态」段改写为「分支 2 已签认 → 有条件放行 / W2 解锁」，并保留「绝对 LCP 仍 FAIL、生产全量灰度未放行、独立前置不免除」 |
| `src/web/frontend/README.md` | 「G2 门禁状态（必读）」整段重写 |
| `docs/w0-baseline/baseline-data/2026-11-21-w1-g2-branch2-verification.txt` | **新建**全量验证汇总 |
| `report/2026-11-21/1219-g2-branch2-signoff.md` | 本工作报告（同日新增，不覆盖已有报告） |

**零改动**：四个安装/卸载脚本、`theme/header.php` / `theme/css.php` 等公共壳、第三方资源、任何 PHP/JS/CSS 运行时代码、数据库与判题数据、灰度开关（仍默认全关）。

## 4. 验证方式与结果

| 项目 | 结果 |
|---|---|
| 前端全门禁 | typecheck / lint / stylelint / format:check / test（**Vitest 69 PASS**）/ build / check:bundle **7/7 exit 0** |
| 产物预算 | `home-Chpi3IpT.js` hash 未漂移；初始 JS raw 78,774 B / gzip 30,840 B ≤ 170 KiB；新增资源 raw 90,142 B ≤ 98 KiB |
| 黑盒回归 | `verify-w1.py` **56 PASS / 0 FAIL**（含 T7）；`rollback-s4-drill.py` **20 PASS / 0 FAIL** |
| 判定链 | `[A] PASS / [B] FAIL / [B2] PASS / [C] PASS / [D] PASS / [E] PASS / F·G N/A`；`--fail-on-gate` exit 0 |
| CI | YAML 解析通过（16 steps、3 triggers、路径白名单两处同步）；护栏本地模拟 **11/11 断言 OK** |
| 签认记录 | JSON 字段校验通过，`agent_self_approval=false` |
| 链接 | 全库 44 个 Markdown 文件 / **323 个本地链接 / 0 失效** |
| 工作区状态 | 开关显式全关（`enabled=false, pages=[]`）；`A-LCP` 仍触发、看板继续如实显示超标 |

## 5. 遗留问题与后续建议

1. **生产全量灰度仍未放行**，四项独立前置保持「未完成 / 不伪造 / 不视为已测」：V5 造数后重采 p75、生产只读观测复核、真实灰度窗口采 M9/M10/M12、V4 301 实测与 P7 补丁灰度（P7 草案仍未应用，权限硬阻无变化）。它们按本次签认定位于**生产放量与 W5 终验**阶段，不构成 W2 开工门禁。
2. **绝对 LCP 仍 FAIL**（gray p75 7592 ms > 2500 ms），复核顺延至 **B11 退场 Semantic UI** 后（[16 §5](../../docs/w0-baseline/16-l11-remediation.md) 触发条件 1）。W2–W4 每批次须持续监控 M1–M3，不得把「分支 2 放行」扩大解释为「性能已达标」。
3. `A-LCP` 告警保持启用、不静默、不调参；`monitor-dashboard.py --fail-on-alert` 值守会持续报 critical（这是如实报告，不是故障）。
4. G3 / G4 不受本次签认覆盖，仍按各自门禁规则；代理不得自批后续门禁。
5. W2（B5/B6）现已解锁，后续批次开工前请按 [分批计划 §8](../../docs/frontend-modernization-batches.md) 常规流程确认，并注意 W2–W4 页面共享同一公共壳、LCP 会同样超标。
