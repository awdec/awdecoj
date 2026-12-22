# Ubuntu 本机 Stable 与 Dev

本方案面向单机、受控的本地体验。两个环境共享宿主机、Git 对象库、编译工具及操作系统账号，各自使用独立工作目录、进程、数据库、Redis、Cookie 名称及文件存储。它们没有虚拟机级别的安全边界。只使用回环地址，勿向局域网或公网开放。生产节点继续使用原有生产编排。

## 1. 首次准备

在原生 Ubuntu 普通用户终端中运行。需要 Git、Python 3.10+、Go 1.27+、Node 24+、pnpm 12、g++、Nginx、用户级 systemd、Docker Engine 和支持 `up --wait` 的 Compose v2。按 [判题环境说明](../../infra/judge/README.md) 安装 go-judge 到 `~/.local/opt/go-judge/go-judge`。不要用 sudo 运行整套命令。

旧版服务如占用端口，先在原终端按 Ctrl+C，再用 `make legacy-down` 关闭旧版依赖。先核对旧数据，勿删除旧卷或 `.data`。双环境从新的种子数据开始，暂不自动导入旧账号、提交和测试包。

```bash
cd ~/myoj
make env-doctor && make env-init && make stable-up && make dev && make env-status
```

`env-doctor` 检查基本工具及访问权限，不能代替实际启动。初始化需要本地 `v1.0.0` 标签。首次从 main 创建 develop 并保留工作区未提交的改动，不自动提交、合并或推送。如果已有 develop 且当前在 main，先核对本地改动再切换。重复初始化不会覆盖已有分离工作区。所有后续命令均从原开发目录运行。

| 相对开发目录的位置 | 用途 |
|---|---|
| `.` | Dev 代码，默认 develop，可继续开功能分支 |
| `../myoj-stable/` | 从 v1.0.0 分离检出的 Git Worktree，默认部署本地发布标签；同版本修复另记录实际提交 |
| `../myoj-runtime/{stable,dev}/config/` | 独立随机密钥、本地服务环境文件，禁止提交或分享 |
| `../myoj-runtime/{stable,dev}/{postgres,redis}/` | Docker 绑定挂载的独立数据目录，子目录可能归容器用户所有 |
| `../myoj-runtime/{stable,dev}/{testsets,cache}/` | 私有对象存储（含测试包和题面图片）和 Worker 缓存 |
| `../myoj-runtime/{stable,dev}/{bin,logs,tmp,backups}/` | 二进制、日志、临时目录、快照 |

## 2. 日常使用

| 服务 | Stable | Dev |
|---|---:|---:|
| Web | [3000](http://127.0.0.1:3000) | [5173](http://127.0.0.1:5173) |
| API | 8081 | 8080 |
| PostgreSQL | 5433 | 15432 |
| Redis | 6380 | 6379 |
| go-judge | 5051 | 5050 |
| 判题 cgroup 前缀 | myoj-stable-judge | myoj-dev-judge |
| API / Worker 监控 | 9190 / 9191 | 9090 / 9091 |
| Compose 项目 | myoj-stable | myoj-dev |
| 登录 Cookie | modern_oj_session | modern_oj_dev_session |

两个账号的用户名都是 admin。Stable 初始口令仅在本地查看 `../myoj-runtime/stable/config/admin.password`，登录后自行修改，文件只保存初始值。Dev 使用 `admin_dev_password`。在邀请码页面创建邀请。两个环境不要共用真实口令。

| 操作 | 命令 |
|---|---|
| 查看环境 | `make env-status`、`make dev-status`、`make stable-status` |
| 启动 | `make dev` 或 `make stable-up` |
| 停止并保留数据 | `make dev-down` 或 `make stable-down` |
| 重建并重启 | `make dev-restart` 或 `make stable-restart` |
| 最近日志 | `make dev-logs` 或 `make stable-logs` |
| 检查代码 | `make dev-check` |
| Dev 可见性并发、实判、提交并发、重判和浏览器验收 | `make dev-verify`，先启动 Dev 并安装 Playwright 浏览器 |
| 清理 Dev 冗余测试数据 | `make dev-prune`（仅 Dev，保留种子题、`VF001`、手工数据及 `P1001` 最近 99 条已完成提交） |
| 归档并重置 Dev | `make dev-reset CONFIRM=dev` 后运行 `make dev` |
| 停写并备份 Stable | `make stable-backup`，原先完整运行时会重新拉起服务 |

Web、API、Worker 和沙箱通过用户级 systemd 临时单元运行。关闭当前终端后可继续使用，完整注销或重启后需重新启动。数据库与 Redis 由 Compose 管理。Vite 可热更新，改 Go 代码或迁移后执行 `make dev-restart`。命令不读取根目录旧 `.env`，原有 `make migrate`、`dev-api`、`dev-db` 等单进程命令仍使用旧配置，不用于双环境。

启动时仅角色初始化使用引导账号；随后迁移与测试集归档使用 `oj_migrator`，admin 引导使用 `oj_app`，API 与 Worker 分别使用 `oj_app` / `oj_worker`。Stable 检出中存在 `infra/compose.local.yaml` 或 `infra/nginx/local.conf` 时读取目标版本配置；仅在 `v1.0.0` 引导等旧检出缺少这些文件时回退读取 Dev 配置。

Dev 重置会先停止服务、关闭容器，再将整个 Dev 数据目录改名为同级 `dev-before-reset-时间戳`。没有 Stable 重置命令。磁盘占用需自行定期核对，尤其是备份、日志与归档。

根据项目测试约定，需要真实提交的 Dev 自动化测试不受每日提交配额限制，可执行 `OJ_DEV_VERIFY_TEMP_QUOTA=1 make dev-verify`。仅本轮 Dev API 临时关闭每日提交配额，仍执行并发和频率限制。退出验收时自动恢复原配置、重新启动 API 并检查就绪状态。强制终止或掉电后请执行 `make dev-restart`，临时进程最长运行一小时。Stable 不接受此开关，也不得将豁免写入产品默认配置。

### 题目页编辑器增强

- C++20 与 Python 3 编辑器提供竞赛常用**前缀补全**：例如输入 `push` 可选择 `push_back`，输入 `ios::` 可选择 `ios::sync_with_stdio(false);`。普通补全插入标识符或单行语句，不直接展开大段算法模板；输入时自动联想，也可按 `Ctrl+Space` 主动唤起，未使用补全时保留原有缩进快捷键。
- 点击工具栏格式化按钮，或按 `Ctrl/⌘+S`，会格式化当前语言代码并立即保存当前题目的本机草稿，不会触发提交或样例运行。格式化期间提交、样例运行、模板入口及 `Ctrl/⌘+Enter` 暂时禁用，结束后恢复，避免旧源码先提交。格式化失败会保留并保存原文草稿及显示错误；关闭「保存草稿」的公用设备模式下只格式化，不写入草稿。
- 重复按 `Ctrl/⌘+S` 会先立即保存最新文本，再串行格式化最新内容，不会吞掉保存请求；若在排队后切换语言，旧语言的队列会取消，不会格式化或改写新语言草稿。WASM 下载或初始化失败会明确提示网络错误并可重试，只有解析失败才提示检查代码语法。
- 点击「代码模板」可新增、编辑、删除模板。创建时填写**名称、提示词、语言和代码**；保存后在编辑器输入提示词，补全菜单显示模板**名称**，选择后替换已输入的提示词并插入完整代码。模板按账号隔离、按语言匹配，不会出现在另一种语言的补全中；名称和提示词最长均为 40 字符，提示词不可为空或在同语言重复，单个代码最长 64 KiB、每账号最多 50 个。读取失败或整份数据损坏时会拒绝写回，避免覆盖已有模板。旧版本没有提示词的模板会保留，需编辑补充提示词后才会出现在补全菜单。
- 模板也只保存在当前浏览器 localStorage，不会上传服务器，也不会跨浏览器或设备同步；清除浏览器数据会一并清除。
- C++ 使用 clang-format、Python 使用 Ruff 的浏览器 WASM 版本。格式化器及约 2.7 / 2.6 MiB WASM 仅在首次主动格式化时加载，源码始终在本机处理，题库首屏不加载这些资源。

## 题面图片

管理员或出题人进入出题后台，在新建或编辑题面的 Markdown 输入框定位光标，点击「插入图片」或直接粘贴截图。上传成功会插入 Markdown 图片并显示预览。方括号中的默认描述来自文件名，发布前请改成有意义的图示说明。保存草稿或版本后，按原流程发布。替换图片时重新上传并删除旧链接。

- 仅接受 PNG 和 JPEG。原文件和重编码后各不超过 5 MiB，单边最多 8192 像素，总像素最多 800 万。服务端重新编码并移除元数据，依赖 EXIF 方向的照片请先转正。每用户每分钟最多上传 20 次。
- 本机 Dev 首次成功写入时自动创建 `../myoj-runtime/dev/testsets/statement-images/`。本地文件驱动使用 `OBJSTORE_FILE_ROOT` 下的 `statement-images/`，S3 使用同名键前缀。文件以重编码结果的 SHA-256 和扩展名命名。无需建表或手工复制图片。
- 保持对象存储私有，不将整个目录映射到静态站点。出题人和管理员登录后可预览。普通用户由题目页附带题目 slug，API 检查当前公开题面是否包含图片路径。归档后不能再通过该题访问。
- 本机快照的 `testsets.tar` 包含图片目录。联合备份工具扫描题目和历史版本的图片路径并校验摘要。不要手改摘要路径，缺失对象会使备份校验失败。删除 Markdown 引用不会删除文件，未保存的上传也不自动清理。S3 联合备份只保证包含已存入题面或历史版本的图片。

## 3. 发布和回退

1. 在 Dev 执行检查和真实测试，负责人对照两套网页验收。确认目标提交已打本地版本标签、Dev 工作区干净且仓库可信。
2. 获得发布授权后运行 `make stable-deploy VERSION=v1.0.1`。仅允许沿当前版本历史向前发布。命令会短暂停服，备份、切换分离工作区、构建、迁移、启动并检查 HTTP 就绪状态。
3. 执行 `make env-status`，验证 Stable 登录、题库、历史记录和一次真实提交。HTTP 就绪不代表判题通过。
4. 回退示例为 `make stable-rollback VERSION=v1.0.0`。仅接受本机成功启动过的祖先版本，且 `db/migrations` 目录完全一致。回退保留当前数据，仍需人工确认业务数据兼容性。
5. 备份或构建失败会尝试恢复原工作区和原运行状态。迁移开始后如失败，保持现场，检查日志和已应用的迁移；只在确认能继续向前迁移时重试 `make stable-restart`。禁止自动降级或把旧数据库直接覆盖到新库。`release` 记录只标识目标版本，不代表服务已就绪；启动失败必须按日志人工确认恢复结果。

明确要求同版本代码修复、不升版本时，可以保留现有标签不动，并用完整提交哈希部署当前 Dev HEAD：

```bash
make stable-deploy VERSION=v1.0.6 REVISION="$(git rev-parse HEAD)"
```

`VERSION` 必须与当前部署版本一致，`REVISION` 必须是包含对应标签的后代提交；命令不会移动标签或改变健康检查版本。`release` 继续记录版本标签，实际提交另存于仓库外的 `../myoj-runtime/stable/release-revision`。同版本提交部署不得变更 `db/migrations` 或版本元数据，否则应按正常流程发布新版本。同版本回退也可通过 `REVISION` 指定本机已成功启动过的提交；普通升版和回退不设置 `REVISION`。

本机快照保存在 `../myoj-runtime/stable/backups/<时间戳>/`，包含 `db.dump`、`testsets.tar`、`revision` 和 `SHA256SUMS`。进入快照目录执行 `sha256sum -c SHA256SUMS`。恢复时在独立的空 PostgreSQL 18 实例初始化角色，使用 `pg_restore --no-owner` 导入，解包测试集到空目录并核对版本、测试包与提交记录。重新生成权限和缓存，验证后再决定切换。此快照不含 Redis、缓存或密钥，与生产联合备份格式不同，不要直接传给生产恢复脚本。

## 4. 双环境验收

- 用同一浏览器同时登录两个地址，刷新后分别检查登录状态，在 Dev 退出不应影响 Stable。
- 在 Dev 创建仅用于测试的题目，确认 Stable 搜索不到。分别提交已知正确程序，核对真实 verdict、提交归属及队列。
- 在 Dev 修改前端并重启后端，保持 Stable 页面可用。检查各自日志和独立监控端口。
- 经确认重置 Dev 后，检查 Stable 的题目、提交和登录状态，再启动 Dev 验证全新数据。
- 如果用户级 systemd 或 Docker 无权限，先检查 `make env-doctor`。端口冲突时关闭对应旧服务，勿复用其他环境的进程。查看 `../myoj-runtime/<环境>/logs/` 和 `journalctl --user -u myoj-dev-worker.service` 定位失败。

### PostgreSQL 启动异常

Dev 使用宿主机 15432 端口，容器内部仍为 5432。已有程序占用宿主机 5432 时无需停止它。PostgreSQL 18 的数据位于挂载根下的 `18/docker`。启动时控制器只调整当前用户拥有的挂载根为 0711，允许容器内数据库用户穿过该目录，外层私有目录仍为 0700。不要递归修改数据库目录权限。修复后直接重试 `make stable-up` 和 `make dev`，无需重新初始化或重置数据。


### 提交可见性回归

`make dev-verify` 先在 Dev 数据库的临时 schema 中运行真实 PostgreSQL 并发测试，再执行真实判题和浏览器验收。测试覆盖提交和样例运行与题目归档、转为比赛专用同时发生的情况。若可见性更新先取得行锁并提交，等待中的写入应返回未找到，且不产生任务和 Outbox 事件。数据库不可用时验收失败。修改 Go 或 SQL 后先重建 Dev 服务，确保测试的是最新二进制。

### 重判批次准备

`make dev-verify` 在整题重判前按页统计 Dev 的 P1001 已完成提交。若不足 99 条，脚本通过普通提交接口逐条补足，使用已有 C++20 夹具并等待真实 AC。随后再测 1 条基线，保证目标批次至少 100 条。新增提交会保留在 Dev 并消耗正常配额。首次运行可能需要十几分钟，期间会打印进度，重试会复用已经完成的提交。若达到当日配额，待配额恢复后再运行。单独执行 `make verify-rejudge` 默认不自动补数据。验收仍要求批次完整完成、实时样本至少 3 条、均为 AC 且最大延迟在预算内。

多轮验收后，`P1001` 提交与 E2E 临时题目/账号/对象存储会逐步累积并显著拖慢后续 `verify-rejudge` 耗时。建议在一轮或多轮完整验收结束后运行 `make dev-prune`，将 Dev 裁剪回精简开发态（保留种子题、`VF001`、手工创建的数据以及 `P1001` 最近 99 条已完成提交，既保持下次重判无需重补数据，又避免批次无限膨胀）。`dev-prune` 严禁用于 Stable。
