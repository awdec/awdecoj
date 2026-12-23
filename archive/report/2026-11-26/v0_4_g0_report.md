# V0.4 G0 对象存储抽象与版本化迁移验收报告

> 日期：2026-11-26
> 对应计划：`archive/ToDoList/2026-11-26/v0_4_g0_implementation_plan.md`
> 基线：V0.3 收尾提交 `e3ece00`
> 当前版本标识：`0.4.0-g0`

## 1. 交付内容

### 私有对象存储

- 新增 `internal/objstore` 统一 Put/Get/Delete 接口。
- 本地 `file://` 驱动：根目录 `0700`、对象 `0600`、临时文件原子替换、写入长度与 SHA-256 校验、幂等删除；拒绝绝对路径、`..`、反斜杠、异常分隔符与符号链接逃逸。
- S3/MinIO 驱动：标准库实现 AWS Signature V4，支持自定义 endpoint、region、bucket、path-style 和可选 session token；HTTP 错误不携带凭据或响应正文。
- 未新增第三方 Go 或 Web 依赖，因此没有新增许可证审查项，也没有依赖包体积增量。

### 数据模型与可见性

- 新增 `db/migrations/00007_problem_versions_and_testsets.sql`。
- `problems` 增加 `visibility`、`active_version_id`、`active_testset_id`；普通题库查询只暴露 `PUBLIC`，预留 `CONTEST_ONLY`。
- 新增 `problem_versions`、`test_sets`、`test_case_manifests`，包含不可变版本、对象键、逐点摘要、大小、比较器与状态字段。
- `submissions` 增加 `problem_version_id` / `testset_id`；迁移回填历史提交，当前用户提交查询在创建时绑定激活版本。
- G2 前 Worker 继续读取既有 `test_cases`，本次没有改动真实判题执行链路。

### Legacy 测试集归档

- 新增 `internal/testset` 与 `apps/api/cmd/testset-archive`。
- P1001–P1008 各创建 1 个题目版本和 1 个测试集，56 个测试点全部生成 manifest。
- 输入/输出统一为 LF，逐对象上传前核对 manifest 的对象键、大小和 SHA-256；随后生成固定排序、固定时间戳的确定性 ZIP。
- 只有全部对象上传成功后才将测试集更新为 `READY`；失败可重试，已就绪测试集不会重复归档。
- `make migrate` 与 `make dev` 已接入归档；默认对象目录为被 `.gitignore` 排除的 `.data/objstore`。

## 2. 实测结果

| 验证项 | 结果 |
|---|---|
| 开发库 `make migrate` | **8 个测试集 / 56 个测试点归档成功** |
| 再次 `make migrate` | **0 个测试集 / 0 个测试点**，幂等通过 |
| 独立 PostgreSQL Schema 集成 | 8 个 READY 测试集、8 个题目版本、56 个 manifest；所有 ZIP 与数据库 SHA-256 一致 |
| 提交版本绑定 | 历史提交回填与新用户提交均绑定当前激活版本 |
| 可见性 | `CONTEST_ONLY` 题目不能通过普通公开题目查询读取 |
| 回滚 | `v7 -> v6 -> v7` 通过；完整链路另完成 `v7 -> v3 -> v7` |
| 对象存储单测 | 本地往返、权限、危险键、符号链接、摘要/长度错误、S3 请求、官方 SigV4 向量与错误去敏全部通过 |
| `make check` | 通过：OpenAPI、ESLint、Prettier、TypeScript、38 个 Web 单测、Go vet/test、Web/Go 构建 |
| `make test-db` | 通过：API/Worker 竞态与故障恢复、G0 迁移/归档/回滚测试 |
| `make test-e2e` | **11/11 通过** |
| `make verify-judge` | **16/16 真实 verdict 通过** |
| `make verify-concurrency` | **10/10 唯一提交全部 AC** |
| 隔离新 API/Worker 完整链路 | 通过；题库 API `n=200`，`p95 = 1.424474ms` |

## 3. 安全与边界确认

- 隐藏测试输入/输出只写入本地忽略目录或配置的私有 S3 bucket，没有新增公开 fixture、API 字段或前端数据。
- 归档日志只输出测试集和测试点数量，不输出测试内容、对象正文或凭据。
- 所有判题结果仍来自真实 go-judge 沙箱，未引入 Mock verdict 或绕过执行的路径。
- G0 无公开业务端点变化；OpenAPI 仅更新版本标识与说明，生成类型已同步。

## 4. 后续任务

下一项为 **G1：ZIP 测试包安全解析管线**，实现上传 ZIP 的路径穿越/绝对路径/符号链接拦截、压缩与解压限额、文件数限制、`.in` / `.out` / `.ans` 配对和私有存储写入。Worker CAS 缓存与对象存储判题读取仍按规划在 G2 实施。
