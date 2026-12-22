# V1.0.4 本机 Stable 发布执行记录

- 发布标签：`v1.0.4`
- 发布提交：`ffdec55cee97a55ccf352b914f9b3b17937d01fa`
- 上一基线：`v1.0.3` / `75bb54f827c1c5896d2dcabf2bca8438aedc4ddd`
- 目标：本机 Stable `http://127.0.0.1:3000`；未操作生产环境。
- 执行时间：2026-12-22 11:29–11:34 CST（2026-12-22T03:29–03:34Z）。

## 发布前

- Dev 与 Stable 工作区均干净；本地带注释标签 `v1.0.4` 指向 `ffdec55`，Stable 从干净的 `v1.0.3` 分离检出向前发布，`merge-base` 检查确认方向正确。
- `make env-doctor` 的目录权限、Git 元数据、go-judge、Go、pnpm、Node、g++、Nginx、Docker、Compose 和用户 systemd 检查全部 OK。
- 精确候选 `ffdec55` 的 `make dev-check` 退出 0：17 项 Python 测试、23 个 Web 测试文件共 79 项、Go vet/test、契约/格式检查和全部构建通过；最重常规页 `157.8 KiB gzip`，`BUNDLE_BUDGET_OK`。
- 精确候选的布局专项 E2E 在 Chromium/Firefox/WebKit 共 `12 passed (29.2s)`。
- 功能提交 `875ec7c` 已完成完整三浏览器回归 `63/63 (4.1m)`，最大 LCP `1290ms`、INP `88ms`、CLS `0.0037`；后端回归通过 `ALL_VERDICTS_PASS`、10/10 并发 AC、`490/490` 重判（687.5s，73 条实时全 AC，最大 `7.70s`，预算 `9.87s`）。`ffdec55` 相对 `875ec7c` 仅有版本元数据对齐，并已重跑精确候选检查。
- 相对 `v1.0.3`，候选没有 `db/migrations` 或 `services/judge-worker` 差异。

## 发布

执行：

```bash
make stable-deploy VERSION=v1.0.4
```

结果：退出 0。Web 构建与 `BUNDLE_BUDGET_OK` 通过，goose 保持版本 13，测试集归档及 admin bootstrap 幂等完成，Stable 四个服务启动并通过 HTTP 就绪检查。

发布前快照位于仓库外的 `../myoj-runtime/stable/backups/1797910283849854464`。进入该目录独立执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部成功；快照 revision 为 `75bb54f827c1c5896d2dcabf2bca8438aedc4ddd`（`v1.0.3`）。

## Stable 验收

| 检查 | 结果 |
|---|---|
| `make env-status` / `make stable-status` | Stable 记录 `v1.0.4`；judge/worker/api/web 均 running，PostgreSQL/Redis healthy；Dev 仍独立运行 |
| Git 与健康检查 | Stable HEAD 为 `ffdec55cee97a55ccf352b914f9b3b17937d01fa`，且工作区干净；`/api/v1/healthz` 返回 `status=ok`、`version=1.0.4` |
| 数据库迁移 | 独立查询 `goose_db_version` 为 `13`，与发布输出一致 |
| Nginx 入口登录 | admin 登录 HTTP 200；未记录或输出口令、Cookie |
| 题库 | 总计 59 题；按接口允许的 `pageSize=50` 读取成功 |
| 提交历史 | 发布验收前共 2 条，读取正常 |
| 真实提交 | `a6eda277-3a46-4a6e-a4cc-ad32ccd79cba` 为 C++20 公开 AC 夹具，最终 `FINISHED / AC`，6/6 测试点通过，3ms、604KiB |
| 提交后历史 | 历史总数变为 3，新提交 ID 已出现在 `a-plus-b` 历史记录中 |
| 备份校验 | 发布前快照 `SHA256SUMS` 全部通过，revision 确为 `v1.0.3` |

### 布局验收

使用独立的临时 Playwright 脚本，仅访问 Stable 登录、题目页和布局，不运行 Dev 自动化测试套件，不修改 Stable 配额。每个浏览器的桌面、极矮视口和移动端场景均使用独立页面，并等待字体加载后测量。

| 浏览器 | 1280×600 整页滚动范围 | 左栏独立滚动范围 | 1280×420 编辑器滚动范围 | 提交按钮底边 | 结果 |
|---|---:|---:|---:|---:|---|
| Chromium | 0 | 471px | 90px | 387.5px | 通过 |
| Firefox | 0 | 474px | 90px | 387.5px | 通过 |
| WebKit | 0 | 471px | 90px | 387.5px | 通过 |

- 三浏览器下 limits 与 divider 同顶（约 `y=81px`），editor 与 divider 同底（约 `585px`）；左栏滚动 120px 和 360px 时，limits/divider/editor 的坐标均在 ±2px 内不变，`window.scrollY` 保持 0。
- 分栏键盘调整使编辑器宽度变化，但垂直坐标和高度不变。
- 420px 视口仅 editor 内部滚动，limits 坐标不变，提交按钮完整可见；390×844 移动端 Tab 与 `static` 普通文档流正常。
- 首版临时脚本复用同一页面连续切换视口，出现约 4px 的测量漂移；改为与专项 E2E 一致的独立页面并等待字体后，上述三浏览器全部通过，未因此修改产品代码。
- 临时脚本已删除，Dev 与 Stable 工作区均无遗留文件。

验收结论：`STABLE_ACCEPTANCE_PASS`。

## 边界与回退

- `v1.0.3..v1.0.4` 没有 `db/migrations` 或 `services/judge-worker` 差异。回退前仍需人工确认业务数据兼容性，按 `docs/runbooks/local-environments.md` 执行；本次未回退。
- 未把 Dev 自动化测试套件或开发凭据指向 Stable；上述仅执行 runbook 要求的少量登录、读取、一条真实提交流程和独立页面滚动检查。
- 未推送远程，未改写历史，未部署生产环境，V1.1 保持暂停。
