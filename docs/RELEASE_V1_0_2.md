# Modern OJ — V1.0.2 发布说明（补录）

> 版本基线：`1.0.2`（Git Tag：`v1.0.2`）  
> 发布提交：`97c6f4613e03fb38d8378c7360843eb0c70fdbf7`（2026-12-22）  
> 上一基线：`v1.0.1` / `e617eb1f2ee65ff8618144a599df6b006106b8a0`  
> 发布范围：仅本机 Stable，未部署生产环境  
> 关联记录：[`archive/report/2026-12-22/statement_images_review.md`](../archive/report/2026-12-22/statement_images_review.md) · [`archive/ToDoList/2026-12-22/statement_images_plan.md`](../archive/ToDoList/2026-12-22/statement_images_plan.md) · [`docs/runbooks/local-environments.md`](./runbooks/local-environments.md#题面图片)

> [!NOTE]
> 本文档于 2026-12-24 根据 `v1.0.2` Git 提交、代码与归档验证记录补录；原发布时未单独留存 `v1_0_2_stable_verification.md`，以下未记录的历史指标不作补造。

## 1. 本版交付

- **私有题面图片上传（`POST /api/v1/admin/statement-images`）**：限 `problem_setter` 与 `admin` 角色调用；仅接收 PNG / JPEG，原文件与重编码后体积均不超过 `5 MiB`，单边不超过 `8192` 像素、总像素不超过 `800 万`。服务端重新编码（PNG / JPEG Quality 92）以移除元数据，按内容 SHA-256 命名写入私有对象存储 `statement-images/` 前缀，并记录 `statement_image.uploaded` 审计日志。
- **上传限流与网关防护**：按用户执行 Redis 限流（`oj:rl:statement-image`，每分钟 20 次），限制并发解码槽位为 `2`，并在 Nginx `location = /api/v1/admin/statement-images` 配置 `client_max_body_size 5m`。
- **私有图片读取与鉴权（`GET /api/v1/statement-images/{name}`）**：响应头设置 `Cache-Control: private, no-store` 与 `Cross-Origin-Resource-Policy: same-origin`；管理员与出题人可直接预览，普通用户必须携带 `problem` slug 参数，服务端校验当前已发布公开题面确实包含该图片路径后才返回，否则返回 `404`。
- **出题工作台与题面渲染**：Markdown 编辑器新增「插入图片」、剪贴板粘贴截图与预览能力；新建/编辑题目页与公开题面组件同步适配私有图片路径（对应 `db/queries/problems.sql` 与 sqlc 查询更新）。
- **联合备份与摘要校验**：`apps/api/cmd/backup-tool` 扫描题目当前题面及历史版本引用的 `statement-images/` 图片对象并纳入跨介质摘要校验。
- **Dev 验收配额豁免机制**：`scripts/local_env.py` 支持仅在 Dev 验收时通过 `OJ_DEV_VERIFY_TEMP_QUOTA=1` 临时设置 `SUBMIT_DAILY_QUOTA=0`（保留频率与并发限制），退出验收后恢复原配置并确认 API 就绪；`verify-judge.py` 与 `verify-concurrency.py` 补充短时限流等待与 120s 超时退出。
- **契约与版本对齐**：同步更新 `contracts/openapi.yaml`、`apps/web/src/lib/api-contract.gen.ts`、Go / Web / API 与 Worker Dockerfile 版本至 `1.0.2`，并补充 `statement_images_test.go`、`statement-editor.test.tsx`、`reconcile_test.go`、`test_local_env.py` 与 G4 Playwright 用例覆盖。相对 `v1.0.1` **没有新增数据库 migration，也没有 `services/judge-worker` 判题或沙箱逻辑变更**。

## 2. 开发验证记录（据归档报告）

- Web lint、格式检查、类型检查、79 项单测、构建与包体积门禁通过，最重常规页 `157.7 KiB gzip`（预算 `250 KiB`）。
- Go vet 与构建通过；图片接口、存储与备份工具包单测通过（临时文件目录验证真实读写、格式与大小限制、内容去重与权限）。
- 本机终端已通过 Dev 数据库集成测试与联合备份集成测试。
- `tests/test_local_env.py` 17 项测试通过（含临时配额中断与异常恢复用例）。
- 归档报告记录 `v1.0.2` 合入前因 Dev 配额触发中断，完整实判、三浏览器 E2E 与 Stable 逐项人工验收输出未单独归档。

## 3. Stable 部署与后续基线证据

- 本机 Stable 后续在 [`RELEASE_V1_0_3.md`](./RELEASE_V1_0_3.md) 的发布记录中确认：`v1.0.3` 发布前 Stable 位于干净的 `v1.0.2`（`97c6f4613e03fb38d8378c7360843eb0c70fdbf7`），发布前快照 `../myoj-runtime/stable/backups/1797907167178223274` 校验通过且 `revision` 为 `97c6f4613e03fb38d8378c7360843eb0c70fdbf7`。
- `v1.0.1..v1.0.2` 无 `db/migrations` 与 `services/judge-worker` 差异；确需回退至 `v1.0.1` 时，需先人工确认已发布题面中的图片引用兼容性。

## 4. 已知边界

- 仅支持 PNG 与 JPEG；服务端重编码会移除元数据，依赖 EXIF 方向的 JPEG 上传前需先转正。
- 删除 Markdown 引用或未保存的上传不会自动清理 `statement-images/` 中已有文件。
- S3 联合备份仅保证覆盖已存入题面或历史版本的图片；归档报告中尚未记录真实 S3 对象存储联调。
- 本机双环境共享 OS 账号，仅限回环受控使用，不等同生产隔离；生产发布仍需单独授权与验收。
