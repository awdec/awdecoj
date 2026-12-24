# 首页每日打卡开发验收报告

2026-12-24 · 本机 Dev · 结论：开发验收通过，未发布 Stable 或云端

## 交付内容

- 首页移除「继续未完草稿」卡片，保留编辑器草稿自动保存及 URL 语言恢复能力。
- 第一行调整为左侧「全站判题脉搏」、右侧「每日打卡」；推荐题单、近期提交不变，桌面等宽、窄屏纵向堆叠。
- 首页顶部移除「已解决／尝试过／提交／通过」整组统计及对应资料请求；日期与问候语作为整体左对齐并在同一行，问候语紧邻日期右侧，间距 12px，桌面及 390px 窄屏均不横向溢出。
- 新增登录用户的每日打卡持久化：总打卡天数等于累计打卡次数，连续天数按浏览器本地自然日计算；当天未打卡但昨天已打卡时保留连续天数，断档后重新从 1 开始。
- 每日首次打卡有效。重复及并发请求通过 `(user_id, check_in_date)` 主键、每用户事务锁和 `ON CONFLICT DO NOTHING` 保持幂等，不覆盖原签结果及语录。
- 抽签权重依次为 `凶` 0.1、`大凶` 0.2、`吉` 0.4、`大吉` 0.3，由 10 个加密随机等概率槽位实现；初始 5 条语录等概率抽取并展示作者。
- 签结果最终使用 `text-5xl`（48px），采用本机楷体优先、宋体回退的 `font-calligraphy` 字体栈及少量字间距，不引入字体依赖；`吉`使用浅绿色、`大吉`使用深绿色、`凶`使用浅灰色、`大凶`使用深灰色，并同步配置深色模式文字、背景及边框颜色。
- 新增 `GET /api/v1/me/check-in`、`POST /api/v1/me/check-in`、OpenAPI 与生成类型、每用户每分钟 30 次请求限制，以及 migration `00016_daily_check_ins.sql`。
- 页面每 30 秒检查客户端日期、每 60 秒重读服务端日期；任一日期变化都会隔离当日 mutation 状态。成功打卡后重新读取权威记录，晚到旧请求不会污染新日期缓存。

## 验证证据

| 检查 | 结果 |
| --- | --- |
| 全量 `make check`（签样式调整前） | 通过：契约、Lint、Prettier、TypeScript、`go vet`、Python 单测、Go 全包测试、Web 构建及 Bundle Budget。当时 Web 为 36 个文件、174 个测试全部通过。 |
| 最终完整 Web 检查 | `pnpm --dir apps/web lint`、`typecheck`、`test`、`build`、`bundle:budget` 及 `format:check` 全部通过；最终 Web 为 36 个文件、178 个测试全部通过，`BUNDLE_BUDGET_OK`。4 个参数化用例覆盖四种签的 48px 字号、艺术字体、字间距及浅色配色；构建产物已确认相关 CSS 生成。 |
| 签样式对比度核对 | 按 Tailwind 对应色值独立计算，浅色模式四组文字/背景对比度为 4.55–11.87:1，深色模式为 5.71–14.48:1，均不低于 4.5:1。 |
| `go test ./apps/api/internal/...` | 全部通过，覆盖时区、权重、语录、幂等、连续天数、限流及 OpenAPI 契约。 |
| 真实 PostgreSQL 集成测试 | `TestPostgresDailyCheckInConcurrencyStreakAndIsolation` 与 `TestPostgresAppRoleLeastPrivilege` 通过；覆盖 8 路同日并发、账号隔离、连续/断档、German／SQL,DMY／Postgres,MDY 日期样式，以及 API 角色禁止更新/删除历史。 |
| 无操作系统 zoneinfo 的 Alpine 测试 | 同一 `TestResolveLocalCheckInDate` 在 `alpine:3.21` 中通过，正常浏览器时区可解析，`Local` 及非法时区被拒绝。 |
| 生产 API 镜像 | `docker build -f infra/Dockerfile.api` 通过；构建期确认 API 依赖包含 `time/tzdata`。临时镜像及测试二进制已清理。 |
| 首页 Chromium E2E | 早前 3/3 通过：卡片顺序与窄屏堆叠、判题脉搏、命令面板、真实打卡、刷新持久化及重复请求幂等。签字最终放大后，定向打卡 E2E 1/1 通过，真实浏览器计算样式确认为 48px、2.4px 字间距及艺术字体栈。 |
| 顶部布局 Chromium E2E | 定向总览用例 1/1 通过：四个统计项均不存在；桌面及 390px 窄屏下日期、问候语整体左对齐、保持同一行，问候语紧邻日期右侧，页面无横向溢出。 |
| 编辑器 Chromium E2E | 1/1 通过：移除首页草稿卡片后，URL 语言参数仍能恢复对应草稿。 |
| 生成一致性 | 重复执行 `sqlc generate` 的文件摘要不变；`make contract-check` 与 `git diff --check` 通过。 |
| 独立代码复审 | 多轮审查发现的镜像时区、DateStyle、客户端/服务端跨天、晚到 mutation、时钟偏差及旧错误状态问题均已修复；最终复审明确无阻塞发现。 |

## 过程问题与恢复

- 直接在共享 Dev PostgreSQL 集群执行 `TestPostgresAppRoleLeastPrivilege` 会重置集群全局角色口令，随后一次编辑器 E2E 出现 `authentication required`。已定位为测试环境副作用，而非页面回归；执行 `make dev-restart` 用 Dev 私有配置重新初始化角色并重启服务后，该用例及首页全部 E2E 重跑通过。恢复后的日志检查无新的角色认证失败，未再重复该共享集群测试。
- 验收后执行 `make dev-prune`：题目 9→9，P1001 提交 99→99，总提交 114→114，用户 9→1；临时打卡账号及其级联数据已清理。本次签字 E2E 后再次执行，用户 2→1，其余计数不变。
- 最终 `make env-status` 显示 Dev 的 Judge、Worker、API、Web 均在运行，`/api/v1/readyz` 返回成功。

## 边界与未执行项

- 跨天属于轮询收敛而非实时推送：客户端日期检查间隔 30 秒，服务端权威重读间隔 60 秒。
- 定向浏览器验收使用 Chromium；未运行 Firefox／WebKit 及全量三浏览器套件，也未执行与本功能无关的完整判题、重判 `make dev-verify`。
- 未修改、重启或部署 Stable／云端，未创建 commit，也未推送远程。后续发布仍需负责人明确授权。
