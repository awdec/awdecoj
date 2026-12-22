# V1.0.3 本机 Stable 发布执行记录

- 发布标签：`v1.0.3`
- 发布提交：`75bb54f827c1c5896d2dcabf2bca8438aedc4ddd`
- 上一基线：`v1.0.2` / `97c6f4613e03fb38d8378c7360843eb0c70fdbf7`
- 目标：本机 Stable `http://127.0.0.1:3000`；未操作生产环境。
- 执行时间：2026-12-22 10:41 CST（2026-12-22T02:41:29Z）。

## 发布前

- Dev 与 Stable 工作区均干净；`v1.0.3` 指向 `75bb54f`，Stable 从干净的 `v1.0.2` 分离检出向前发布。
- `make env-doctor` 的目录权限、Git 元数据、go-judge、Go、pnpm、Node、g++、Nginx、Docker、Compose 和用户 systemd 检查全部 OK。
- `make dev-check` 退出 0：17 项 Python 测试、23 个 Web 测试文件共 79 项、Go vet/test、契约/格式检查和全部构建通过；最重常规页 `157.8 KiB gzip`，`BUNDLE_BUDGET_OK`。
- 完整 `make dev-verify` 退出 0：`ALL_VERDICTS_PASS`、`CONCURRENCY_PASS`（10/10 AC）、`REJUDGE_PRIORITY_PASS`（386/386，549.5s；59 条实时全部 AC，最大延迟 7.70s，预算 9.27s）、三浏览器 `57 passed (3.8m)`。
- 首次完整 E2E 的提交用例因 Dev Admin 每日配额耗尽返回 HTTP 429。经用户单独授权，仅临时解除本轮 Dev 每日配额，保留速率和并发限制；结束日志明确确认「Dev API 已按原配置恢复并就绪」。未修改 Stable 配额。
- 相对 `v1.0.2`，候选没有 `db/migrations` 或 `services/judge-worker` 差异。

## 发布

执行：

```bash
make stable-deploy VERSION=v1.0.3
```

结果：退出 0。Web 构建与 `BUNDLE_BUDGET_OK` 通过，goose 保持版本 13，测试集归档及 admin bootstrap 幂等完成，Stable 四个服务启动并通过 HTTP 就绪检查。

发布前快照位于仓库外的 `../myoj-runtime/stable/backups/1797907167178223274`。进入该目录执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部成功；快照 revision 为 `97c6f4613e03fb38d8378c7360843eb0c70fdbf7`（`v1.0.2`）。

## Stable 验收

| 检查 | 结果 |
|---|---|
| `make env-status` | Stable 记录 `v1.0.3`；judge/worker/api/web 均 running，PostgreSQL/Redis healthy；Dev 仍独立运行 |
| `/api/v1/healthz` | `status=ok`，`service=modern-oj-api`，`version=1.0.3` |
| Nginx 入口登录 | admin 登录 HTTP 200；未记录或输出口令、Cookie |
| 题库 | 总计 59 题；按接口允许的 `pageSize=50` 读取成功 |
| 提交历史 | 发布验收前共 1 条，读取正常 |
| 真实提交 | `bee15374-2f90-4a2d-a55f-89b8c8225ddb` 为 C++20 公开 AC 夹具，最终 `FINISHED / AC`，6/6 测试点通过，3ms、584KiB |
| 提交后历史 | 历史总数变为 2，新提交 ID 已出现在 `a-plus-b` 历史记录中 |
| 桌面吸附行为 | `array-sum` 页编辑器列 `sticky`、题面列 `static`；scrollY=175/355 时编辑器均在 y=80，题面 y=40 → -140 |
| 矮视口按钮可见性 | 1280×600 视口下「提交代码」底边 570.5px，完整可见 |
| 备份校验 | 发布前快照 `SHA256SUMS` 全部通过 |

验收结论：`STABLE_ACCEPTANCE_PASS`。临时验收脚本已删除，未提交仓库。

## 边界与回退

- `v1.0.2..v1.0.3` 没有 `db/migrations` 或 `services/judge-worker` 差异。回退前仍需人工确认业务数据兼容性，按 `docs/runbooks/local-environments.md` 执行；本次未回退。
- 极矮视口（约低于 590px 高）下卡片可能轻微超出视口，已记录为已知边界。
- 未把 Dev 自动化测试套件或开发凭据指向 Stable；上述仅执行 runbook 要求的少量登录、读取、一条真实提交流程和页面滚动检查。
- 未推送远程，未部署生产环境，V1.1 保持暂停。
