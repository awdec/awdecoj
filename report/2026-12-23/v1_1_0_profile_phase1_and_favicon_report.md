# V1.1.0 个人主页第一期（方案 A）与 MYOJ-FAVICON-0644 实施报告

2026-12-23 · 环境：仅 Dev 与隔离临时验证容器（Stable 未修改、未重启、未部署） · 方案来源：[个人主页优化候选方案](../../ToDoList/2026-12-23/v1_1_profile_frontend_proposals.md)（用户已选定方案 A）

## 1. 本轮范围与边界

- 完成方案 A 第一期：双栏驾驶舱骨架、组件拆分到 `features/profile/`、账号设置迁移至本人专属 Dialog（多行简介 `textarea`）、热力图升级迁移、左栏基于现有 `recentSubmissions` 的可点击列表（无假模式/假用时/假分数占位）、骨架屏与 404/网络错误区分。
- 完成 `MYOJ-FAVICON-0644`：镜像构建固定 `favicon.svg` 0644、镜像内构建期自检、Python 回归单测与隔离新容器验收，验收通过后勾选待办。
- **未触碰**：数据库、Go API、判题链路、`contracts/openapi.yaml`、Stable 环境、多人比赛暂停约定；未新增任何 npm 依赖。

## 2. 代码变更清单

### 新增

- `apps/web/src/features/profile/profile-utils.ts`：百分比/语言占比、提交详情跳转权限谓词、非终态友好状态文案、日期格式化、热力图色阶与日历网格构建纯函数。
- `apps/web/src/features/profile/profile-header.tsx`：`ProfileHeader`（头像、昵称、Bio 多行折叠/展开、加入时间、本人标识与「编辑资料」按钮）与 `ProfileMetricStrip`（已解题/尝试过/总提交/通过提交）。
- `apps/web/src/features/profile/recent-submission-list.tsx`：近期提交列表（复用 `VerdictBadge`、`languageLabels`，PENDING/RUNNING 等显示中文友好状态与图标，显示测试点与程序判题耗时并注明非个人用时；近期有未结束提交时主页每 5s 轮询一次直至终态）。
- `apps/web/src/features/profile/profile-heatmap.tsx`：主色 token 色阶（替代硬编码 `emerald`）、周一为周首、月份与星期刻度、Radix Tooltip + 键盘可聚焦 `button`（替代吞掉语义的 `role="img"`）、移动端横向溢出默认定位最新周，UTC 日期键与后端默认 UTC 会话对齐，显示总提交与活跃天数。
- `apps/web/src/features/profile/language-breakdown.tsx`：语言占比进度条（含次数与百分比，`role="progressbar"`）。
- `apps/web/src/features/profile/solved-overview-card.tsx`：题库通过率与提交 AC 率进度条、未通过尝试题数提示与去题库入口。
- `apps/web/src/features/profile/account-settings-dialog.tsx`：`Dialog` + 双 `Tabs`（个人资料 / 账号安全）；简介改为多行 `<textarea>`（保留 label「个人简介」）；表单状态提升于 Tabs 外层，切 Tab 不丢草稿，关闭弹窗自动卸载重置；吊销会话按钮位于「账号安全」Tab。
- `apps/web/src/features/profile/profile-utils.test.ts` 与 `profile-components.test.tsx`：覆盖权限谓词、状态文案映射、热力图日历与窗口过滤、本人/他人按钮显隐、访客不渲染私有提交详情链接、热力图可访问性、Dialog 多行简介与跨 Tab 草稿保留。
- `tests/test_web_dockerfile.py`：验证 `Dockerfile.web` 在 COPY 之后仅对 `favicon.svg` 执行一次 `chmod 0644`、带 `stat` 构建期 `644` 断言、源 favicon 存在且非空。

### 修改与删除

- 重写 `apps/web/src/routes/users.$username.tsx`：双栏布局（`lg:grid-cols-[minmax(0,1fr)_320px]`，右侧 `lg:sticky`）、`Skeleton` 骨架屏、按 `ApiRequestError.status === 404` 区分「用户不存在」与「个人主页加载失败（带重试按钮）」，设置弹窗仅在 `isOwnProfile` 挂载（切到他人主页立即卸载）。
- `apps/web/src/lib/auth.ts`：`getUserProfile(username, signal?)` 支持 AbortSignal 取消。
- 删除已被替代且无其他引用的 `apps/web/src/features/auth/activity-heatmap.tsx` 与 `apps/web/src/features/auth/account-settings-card.tsx`。
- `infra/Dockerfile.web`：`COPY --from=build ... /usr/share/nginx/html` 后新增
  `RUN chmod 0644 /usr/share/nginx/html/favicon.svg && test "$(stat -c '%a' /usr/share/nginx/html/favicon.svg)" = "644"`（仅作用于该文件）。
- `Makefile`：`test` 目标增加 `python3 -m unittest discover -s tests -p test_web_dockerfile.py`。
- E2E 最小增量更新（`f0-auth.spec.ts` 净增 6 行、`r1-security-and-quota.spec.ts` 净增 1 行，无无关格式化改动）：进入主页点击「编辑资料」打开弹窗再填简介；`f0-auth` 在吊销会话前先切到「账号安全」Tab；`总提交` 断言加 `exact: true` 避免与侧栏小字歧义。

## 3. 权限与隐私矩阵（第一期已生效）

- 本人或管理员：近期提交显示「详情」链接（`/submissions/$id`）与「查看全部提交 →」（`/submissions`）；题目标题链接 `/problems/$slug`。
- 普通访客看他人主页：只渲染题目标题链接 `/problems/$slug`，不渲染「详情」「查看全部提交」链接，避开后端非管理员 `GetSubmissionForUser` 404 与 `scope=all` 403 限制；不显示「编辑资料」按钮与弹窗。
- 第一期未接入任何用时/模式/分数假数据；等第二期训练契约就绪后替换左栏数据源。

## 4. 验证记录

### 4.1 前端与单元测试

| 检查项 | 结果 |
|---|---|
| `pnpm --dir apps/web lint` | 通过 |
| `pnpm --dir apps/web typecheck`（`tsc --noEmit`） | 通过 |
| `pnpm --dir apps/web contract:check` | 通过（无 OpenAPI 类型漂移） |
| `pnpm --dir apps/web test`（Vitest） | **33 文件 / 154 用例全部通过**（含新增 2 个测试文件） |
| `vite build`（输出至仓库外临时目录） | 通过；`users.$username` 路由 chunk **24.85 kB / gzip 7.82 kB** |
| `bundle:budget`（对临时构建目录执行） | `BUNDLE_BUDGET_OK`，最重常规页 158.6 KiB（预算 250 KiB） |
| `python3 -m unittest ... test_web_dockerfile.py` | 3 项全部 OK |
| `python3 -m unittest ... test_local_env.py` | 23 项全部 OK（回归 Makefile `test` 目标无影响） |

### 4.2 Dev 真实 Chromium E2E（本机运行中的 Dev Web 5173 + API 8080）

命令：`E2E_BROWSERS=chromium pnpm --dir apps/web exec playwright test -g "profile"`（共 3 条 profile 相关用例，最终 **3 passed (16.4s)**）：

1. `user profile page displays stats` —— 通过（指标文案、热力图标题、打开「编辑资料」弹窗、多行简介可见、Esc 关闭）。
2. `admin creates invitation, new user registers, sees 403 on admin and updates profile` —— 通过（普通用户权限隔离、弹窗内改简介保存「个人资料已更新」、切「账号安全」Tab 吊销会话成功）。
3. `v1.0 R1: XSS payload in bio does not execute on user profile` —— 通过（弹窗提交 XSS 载荷后主页纯文本渲染，无 script/事件属性/危险 href 注入）。

### 4.3 MYOJ-FAVICON-0644 隔离容器验收

- 构建方式：因工作区无 `.dockerignore` 且含 `node_modules`，采用干净 tar 流式上下文（排除 `apps/web/node_modules`、`apps/web/dist`）执行 `docker build -f infra/Dockerfile.web -t myoj-web:dev-favicon-check`，构建日志确认第 20 步 `RUN chmod 0644 ... && test ... = "644"` 成功。
- 运行方式：临时隔离容器 `myoj-favicon-dev-verify`（标签 `myoj.env=dev-favicon-check`），仅映射回环随机端口 `127.0.0.1:32768:443`，挂载临时自签名证书到 `/etc/nginx/certs:ro`，**直接使用镜像自带的 `infra/nginx/modern-oj.conf`**，容器内**未执行任何手动 chmod**。
- 验收数据：
  - 镜像层 `stat`：`644`，大小 `273` 字节。
  - 运行中容器 `/usr/share/nginx/html/favicon.svg` 权限：`0644`（`stat -c '%a'` 输出 `644`）。
  - `GET https://127.0.0.1:32768/favicon.svg`（`curl -k`）：`HTTP_CODE=200`，`CONTENT_TYPE=image/svg+xml`，`SIZE=273`。
  - SHA-256 三方一致（HTTP 响应体 = 镜像内文件 = 仓库 `apps/web/public/favicon.svg`）：`8c5ff6a954005118de19b02e7b0aa3635686847213356dfd77fe009ea843008f`。
- 清理：临时容器已 `stop` + `rm`，临时镜像 `myoj-web:dev-favicon-check` 已 `rmi` 删除，自签名证书与抓取临时文件已清理（`myoj-favicon` 相关残留容器数为 0）。Stable 容器、网络、端口均未改动。
- 注意：线上云端已部署的临时 0644 修复在容器重建前仍依赖临时改动；需在下次获授权的正式发布时用包含本修复的新 Web 镜像部署后持久生效（本次未获发布授权，不执行部署）。

## 5. 未执行项与原因

- 完整 `make check`（含 Go vet/test/build）未整体执行：本次无 Go 代码变更；沙箱内 `systemctl --user` 无法连接 bus（Dev 服务本体在宿主侧运行正常，E2E 直接复用了运行中的 Dev）。前端 lint/typecheck/test/contract-check/build/bundle:budget 及受影响 E2E 均已单独通过。
- 全量 E2E（Firefox/WebKit 及其他业务流）未跑，仅跑了受本次 UI 改动影响的 3 条 Chromium profile 用例。
- 早期验证构建时沙箱拦截了对临时目录 `/home/awdec/myoj-web-build-check` 的批量 `rm -rf`（136 个文件超过阈值 50），该目录保留在仓库外主目录下，可由用户自行执行 `rm -rf ~/myoj-web-build-check` 删除。
- 第二期（训练记录接口与模式筛选、个人用时/「未记录」/分数/「待揭晓」展示、累计训练时长）：用户已于 2026-12-23 对四项规则选择题答复「先不处理，先优化个人主页」，规则暂缓确认（已记入 `v1_1_personal_training.md`），第二期顺延。

## 6. 视觉复查与追加打磨（2026-12-23 晚）

在运行中的 Dev 上用 Chromium 实拍亮色桌面（1440px）、设置弹窗、侧栏与移动端（390px）截图复查，发现并修复以下细节：

- 热力图月份标签：原先窗口起始端会重复出现两个「12月」，且 `col-span-3` 与星期列未固定宽度导致标签与格子列错位、右端轻微裁切。改为「仅当月 1 号所在周打标签 + 相邻标签至少隔 3 周 + 避开最右 3 列窄边」，并改用绝对定位（列步进精确 13px，星期列 `w-3` + `gap-1.5` 使左边距精确为 18px），月份标签与格子列严格对齐。
- 移动端本人徽标孤行：`本人` Badge 与昵称放进同一 `flex-nowrap` 内层分组，`@username` 独立排列，390px 下不再孤立折行。
- 移动端近期提交标题栏：标题与「查看全部提交 →」放同一行，副标题独占下一行；热力图底部说明精简为「按 UTC 日期统计」（口径说明移至 `title`）并允许 `flex-wrap`。

### 追加调整（2026-12-23 晚，按用户要求）

- 移除个人主页「近期提交」卡片：删除 `recent-submission-list.tsx`，同步移除路由中仅为该列表服务的 5s 未终态轮询与骨架占位、`profile-utils.ts` 中仅它使用的 3 个辅助函数及对应单测（首页 `/` 自带的近期提交不受影响）。现主体为左主栏热力图 + 右栏语言分布/解题概览。
- 验证：lint / format:check / typecheck / Vitest 149/149、Dev Chromium `-g "profile"` E2E 3/3 通过；实拍 1440px 亮色桌面确认版面正常、DOM 中无「近期提交」标题。
- 「解题概览」改为「各难度通过」（简单 / 中等 / 困难 已解题数）：`GetUserProfileStats` SQL 增加 `solved_easy` / `solved_medium` / `solved_hard` 条件去重计数（`LEFT JOIN problems`，纯查询无迁移），`UserProfileStats`、Go handler 与 OpenAPI `stats.solvedByDifficulty`（`easy`/`medium`/`hard`）同步补齐并重新生成 sqlc 与前端契约类型；卡片右上角显示「共通过 N 题」，三行按难度色（`success`/`warning`/`destructive`）渲染圆点、题数和相对进度条。旧 API 二进制尚未返回该字段时三行显示「—」而不伪造为 0。验证：Go `store` 与 `httpserver` 测试通过（新增 JSON 字段断言），Vitest 151/151、lint/typecheck/contract-check/包体积预算通过；因沙箱内 `systemctl --user` 不可用，另起临时 API（18080，无 Redis/relay）+ 临时 Vite（15173）验收真实 Dev 数据（admin 简单 5、中等 1、困难 0，合计 6 与 `solvedProblems` 一致）及 Chromium profile E2E 3/3 通过，验收后临时进程已停止。**常驻 8080 Dev API 仍是旧二进制，需在用户终端重启 Dev 后 5173 才会展示真实三档数字。**
- 语言分布主色层次：最高占比条用 `bg-primary`，其余用 `bg-primary/55`。
- 移动端页面级溢出 DOM 断言：`document.documentElement.scrollWidth = 390 = window.innerWidth`（零横向页面溢出）。
- 追加打磨后复跑：`format:check` / `lint` / `typecheck` / `contract:check` 通过，Vitest **154/154** 通过，Chromium `-g "profile"` E2E **3/3 通过（14.7s）**。
- 备注：同一文件并行发起两次 `Edit` 曾使运行中的 Vite 缓存到两次写入之间的中间转换快照；已通过追加单次真实编辑使磁盘与 Vite 输出一致，并用 `curl` 拉取转换后模块逐一核实。后续编辑应串行修改同一文件。

### 个人资料预设头像（Dev，待数据库联调）

- 使用用户补发彩色图的复原版，按 01–20 切分为 192×192 WebP，共 181016 字节。核对构建目录与源素材逐文件一致，64 像素预览无编号残留。白底备选未导入。
- 个人资料可选默认首字或预设头像，保存后刷新导航栏和个人主页。00014 迁移给原用户设置默认编号 0。PATCH /api/v1/me 省略 avatarId 时在 SQL 层保留原值。
- 前端 lint、格式、类型、156 项 Vitest、构建及包体积预算通过。OpenAPI 与 sqlc 重生成检查通过。Go vet、build、TestProfileAvatar 通过，内存存储覆盖非法编号、恢复默认、单改简介、重新登录和访客读取。
- make check 在 Go 测试阶段因禁止本机 TCP 监听失败，涉及 Redis、对象存储和判题客户端等测试。Dev 锁目录只读且无法访问 Docker，未执行真实数据库迁移和浏览器联调。后续在正常 Dev 下执行 make dev、make dev-check、make check 和 Chromium 的 f0-auth.spec.ts，核对保存后刷新仍显示头像。未发布。

### 头像保存报 invalid_json

Dev 的 22:17 API 二进制没有 avatarId，新构建有该字段。严格 JSON 解码器将未知字段统一报为 invalid_json。编辑器已兼容旧版会话，缺少该字段时提示更新且不提交头像，支持头像后仅在选择变化时发送编号。前端 157 项测试及 Go TestProfileAvatar 通过。当前工具环境无法写入 Dev 锁文件，make dev-restart 未生效，仍需在宿主机重建 Dev 并刷新页面后实测。

### 00014 迁移权限错误（待 Dev 复验）

宿主机重启在 ALTER TABLE users 报 42501。已在 ProvisionRoles 中仅将目标 schema 下初始化账号持有的 users 表所有权交给 oj_migrator。保留 00014 原文，新增临时 schema 下迁移角色 DDL 和 API 拒绝 DDL 的回归断言。Go vet、build、生产弱口令拒绝测试和前端 157 项测试通过。未提供 TEST_DATABASE_URL，数据库集成测试跳过。make check 因禁止本地监听失败。Dev 锁文件只读，Docker 不可访问，未能重启和核实实际属主。复验步骤见双环境手册末节。
