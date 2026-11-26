# Modern OJ — V0.2 发布验收报告与运行手册

> 发布日期：2026-11-26
> 版本号：`0.2.0`
> 实施规格：[`../ToDoList/modern_oj_v0_2_spec.md`](../ToDoList/modern_oj_v0_2_spec.md)
> 架构决策：[`./adr/0001-queue-and-realtime-in-v0-2.md`](./adr/0001-queue-and-realtime-in-v0-2.md)
> 安全与运维手册：[`./runbooks/judge-threat-model-and-hardening.md`](./runbooks/judge-threat-model-and-hardening.md) · [`./runbooks/backup-restore-and-rollback.md`](./runbooks/backup-restore-and-rollback.md)

## 1. 里程碑完成总览（E0 – E4）

| 阶段 | 主题 | 状态 | 核心交付与验收结论 |
|---|---|---|---|
| **E0** | 契约收敛与并发可靠性护栏 | **已完成** | OpenAPI 3.1 单一契约源、前后端类型零漂移校验、10 Worker 并发认领/过期接管/旧 `claim_token` 双拒集成测试、CI PostgreSQL + Redis + `sqlc` 门禁 |
| **E1** | 判题引擎增强 | **已完成** | Python 3（`py_compile` 预检 + `.pyc` 字节码运行）、独立 `OLE` verdict、`COMPILING`/`RUNNING` 阶段、`submission_test_results` 单测试点脱敏明细、8 题双语言 16/16 复核、CodeMirror 按语言动态懒加载 |
| **E2** | 做题工作台与提交历史闭环 | **已完成** | `/submissions` 全局记录页、题目内“我的提交”与一键回填代码、题库 `SOLVED`/`ATTEMPTED` 徽章、桌面可拖拽双栏、快捷键 `Ctrl/Cmd + Enter`、本地草稿开关、公开样例/自定义短输入（≤4 KiB）沙箱在线自测 |
| **E3** | SSE 实时推送与共享基础设施 | **已完成** | 内网 Redis RESP2 客户端、多 API 实例共享 IP/会话限流、Worker 状态变更 Redis Pub/Sub 广播、`GET /api/v1/submissions/{id}/events` SSE 实时流（断连自动降级短轮询） |
| **E4** | 生产隔离拓扑、可观测性与验收 | **已完成** | 应用节点与独立 Judge 节点双层 Compose 拓扑、固化编译根文件系统镜像、Nginx HTTPS + SSE 配置、全链路 `X-Request-ID`、内网 Prometheus `/metrics`、k6 压测脚本与迁移回滚演练 |

> **明确边界回顾**：按 V0.2 锁定范围，账号注册/登录、匿名提交迁移认领、Web 管理后台、私有对象存储迁移与比赛系统留至 V0.3+。

---

## 2. 实测验收记录（原生 Ubuntu + PostgreSQL 18 + go-judge v1.14.1）

### 2.1 双语言判题诊断夹具（`make verify-judge` — 16/16 PASS）

| 语言 | 夹具文件 | 实测 Verdict | 关键核验项 |
|---|---|---|---|
| `cpp20` | `ac.cpp` | **AC** | 6/6 通过，返回 6 条脱敏 `testResults[]` |
| `cpp20` | `wa.cpp` | **WA** | 0/6 通过，6 个测试点全部运行并记录资源占用 |
| `cpp20` | `ce.cpp` | **CE** | 编译日志路径去敏且 ≤ 16 KiB，`testResults[]` 为空 |
| `cpp20` | `tle.cpp` | **TLE** | CPU 时间上限生效 |
| `cpp20` | `mle.cpp` | **MLE** | 300 MiB 分配触发 cgroup memory/swap 限制 |
| `cpp20` | `re.cpp` | **RE** | 空指针写入被信号终止 |
| `cpp20` | `ole.cpp` | **OLE** | 20 MiB 输出触发 16 MiB Collector 上限，独立返回 `OLE` |
| `cpp20` | `large-binary.cpp` | **AC** | 大于 64 KiB 可执行文件正常缓存与执行 |
| `cpp20` | `nul-output.cpp` | **WA** | 12 MiB `\0` 输出经 JSON 转义正常解码，无内存溢出 |
| `python3` | `ac.py` | **AC** | 6/6 通过，字节码缓存执行并自动清理 |
| `python3` | `wa.py` | **WA** | 0/6 通过，6 条脱敏测试点明细完整 |
| `python3` | `ce.py` | **CE** | `py_compile` 预检捕获 `SyntaxError` 并写入 `compileLog` |
| `python3` | `tle.py` | **TLE** | 死循环触发 CPU 时间限制 |
| `python3` | `mle.py` | **MLE** | 300 MiB `bytearray` 触发内存限制 |
| `python3` | `re.py` | **RE** | 未捕获异常非零退出判定 `RE` |
| `python3` | `ole.py` | **OLE** | 20 MiB 输出独立判定 `OLE` |

### 2.2 全题库双语言参考解复核（16/16 PASS）

`TestAllSeedProblemsPassCpp20AndPython3InGoJudge` 在真实 `go-judge` 中对 `P1001`–`P1008` 共 8 道题、56 个测试点执行 C++20 与 Python 3 标准解：
- 大规模性能题实测（Python 3）：
  - `P1005 区间前缀和`（$n=q=2\times 10^5$）：峰值约 `103 ms / 1000 ms`，`AC`
  - `P1007 最长递增子序列长度`（$n=2\times 10^5$）：峰值约 `88 ms / 2000 ms`，`AC`
  - `P1008 网格最短路径`（$1000\times 1000$ BFS）：峰值约 `503 ms / 2000 ms`，`AC`

### 2.3 并发、故障恢复、安全与性能指标

| 验收维度 | 实测结果 |
|---|---|
| **10 Worker 数据库竞争与故障注入** | `store_test.go` 独立 Schema 实测：12 单零重领；过期租约重领 `attempt_count=2`；旧 `claim_token` 续租/写回双拒；`attempt_count=3` 超时自动落库 `SE` |
| **10 客户端并发提交** | `scripts/verify-concurrency.py`：10 个唯一 UUID 全部 `AC`，零丢单 |
| **数据库迁移回滚演练** | `v02_e2e_test.go` 实测：`v0 → v5 → DownTo(v3) → Up(v5)` 完整可逆无报错 |
| **在线样例自测隔离性** | 自定义输入 `100 250` 真实沙箱返回 `350\n`（`200 OK`），正式 `submissions` 表记录数保持 `0`；超 4 KiB 返回 `400`，超频返回 `429` |
| **多实例共享限流与 SSE 鉴权** | 双 API 实例共享 Redis 配额准确触发 `429`；无 Cookie 或跨会话请求 `/submissions/{id}/events` 返回 `404`；拥有者实时接收 `FINISHED` 事件 |
| **可观测性与端口隔离** | 公网 `/metrics` 返回 `404`；内网管理端口准确暴露 `modern_oj_api_*` 与 `modern_oj_worker_*` Prometheus 指标；全响应附带 `X-Request-ID` |
| **题库 API 延迟预算（目标 p95 ≤ 300ms）** | 200 次连续实测：`p50 = 0.66 ms`、**`p95 = 0.83 ms`**、`p99 = 1.00 ms` |
| **前端分包与依赖隔离** | `/problems` 题库页不加载 CodeMirror 与 KaTeX；C++20（`@codemirror/lang-cpp`）与 Python 3（`python-language.ts`）均在题目工作台按所选语言动态 `import()` |

---

## 3. 运维与验证命令速查

```bash
# 本地开发启动（PostgreSQL + Redis + goose 迁移 + go-judge + Worker + API + Web）
make dev

# 契约与全量代码门禁
make contract-check
make check
make test-db

# 双语言全量判题与并发验收（需完整运行环境）
make verify-judge
make verify-concurrency
make test-e2e

# k6 题库延迟与混合语言压测
k6 run scripts/loadtest-k6.js
```
