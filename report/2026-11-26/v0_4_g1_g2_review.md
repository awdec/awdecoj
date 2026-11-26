# V0.4 G1 与 G2 完成情况审查报告

> 审查依据：[modern_oj_v0_3_to_v1_0_plan.md §2](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md#L87-L112)、[v0_4_g1_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v0_4_g1_implementation_plan.md)、[v0_4_g2_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v0_4_g2_implementation_plan.md)、`AGENTS.md` 完成定义
> 审查提交：`33f3094`（G1）、`7fa7f7a`（G2）
> 审查日期：2026-11-26

## 结论

**V0.4 G1 与 G2 总体已高质量完成，无阻塞后续推进的 P0 缺陷，可准出并进入 G3（管理端题库 API 与标程验题）。**

- **G1（ZIP 测试包安全解析管线）**：安全限额、路径穿越/符号链接拦截、`.in`/`.out`/`.ans` 配对、LF 规范化、隐式样例零泄露、数据库行锁并发版本分配、`VALIDATING → READY / FAILED` 收口与 legacy 归档隔离均已完整落地并具备单测与 PostgreSQL 集成测试覆盖。
- **G2（Judge Worker 本地 CAS 缓存）**：`testset_id + archive_sha256` 私有目录缓存、`0700`/`0600` 权限、暂存原子发布、命中二次完整性校验与损坏自愈、`singleflight` 并发合并、引用计数保护与闲置 LRU 淘汰、生产 Judge 非 root 缓存卷配置均已落地；正式判题与样例自测已切换至 CAS，不再从 `test_cases` 读取隐藏数据。
- **非阻塞隐患与 G3/G4 衔接注意点**：存在 5 项 P1/P2 级架构与性能提醒（见第 4 节），建议在 G3/G4 或后续迭代中跟进。

---

## 1. 本次实测验证情况

| 验证项 | 结果 | 说明 |
|---|---|---|
| `go test ./...` | ✅ 通过 | 全部 Go 包测试通过（G1 `internal/testset`、G2 `services/judge-worker/...` 均 `-count=1` 无缓存复跑通过） |
| `go vet ./... && go build ./...` | ✅ 通过 | 静态检查与全量 Go 编译无异常 |
| `REQUIRE_DB_TESTS=1` PostgreSQL 集成测试 | ✅ 通过 | `./apps/api/internal/store/...`（3.018s）、`./internal/testset/...`（2.217s）、`./services/judge-worker/internal/store/...`（2.769s）全部通过；覆盖真实导入、失败收口、legacy 隔离、并发版本分配、10 Worker 并发认领、租约超时接管与测试集绑定 |
| `go test -race` | ⚠️ 未能在本环境重跑 | 当前终端环境缺少 `gcc`（`cgo: C compiler "gcc" not found`） |
| `make check`（前端 lint/format/typecheck/test/build + OpenAPI check） | ⚠️ 未能在本环境重跑 | 当前终端环境 PATH 中无 `node`/`pnpm` |
| `make verify-judge` / `make verify-concurrency` / `make test-e2e` / `RUN_V02_FULL_VERIFY=1` / `compose config` | ⚠️ 未能在本环境重跑 | 需完整 dev 服务与 Docker/go-judge 环境；上次执行记录见 [v0_4_g1_report.md](file:///home/awdec/myoj/report/2026-11-26/v0_4_g1_report.md) 与 [v0_4_g2_report.md](file:///home/awdec/myoj/report/2026-11-26/v0_4_g2_report.md) |
| Git 与版本一致性 | ✅ 清洁且一致 | 工作区 clean；`HEAD` 为 `7fa7f7a`；`internal/version/version.go`、`contracts/openapi.yaml`、`README.md`、`AGENTS.md` 与规划书均统一为 `0.4.0-g2` |

---

## 2. G1 逐项验收对照（[zip_import.go](file:///home/awdec/myoj/internal/testset/zip_import.go)、[testsets.sql](file:///home/awdec/myoj/db/queries/testsets.sql)）

| 验收标准 | 判定 | 代码核验依据 |
|---|---|---|
| 1. 体积与条目数限额，实际读取再计数 | ✅ 通过 | `MaxArchiveBytes = 64 MiB`、`MaxUncompressedBytes = 256 MiB`、`MaxArchiveFiles = 400`；输入使用 `io.LimitReader(reader, MaxArchiveBytes+1)`，条目解压同时校验头声明与 `io.LimitReader(file, remaining+1)` 实际累加字节（[zip_import.go#L61-L141](file:///home/awdec/myoj/internal/testset/zip_import.go#L61-L141)），`TestParseZIPLimits` 覆盖 |
| 2. 拒绝危险路径、符号链接、非普通文件与无关文件 | ✅ 通过 | 拒绝 `ModeSymlink` 与非普通文件；`validateZIPName` 拦截空串、非 UTF-8、`\0/\r/\n`、`\`、前导 `/`、`path.Clean` 不一致、`.`/`..`/空段及首段 `:` 盘符（[zip_import.go#L87-L113](file:///home/awdec/myoj/internal/testset/zip_import.go#L87-L113)、[L172-L187](file:///home/awdec/myoj/internal/testset/zip_import.go#L172-L187)）；14 类异常用例由 `TestParseZIPRejectsUnsafeOrInvalidEntries` 覆盖 |
| 3. `.in`/`.out`/`.ans` 配对、排序与防泄露 | ✅ 通过 | 拒绝重复输入/输出、同组 `.out + .ans`、缺配对及空包；按用例名排序生成连续 `Ordinal`，全部默认 `IsSample: false`（[zip_import.go#L118-L169](file:///home/awdec/myoj/internal/testset/zip_import.go#L118-L169)） |
| 4. LF 规范化、确定性 ZIP 与 legacy 隔离 | ✅ 通过 | 复用 `BuildArchive`（[archive.go#L52-L92](file:///home/awdec/myoj/internal/testset/archive.go#L52-L92)）；上传命名空间为 `uploads/testsets/<id>/...` 且写入 `ArchiveSha256`，而 `ListTestSetsPendingArchive` 仅扫描 `storage_key LIKE 'testsets/%' AND archive_sha256 = ''`（[testsets.sql#L1-L7](file:///home/awdec/myoj/db/queries/testsets.sql#L1-L7)） |
| 5. `VALIDATING → READY/FAILED` 状态机且不改激活版本 | ✅ 通过 | 事务内落库 `VALIDATING`，全部对象上传并核对 manifest 后条件更新 `MarkTestSetReady`，异常时 `defer` 用独立 5s context 标记 `FAILED`，不触碰 `problems.active_testset_id`（[zip_import.go#L200-L282](file:///home/awdec/myoj/internal/testset/zip_import.go#L200-L282)） |
| 6. 同题并发导入串行化 | ✅ 通过 | 事务内先执行 `LockProblemForTestSetImport`（`FOR UPDATE`），再 `GetNextTestSetVersion` 分配版本号（[testsets.sql#L26-L36](file:///home/awdec/myoj/db/queries/testsets.sql#L26-L36)）；真实库并发测试验证双协程分别获得版本 4、5 |
| 7. 边界与依赖纪律 | ✅ 通过 | 未修改已应用迁移 `00007`、未提前暴露 HTTP/UI、未引入第三方依赖 |

---

## 3. G2 逐项验收对照（[cache.go](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go)、[main.go](file:///home/awdec/myoj/services/judge-worker/cmd/worker/main.go)、[judge.sql](file:///home/awdec/myoj/db/queries/judge.sql)）

| 验收标准 | 判定 | 代码核验依据 |
|---|---|---|
| 1. `testset_id + archive_sha256` 缓存键、权限与原子发布 | ✅ 通过 | 键格式 `TestSetID + "-" + ArchiveSHA256`；根目录 `0700`、文件 `O_EXCL` `0600`；先在 `.staging-*` 写完 `.ready` 后 `os.Rename` 发布，目标损坏时清除重建（[cache.go#L176-L219](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L176-L219)、[L419-L429](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L419-L429)） |
| 2. 双重完整性校验与损坏自愈 | ✅ 通过 | 下载前后均校 `ArchiveSHA256`、调用 `testset.ParseZIP` 并用 `matchManifests` 核对逐点 `Ordinal`、输入输出 SHA-256 及恢复 `IsSample`；命中走 `readReady` 受限读取（拒绝 symlink + `LimitReader`），失败自动重下修复（[cache.go#L128-L167](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L128-L167)、[L222-L262](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L222-L262)） |
| 3. `singleflight` 合并与引用计数保护 | ✅ 通过 | `c.acquire(key)` 递增引用后通过 `c.group.Do` 合并下载，调用方持有 `CachedTestSet.Release()` 句柄；`cleanupLocked` 跳过 `refs > 0` 或当前安装目录（[cache.go#L101-L126](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L101-L126)、[L332-L335](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L332-L335)） |
| 4. 容量上限、LRU 淘汰与超限拒绝 | ✅ 通过 | `download` 提前估算总字节超 `c.maxBytes` 即拒绝发布；`cleanupLocked` 扫描根目录并按 `lastUsed` 升序清理闲置条目，支持重启后按磁盘 `ModTime` 感知既有缓存（[cache.go#L168-L174](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L168-L174)、[L308-L356](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L308-L356)） |
| 5. 正式判题与样例自测数据源切换 | ✅ 通过 | `ClaimSubmission` 绑定 `COALESCE(s.testset_id, p.active_testset_id)` 且要求 `ts.status = 'READY'`，保留 `FOR UPDATE OF s SKIP LOCKED`（[judge.sql#L11-L52](file:///home/awdec/myoj/db/queries/judge.sql#L11-L52)）；`process` 与 `processSampleRun` 均经 `loadCachedTestSet` 获取测试点，`processSampleRun` 仅取 `row.IsSample` 用例（[main.go#L226-L234](file:///home/awdec/myoj/services/judge-worker/cmd/worker/main.go#L226-L234)、[L356-L377](file:///home/awdec/myoj/services/judge-worker/cmd/worker/main.go#L356-L377)）；API 提交创建同步按 `active_testset_id` 读取 `ts.case_count`（[users.sql#L314-L342](file:///home/awdec/myoj/db/queries/users.sql#L314-L342)） |
| 6. Worker 配置与生产容器缓存卷 | ✅ 通过 | `WORKER_TESTSET_CACHE_DIR` / `WORKER_TESTSET_CACHE_MAX_BYTES` 校验完备（[config.go#L50-L72](file:///home/awdec/myoj/services/judge-worker/internal/config/config.go#L50-L72)）；[Dockerfile.worker](file:///home/awdec/myoj/infra/Dockerfile.worker) 为 `65532:65532` 预置 `/data/testset-cache`，[compose.prod.judge.yaml](file:///home/awdec/myoj/infra/compose.prod.judge.yaml#L48-L84) 挂载 `testset-cache` 卷并保持 `read_only: true`、无新增公网端口 |
| 7. 依赖审查 | ✅ 通过 | `go.mod` 仅将原间接依赖 `golang.org/x/sync v0.25.0` 转为直接依赖（Go 官方维护，BSD-3-Clause），无供应链与体积风险 |

---

## 4. 发现的非阻塞问题与 G3/G4 衔接建议

1. **[P1 / 架构隐患] `singleflight.Do` 共享首个调用方 `ctx`（[cache.go#L108-L110](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L108-L110)）**
   - `ensureLoaded` 直接使用第一个进入 `c.group.Do` 的调用方 `ctx`（在 Worker 中即绑定租约心跳的 `judgeCtx`）。当前 Worker 为单任务串行循环不会触发同键并发，但若后续支持单 Worker 多并发判题，首个调用方因租约丢失取消 `ctx` 将连带导致同一批次等待该下载的其他正常任务失败。
   - **建议**：未来引入进程内并发判题时，改用独立下载超时上下文 + `DoChan` 配合各调用方 `select <-ctx.Done()` 等待。

2. **[P2 / 性能权衡] 每次缓存命中均全量解压并读取所有用例文件（[cache.go#L128-L132](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L128-L132)、[L222-L262](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L222-L262)）**
   - `ensureLoaded` 每次 `Load` 都重新执行 `readReady`（完整读取 `archive.zip`、调用 `testset.ParseZIP` 解压计算 SHA-256、再逐个读取 `.in`/`.out` 对比）。虽然防磁盘篡改能力强，但对于接近 256 MiB 上限的大测试集和高频提交场景会带来较高 CPU 与磁盘 I/O 开销。可作为后续压测时的优化候选（如进程内只读缓存已校验版本或仅做文件哈希校验）。

3. **[P2 / G3-G4 约束] `matchManifests` 要求连续 `Ordinal`（[cache.go#L379-L394](file:///home/awdec/myoj/services/judge-worker/internal/testsetcache/cache.go#L379-L394)）**
   - `ParseZIP` 按用例名（`sort.Strings` 字典序）重编 `Ordinal = 1..N`，`matchManifests` 严格校验 `item.Ordinal == manifest.Ordinal`。当前种子题 `P1001`–`P1008` 与 G1 导入均为连续 `1..N`；但提醒 **G3/G4 在维护测试集或编辑样例标记时**，务必保持 `test_case_manifests.ordinal` 与 ZIP 内用例名字典序一致且连续，前端清单预览也应提示字典序规则（如建议补零 `001.in`）。

4. **[P2 / 资源管理] `ImportZIP` 失败后未回滚已写入对象存储的分片对象（[zip_import.go#L240-L270](file:///home/awdec/myoj/internal/testset/zip_import.go#L240-L270)）**
   - 若上传到第 $k$ 个测试点或更新 `READY` 失败，数据库会收口为 `FAILED`，但先前已写入 `uploads/testsets/<id>/cases/...` 的对象留在存储中。因每次使用独立 UUID 且仅 `READY` 可被激活，不影响正确性；建议后续纳入异步/定期对象 GC，并在 G3 HTTP 上传端点限制单请求体大小、超时与上传并发数以控制内存峰值。

5. **[P2 / G3 衔接] `ClaimSubmission` 仍从 `problems` 表读取时限与内存限制（[judge.sql#L16-L17](file:///home/awdec/myoj/db/queries/judge.sql#L16-L17)）**
   - 目前 `ClaimSubmission` 取 `p.time_limit_ms` 与 `p.memory_limit_mb`，而非 `s.problem_version_id` 对应的 `problem_versions` 行。G2 不涉及题目版本编辑，当前行为正确；进入 G3 实现版本保存与发布时，需同步更新 `ClaimSubmission`（或确保 `problems` 始终与 `active_version_id` 同步并在提交认领时按版本读取）。

---

## 5. 后续建议

1. 当前 G1、G2 已满足进入 **G3（管理端题库 API 与标程验题）** 的全部前置条件，可直接推进 G3 实施。
2. 在具备完整本地环境（Node 24 / pnpm / gcc / Docker / go-judge）时，建议在 G3 启动前或 G3 收尾时顺带复验一次 `make check`、`CGO_ENABLED=1 go test -race ./...` 与 `RUN_V02_FULL_VERIFY=1 go test ./tests -run TestLiveV02FullEndToEndAndRollbackDrill`。
