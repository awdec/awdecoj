# V1.0.1 本机 Stable 发布执行记录

- 发布标签：`v1.0.1`
- 发布提交：`e617eb1f2ee65ff8618144a599df6b006106b8a0`
- 目标：本机 Stable `http://127.0.0.1:3000`；未操作生产环境。
- 执行时间：2026-12-21 UTC（本机 2026-12-22）。

## 发布前

- Dev 与 Stable 工作区均干净；Dev HEAD 与即将创建的标签一致，Stable 为干净的 `v1.0.0` 分离检出。
- `make env-doctor` 的目录权限、Git 元数据、go-judge、Go、pnpm、Node、g++、Nginx、Docker、Compose 和用户 systemd 检查全部 OK。
- 干净提交上再次执行 `make dev-check` 退出 0，`sqlc generate` 与 OpenAPI 检查无漂移，Dev `/api/v1/healthz` 返回 `1.0.1`。
- 完整 Dev 验证见 [`p0_workspace_review.md`](./p0_workspace_review.md)：真实判题、10 路并发、214/214 重判及三浏览器 51 项均通过。临时 Dev 配额豁免已在验证后恢复，原配置与备份逐字一致，API `readyz` 通过。

## 发布

执行：

```bash
make stable-deploy VERSION=v1.0.1
```

结果：退出 0。构建与 `BUNDLE_BUDGET_OK` 通过，goose 保持版本 13，测试集归档及 admin bootstrap 幂等完成，Stable 四个服务启动并通过 HTTP 就绪检查。

发布前快照位于仓库外的 `../myoj-runtime/stable/backups/1797883527012130228`。进入该目录执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部成功；快照 revision 为 `ed8c3f1c87a955bf17b07d77dfb1f94675f20ec2`。

## Stable 验收

| 检查 | 结果 |
|---|---|
| `make env-status` | Stable 记录 `v1.0.1`；judge/worker/api/web 均 running，PostgreSQL/Redis healthy |
| `/api/v1/healthz` | `status=ok`，`version=1.0.1` |
| Nginx 入口登录 | admin 登录成功；未记录或输出口令、Cookie |
| 题库 | 8 题；`appliedTags=[]`，存在 `tagCounts` |
| 多标签交集 | `入门 + 数学` 返回 1 题，与完整候选集独立计算一致 |
| 提交历史 | 发布前可读，当时共 0 条 |
| 真实提交 | `445c88ac-b1bc-47a8-8026-0788ebc28030` 为 C++20 公开 AC 夹具，最终 `FINISHED / AC`，6/6 测试点通过 |
| 提交后历史 | 新提交 ID 已出现在 `a-plus-b` 历史记录中 |
| 备份校验 | `SHA256SUMS` 全部通过 |
| 版本历史 | 同时保留 `ed8c3f1`（v1.0.0）与 `e617eb1`（v1.0.1） |

## 边界与回退

- `v1.0.0..v1.0.1` 没有 `db/migrations` 或 `services/judge-worker` 差异。
- 回退前仍需人工确认业务数据兼容性，按 `docs/runbooks/local-environments.md` 执行；本次未回退。
- 未把 Dev 自动化测试套件或开发凭据指向 Stable；上述仅执行 runbook 要求的少量登录、读取和一条真实提交流程。
- 未推送远程，未部署生产环境，V1.1 保持暂停。
