# V0.4 G0 对象存储抽象与版本化迁移实施计划

> 日期：2026-11-26
> 对应规格：`ToDoList/modern_oj_v0_3_to_v1_0_plan.md` §2（G0）与 §5（V1.1 可见性衔接）

## 验收标准

1. `internal/objstore` 提供统一的 Put/Get/Delete 接口，支持本地 `file://` 与 S3/MinIO；本地目录权限为 `0700`、对象权限为 `0600`，拒绝路径穿越、绝对路径和符号链接逃逸，写入采用临时文件原子替换并校验长度与 SHA-256。
2. S3/MinIO 驱动使用 AWS Signature V4，支持自定义 endpoint、region、bucket、path-style 与可选 session token；凭据只从环境读取，不写入日志或错误响应。G0 不新增第三方依赖。
3. 新增 `00007_problem_versions_and_testsets.sql`：题目可见性、不可变题目版本、测试集、逐测试点对象清单与提交版本绑定全部落库；普通题库查询只暴露 `PUBLIC` 题目。
4. 迁移为 P1001–P1008 创建第 1 版题目与测试集元数据，为既有提交回填版本绑定；新增提交在创建时绑定当前激活版本。
5. 提供幂等归档命令，将既有 56 个测试点规范化为 LF，逐对象写入私有存储并生成确定性 ZIP；对象全部上传成功后才将测试集标记为 `READY`。重复执行不新增版本、不重复归档已就绪测试集。
6. `make migrate` 在空库完成迁移与归档；`v7 -> v6 -> v7` 回滚重放成功；`sqlc generate` 无差异；现有 V0.3 API、真实判题与 E2E 保持通过。
7. 隐藏测试输入/输出只进入被 `.gitignore` 排除的本地运行目录或私有 S3 bucket，不写入公开 API、日志、前端产物或新的仓库 fixtures。

## 实施步骤

### 1. 对象存储抽象与测试

- 定义受控对象键校验和 Put/Get/Delete 接口。
- 实现本地驱动：私有目录、原子写入、内容摘要校验、幂等删除与逃逸防护。
- 实现 S3 驱动：标准库 SigV4 签名、路径/虚拟主机寻址、受限错误响应。
- 单测覆盖往返读写、篡改/长度错误、危险键、符号链接、S3 签名请求与 HTTP 错误。

### 2. `00007` 数据模型与查询

- `problems` 增加 `visibility`、`active_version_id`、`active_testset_id`。
- 新建 `problem_versions`、`test_sets`、`test_case_manifests`，保留 V1.1 的 `CONTEST_ONLY` 与比较器扩展字段。
- `submissions` 增加可空 `problem_version_id` / `testset_id` 并回填历史记录；新提交查询同步绑定激活版本。G2 前 Worker 继续读取既有 `test_cases`，避免提前改变判题链路。
- 新增归档所需 sqlc 查询并重新生成代码。

### 3. Legacy 测试集归档

- 新增 `internal/testset` 与 `apps/api/cmd/testset-archive`。
- 按 ordinal 生成 `0001.in` / `0001.out`（含 `.ans` 兼容留给 G1 上传管线），逐对象上传后生成固定时间戳、固定排序的 ZIP。
- 归档结果与数据库清单核对大小和 SHA-256，最后单行条件更新为 `READY`；失败可安全重试。
- `make migrate` 与 `scripts/dev.sh` 接入归档命令，默认写入 `.data/objstore`。

### 4. 集成验证与文档

- 真实 PostgreSQL 独立 Schema 验证 8 个版本、8 个 READY 测试集、56 个 manifest、ZIP/对象摘要、幂等重跑、提交绑定与迁移回滚。
- 运行 `make check`、`make test-db`、`make verify-judge`、`make verify-concurrency`、`make test-e2e`。
- 更新 `.env.example`、`.gitignore`、种子说明、README 与版本状态，形成 `archive/report/2026-11-26/v0_4_g0_report.md`。。

## 边界

- G0 不实现 ZIP 上传 HTTP API（G1）、Worker CAS 下载/读取（G2）、出题管理 API（G3）或前端后台（G4）。
- 不删除既有 `test_cases`；待 G2 完成对象存储判题链路并验证后再决定兼容层收敛。
- G0 无新增公开 API，因此 OpenAPI 业务契约不变。
