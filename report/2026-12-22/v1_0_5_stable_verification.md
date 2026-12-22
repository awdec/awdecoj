# V1.0.5 本机 Stable 发布执行记录

- 发布标签：`v1.0.5`
- 发布提交：`16bcc2771ace9bf50da24797f33b722fc2361531`（功能提交：`09440ef`、`799dd80`；版本对齐：`16bcc27`）
- 上一基线：`v1.0.4` / `ffdec55cee97a55ccf352b914f9b3b17937d01fa`
- 目标：本机 Stable `http://127.0.0.1:3000`；未操作生产环境。
- 执行时间：2026-12-22 13:13–13:50 CST（2026-12-22T05:13–05:50Z）。

## 发布前

- Dev 与 Stable 工作区均干净；本地带注释标签 `v1.0.5` 指向 `16bcc27`，Stable 从干净的 `v1.0.4` 分离检出向前发布。
- `make env-doctor` 的目录权限、Git 元数据、go-judge、Go、pnpm、Node、g++、Nginx、Docker、Compose 和用户 systemd 检查全部 OK。
- 精确候选 `16bcc27` 的 `make dev-check` 退出 0：17 项 Python 测试、23 个 Web 测试文件共 81 项、Go vet/test、契约/格式检查和全部 6 个 Go 二进制构建通过；最重常规页 `157.8 KiB gzip`，`BUNDLE_BUDGET_OK`。
- `make dev-restart` 更新 Dev 至 `16bcc27` 后，执行 `OJ_DEV_VERIFY_TEMP_QUOTA=1 make dev-verify`（总耗时 31m4s），全部通过并确认「Dev API 已按原配置恢复并就绪」：
  - PostgreSQL 集成测试：`apps/api/internal/store`（9.794s）、`apps/api/cmd/backup-tool`（2.868s）通过。
  - `verify-judge`：`ALL_VERDICTS_PASS`。
  - `verify-concurrency`：10/10 并发 AC，`CONCURRENCY_PASS`。
  - `verify-rejudge`：批次 `fc8f9ac4`，`613/613` 在 `1356.5s` 完成，实时延迟均在 `16.11s` 预算内，`REJUDGE_PRIORITY_PASS`。
  - Playwright 三浏览器全量回归：`63 passed (3.9m)`；三浏览器最大 LCP `1254ms`、INP `80ms`、CLS `0.0037`。
- 相对 `v1.0.4`，候选没有 `db/migrations` 或 `services/judge-worker` 差异。

## 发布

执行：

```bash
make stable-deploy VERSION=v1.0.5
```

结果：退出 0（18s）。Web 构建与 `BUNDLE_BUDGET_OK` 通过，goose 保持版本 13，测试集归档及 admin bootstrap 幂等完成，Stable 四个服务启动并通过 HTTP 就绪检查。

发布前快照位于仓库外的 `../myoj-runtime/stable/backups/1797918507887082720`。进入该目录独立执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部成功；快照 revision 为 `ffdec55cee97a55ccf352b914f9b3b17937d01fa`（`v1.0.4`）。

## Stable 验收

| 检查 | 结果 |
|---|---|
| `make env-status` | Stable 记录 `v1.0.5`；judge/worker/api/web 均 running，PostgreSQL/Redis healthy；Dev 仍独立运行 |
| Git 与健康检查 | Stable HEAD 为 `16bcc2771ace9bf50da24797f33b722fc2361531`，且工作区干净；`/api/v1/healthz` 返回 `status=ok`、`version=1.0.5` |
| 数据库迁移 | goose 保持版本 `13`，无新增迁移 |
| Nginx 入口登录 | admin 登录 HTTP 200；未记录或输出口令、Cookie |
| 题库 | 总计 59 题；按接口允许的 `pageSize=50` 读取成功 |
| 提交历史 | 发布验收前共 3 条，读取正常 |
| 真实提交 | `adb7b1c9-5d07-44a6-8428-e464fabdddfb` 为 C++20 公开 AC 夹具，最终 `FINISHED / AC`，`6/6` 测试点通过，`2ms`、`788KiB` |
| 提交后历史 | 历史总数变为 4，新提交 ID 已出现在提交历史中 |
| 前端产物核对 | 做题页已去除分栏提示小字，题库页包含新版三态圆圈图标与内联题号胶囊 |
| 备份校验 | 发布前快照 `SHA256SUMS` 全部通过，revision 确为 `v1.0.4` |

验收结论：`STABLE_ACCEPTANCE_PASS`。

## 边界与回退

- `v1.0.4..v1.0.5` 没有 `db/migrations` 或 `services/judge-worker` 差异。回退前仍需人工确认业务数据兼容性，按 `docs/runbooks/local-environments.md` 执行；本次未回退。
- 未把 Dev 自动化测试套件或开发凭据指向 Stable；本次仅执行 runbook 要求的登录、读取、一条真实提交流程与构建产物核对。
- 未推送远程，未改写历史，未部署生产环境，V1.1 保持暂停。
