# V0.4 G2 Judge Worker 本地 CAS 缓存验收报告

> 日期：2026-11-26
> 对应计划：`archive/ToDoList/2026-11-26/v0_4_g2_implementation_plan.md`
> 当前版本标识：`0.4.0-g2`

## 1. CAS 实现

- 新增 `services/judge-worker/internal/testsetcache`，以 `testset_id + archive_sha256` 为缓存键。
- 缓存根目录与逐目录权限为 `0700`，ZIP、ready 标记和逐点文件为 `0600`；先在暂存目录完整写入，再原子发布。
- 下载验证 ZIP SHA-256，复用 G1 安全 ZIP 解析，逐点核对 manifest 的 ordinal 与输入/输出摘要，并恢复 `is_sample` 标记。
- 缓存命中同样校验 ZIP、ready 标记和逐点内容；损坏缓存自动重新下载修复。所有本地读取均限制在预期大小内并拒绝符号链接。
- 使用 `singleflight` 合并同键并发下载，每个调用方持有独立引用；引用未释放的测试集不会被 LRU 淘汰。
- 支持可配置容量，按最近使用时间清理闲置目录。为不打断在途判题，引用期间允许暂时超过容量，释放后继续清理；单个测试集超过容量时直接拒绝落盘。

## 2. Worker 判题链路切换

- 正式提交认领 CTE 同时读取提交绑定或兼容空绑定的 READY 测试集，保留 `FOR UPDATE OF s SKIP LOCKED`、租约和 `claim_token` 语义。
- Worker 主流程已删除 `test_cases` 与公开样例旧查询，正式判题只从 CAS 获取测试点；下载和 manifest 读取纳入租约取消上下文。
- 样例自测读取当前激活测试集，只向运行器传递 `is_sample=true` 的测试点；自定义短输入不读取测试集。
- 提交创建的 `total_count` 同步改为激活测试集的 `case_count`，避免新旧数据源数量不一致。
- `test_cases` 仅保留为种子来源、公开样例查询和种子参考解复核用途，不再是正式判题数据源。
- 新增 `WORKER_TESTSET_CACHE_DIR` 与 `WORKER_TESTSET_CACHE_MAX_BYTES`；生产 Judge 容器使用非 root 可写缓存卷和私有 S3 配置，无新增公网端口。

## 3. 依赖说明

`golang.org/x/sync v0.25.0` 已存在于原 go.mod/go.sum 的间接依赖，本次仅因 `singleflight` 改为直接依赖，没有升级版本或引入新的供应链模块。该模块由 Go 官方维护，采用 BSD-3-Clause，singleflight 代码体积很小，对 Worker 二进制影响可忽略。

## 4. 实测结果

| 验证项 | 结果 |
|---|---|
| 同键并发 | 8 个并发 Load 只下载 1 次，样例标记与内容一致 |
| 缓存命中与重启 | 新 Cache 实例复用磁盘缓存，下载次数仍为 1 |
| 损坏修复 | 篡改逐点文件后自动重新下载并恢复正确内容 |
| 完整性 | 错误 ZIP 摘要、manifest 摘要不匹配均拒绝 |
| 文件边界 | ZIP、ready 标记和逐点文件按预期大小受限读取，符号链接不作为普通文件接受 |
| LRU | 最旧闲置目录依次淘汰；在途引用不被清理；超容量单集不发布 |
| 权限 | 缓存根目录 `0700`、逐点文件 `0600` |
| Worker Store | 认领返回 READY 测试集、存储键、摘要与 6 条 manifest；样例标记保留 |
| `make test-db` | 10 Worker 零重领、过期接管、旧 token 双拒、重试耗尽及 G0/G1/G2 集成测试通过 |
| `make check` | OpenAPI、Web lint/format/typecheck/38 单测/build、Go vet/test/build 全部通过 |
| 隔离真实全链路 | 先归档 8 套/56 点至私有对象存储，再由新 Worker 下载、缓存并判题，完整通过 |
| `make verify-judge`（隔离新 Worker） | **16/16 真实 verdict 通过** |
| `make verify-concurrency`（隔离新 Worker） | **10/10 唯一提交全部 AC** |
| 样例自测与 SSE | 自定义输入真实沙箱运行、公开样例与状态事件全链路通过 |
| `make test-e2e` | **11/11 通过** |
| 题库 API | `n=200`，最终复验 `p95 = 1.368556ms` |
| 生产 Judge Compose | 配置校验通过 |

## 5. 边界与后续

- 本次不修改公开 API 端点、verdict 状态机或迁移文件，不包含管理端题目编辑功能。
- 缓存、下载或清单错误均按系统错误重试，不会切换到另一测试集或伪造 verdict。
- 下一项为 **G3：管理端题库 API 与标程验题**，包括草稿、版本保存、测试集上传/激活、可见性隔离、沙箱标程验证与审计日志。
