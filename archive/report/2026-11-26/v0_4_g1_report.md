# V0.4 G1 ZIP 测试包安全解析管线验收报告

> 日期：2026-11-26
> 对应计划：`archive/ToDoList/2026-11-26/v0_4_g1_implementation_plan.md`
> 当前版本标识：`0.4.0-g1`

## 1. 交付内容

- 新增 `internal/testset/zip_import.go`，提供受限 `ParseZIP` 与数据库/对象存储一体化 `ImportZIP`。
- 生产限额：ZIP 压缩包 `≤ 64 MiB`、实际解压总字节 `≤ 256 MiB`、ZIP 条目 `≤ 400`。输入读取和解压均设上限，不只信任 ZIP 头声明。
- 拒绝路径穿越、Unix/Windows 绝对路径、反斜杠、盘符、符号链接、非普通文件、异常路径段、无关文件和空用例名。
- 按用例名自动配对 `.in` 与 `.out` / `.ans`；重复输入、重复输出、同组 `.out + .ans`、缺失配对均拒绝。按原始用例名排序生成连续 ordinal。
- 所有输入输出统一 LF，复用 G0 确定性 ZIP、SHA-256 和私有对象写入逻辑。导入用例默认 `is_sample=false`，不会因文件名猜测而公开隐藏数据。
- 上传对象使用 `uploads/testsets/` 命名空间；legacy 归档器只处理 `testsets/` 且摘要为空的迁移记录，不会误处理上传版本。

## 2. 数据库与失败收口

- 新增 sqlc 查询用于题目行锁、版本号分配、测试集/manifest 创建与失败状态更新；未修改已应用的 `00007` 迁移。
- 元数据在事务中创建为 `VALIDATING`，对象全部上传成功后才条件更新为 `READY`。
- 上传或 READY 更新失败时将版本收口为 `FAILED`；非法 ZIP 在数据库操作前拒绝。
- 导入不改变 `problems.active_testset_id`，激活操作仍留给 G3。
- 同题并发导入通过题目行锁串行分配版本号，失败版本也占用版本号，避免覆盖历史。

## 3. 实测结果

| 验证项 | 结果 |
|---|---|
| 安全解析单测 | 路径穿越、绝对路径、Windows 盘符/反斜杠、符号链接、非普通文件、无关文件、重复/缺失配对、空包全部拦截 |
| 限额测试 | 生产常量确认为 64 MiB / 256 MiB / 400 条；小额度注入验证压缩包、解压总量与条目数判断 |
| 正常解析 | `.out` / `.ans` 配对、排序、连续 ordinal、LF 规范化、确定性摘要与非公开样例默认全部通过 |
| 真实导入 | PostgreSQL 创建版本 2 并转为 READY；对象内容与规范化 ZIP 摘要一致；激活版本保持不变 |
| 非法导入 | 危险 ZIP 返回错误，数据库测试集数量不增加 |
| 上传故障注入 | 返回错误且版本转为 `FAILED` |
| legacy 隔离 | 上传后再次 `ArchiveLegacy` 处理数量为 0 |
| 并发导入 | 两个并发请求分别获得版本 4、5，无唯一约束冲突或元数据错配 |
| `make migrate` | 无待迁移版本，legacy 归档 0，幂等通过 |
| `make check` | 通过：OpenAPI、Web lint/format/typecheck/38 单测/build、Go vet/test/build |
| `make test-db` | 通过：API/Worker 竞态测试及 G0/G1 PostgreSQL 集成测试 |
| `make test-e2e` | **11/11 通过** |
| `make verify-judge` | **16/16 真实 verdict 通过** |
| `make verify-concurrency` | **10/10 唯一提交全部 AC** |

## 4. 边界与后续

- G1 是内部安全导入管线，不包含管理端 HTTP 上传端点、前端界面或测试集激活；这些按规划属于 G3/G4。
- 未新增第三方依赖、公开业务端点或隐藏测试 fixtures。
- 下一项为 **G2：Judge Worker 本地 CAS 缓存**，按 `testset_id + archive_sha256` 下载与缓存，加入 `singleflight`、磁盘上限和 LRU 清理，并接入真实对象存储判题读取。
