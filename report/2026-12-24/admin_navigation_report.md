# 管理后台导航开发验收报告

2026-12-24 · 本机 Dev · 结论：开发验收通过，未发布 Stable 或云端

## 交付内容

- 右上角用户名增加鼠标悬停及键盘聚焦下拉，具有管理能力的角色可见「管理后台」；可见性、`aria-hidden` 与 `aria-expanded` 由同一状态驱动，使用普通分组和链接语义，不引入新依赖。
- 新增 `/admin` 聚合页，以卡片提供「出题后台、重判中心、队列监控、邀请码」入口，原功能页面和后端接口不变。
- 前台主导航仅保留「首页、题库、提交记录」；管理区域按路由切换导航并保留「首页」，有权限角色另见「管理后台」及对应入口，未授权用户仅见「首页」。
- 命令面板的四个直接管理入口收敛为单一「管理后台」。
- 权限规则集中复用：管理员可见四个入口；`problem_setter` 仅见出题、重判、队列，邀请码页面仍拒绝访问；普通用户不可见管理入口，直接访问 `/admin` 显示「权限不足」。
- 新增管理导航 E2E，既有出题、重判流程改为经用户名菜单和聚合页进入；`routeTree.gen.ts` 由路由插件重新生成，未手工编辑。

## 验证证据

| 检查                      | 结果                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 最终 `make check`         | 全部通过：OpenAPI 契约、Web Lint/格式/TypeScript/测试/构建/Bundle、`go vet`、Go 全包测试与构建及 Python 单测；Web 为 37 个测试文件、181 个测试，`BUNDLE_BUDGET_OK`。 |
| 管理导航 Chromium E2E     | 3/3 通过：管理员悬停/移开、`aria-expanded`、键盘进入、四张卡片、管理导航首页返回、命令面板收敛，以及真实 `problem_setter` 的三入口可见和邀请码拒绝。                 |
| 普通用户 Chromium E2E     | 1/1 通过：无用户菜单及命令面板管理入口；直接访问 `/admin` 显示「权限不足」，管理区域导航仅保留「首页」。                                                             |
| 既有首页总览 Chromium E2E | 1/1 通过，首页布局、判题脉搏、命令面板和主题流程未回归。                                                                                                             |
| 既有管理流程 Chromium E2E | 最终 2/2 通过：出题、KaTeX、图片与测试集上传、发布/归档，真实 AC、单次重判、整题重判、历次评测及队列监控。                                                           |
| 本地环境 Python 单测      | `python3 -m unittest discover -s tests -p test_local_env.py`：23/23 通过，覆盖新增 `setter_` 清理前缀。                                                              |
| 独立代码复审              | 首轮提出未授权管理导航、`problem_setter` 浏览器覆盖和 ARIA 语义三项问题，均已修复并补测；复审明确无阻塞或重要发现。                                                  |

## 过程修正与清理

- 重判 E2E 首次运行实际得到 AC，但旧断言依赖默认赛制却期望 `1/1`；当前 ICPC 按设计不显示通过点数。用例改为提交前显式选择 IOI 后，原有 `1/1` 校验及后续重判全部通过，未修改判题实现。
- 出题员测试辅助请求遵循管理用户列表的 50 条分页上限。新增 `setter_` 账号前缀已加入 `make dev-prune` 清理规则及单测。
- 最终 Dev 清理结果：题目 9、P1001 提交 99、总提交 114、用户 1；临时账号、题目、提交和对象文件已清理。

## 边界与未执行项

- 浏览器验证使用 Chromium 定向套件，未运行 Firefox／WebKit 及全量三浏览器套件。
- 本次仅调整 Web 导航、前端测试和 Dev 清理规则，无数据库迁移或后端鉴权变更。
- 未修改、重启或部署 Stable／云端，未创建 commit，也未推送远程。后续发布仍需负责人明确授权。

## 追加：用户名管理下拉「深色控制台坞」视觉重设计（方案 D）

- 配色：明暗页面统一深海军蓝面板（`bg-slate-900`、深石板边框），左侧 3px `sky-400` 侧标，终端图标块、主标题与强调箭头使用青色高亮，副标题为低饱和石板灰。
- 形状与尺寸：面板宽 `196px`、总高 `58px`、显式圆角 `12px`；内容行高 `46px`，内层圆角 `8px`，与触发器的视觉间距缩至 `6px`（外层保留透明悬停热区桥）。显式 `12px` 避免项目主题 `--radius-xl` 映射为 `16px`。
- 触发器与动效：展开时用户名按钮切换为同色深蓝底，头像底与 `ChevronDown` 变为青色且箭头旋转 180°；菜单做 150ms 淡入与轻微位移，链接悬停高亮、`ArrowUpRight` 微位移，并遵循 `prefers-reduced-motion`。
- 角色与语义：管理员副标题为「题目 · 评测 · 系统」，出题员为「题目 · 重判 · 队列」；链接显式 `aria-label="管理后台"` 保持精确可访问名称，原悬停/聚焦/Tab/Enter 与权限行为不变，未新增依赖。
- 验证：`make check` 全部通过（含 OpenAPI 契约、Web lint/format/typecheck/181 单测/build/bundle、Go vet/test/build 与 Python 单测）；更新后的管理导航 Chromium E2E 3/3 通过，覆盖亮色与暗色页面下面板颜色、196px 宽度、12px 圆角、角色副标题和键盘路径。Dev 实机亮色/暗色截图复核无换行、重叠或错位。
- 清理：完成后执行 `make dev-prune`，Dev 用户由测试产生的 5 个恢复为 1 个，题目 9、总提交 114 保持不变；Stable 与云端未触碰。

## 追加 2：用户菜单亮暗自适应、等宽与「个人中心」入口

- 配色：移除硬编码深海军蓝（`bg-slate-900`）与 `sky-400` 侧标，触发器悬停/展开改用 `bg-accent text-accent-foreground`，下拉面板改用 `bg-popover text-popover-foreground border-border/80`，明暗主题下均与站内风格一致。
- 宽度：移除固定 `196px`；桌面端（`>= 640px`）下拉容器使用 `sm:inset-x-0 sm:w-full` 与「头像 + 用户名 + 箭头」触发器等宽（触发器设 `sm:min-w-28` 防止极短用户名导致换行或溢出），移动端（`< 640px`，隐藏用户名）右对齐固定 `w-28`。
- 菜单项与角色：所有登录用户悬停/聚焦用户名均展开菜单；第 1 项为「个人中心」（`User` 图标，跳 `/users/$username`），第 2 项仅管理员/`problem_setter` 可见「管理后台」（`ShieldCheck` 图标，跳 `/admin`），中间以细线分隔。普通用户仅见「个人中心」。点击菜单项或按 `Escape` 收起菜单。
- 验证：Web `eslint`、`prettier --check`、`tsc --noEmit`、`vitest run`、`vite build` 与 `bundle:budget` 全部通过；`dev-restart` 后 Chromium 定向 E2E（`admin-navigation.spec.ts` 与 `r0-home-and-palette.spec.ts`）6/6 通过，覆盖明暗背景亮度、触发器与下拉等宽/左对齐、无水平溢出、菜单项顺序、`Escape` 关闭、键盘 Tab 顺序及普通用户仅见「个人中心」。实机截图核对桌面端明/暗模式均 `x=995.17px`、`width=148.83px`（零像素误差），375px 移动端右对齐无裁切。

## 追加 3：个人中心与管理后台进入转场动画

- 复用项目唯一 JS 动画库 `motion/react`（无新增依赖），在 `src/lib/motion-preferences.ts` 抽出纯函数 `ENTRY_EASE`、`getEntryInitial`、`getStaggerDelay`（统一 `[0.22, 1, 0.36, 1]` 缓动并补单测），所有动画仅使用 `transform`、`opacity`、`clip-path`，不阻塞输入，并严格响应 `prefers-reduced-motion`。
- **个人中心（`/users/$username`）**：移除重复叠加的 `animate-rise`，按 `user.username` 设为 `key` 以支持切换用户时重播；按「舒展展开 · 数据渐现」编排：资料卡上浮 + 头像微缩放 → 指标条与 4 项数值交错落位 → 热力图时间轴 `clipPath` 从左向右展开（包裹在滚动容器外，避免窄屏右侧延迟显现）→ 语言分布与各难度通过进度条用 GPU `scaleX` 伸展；冷加载骨架与错误/404 态同步做轻量淡入。
- **管理后台（`/admin`）**：按「秩序落位 · 控制台展开」编排：盾徽图标缩放落位、标题区轻滑入、顶部渐变分割线从左向右 `scaleX` 扫开、权限卡片按序浮现落位并附带轻按反馈（`whileTap`）；无权限态轻量淡入。
- 验证：Web `eslint`、`prettier --check`、`tsc --noEmit`、`vitest run`、`vite build`、`bundle:budget` 全部通过（`entry graph` 152.7 KiB，`admin.index` 154.3 KiB，`users._username` 160.6 KiB，仅各增约 0.4 KiB）；Chromium 定向 E2E（`admin-navigation.spec.ts` 与 `r0-home-and-palette.spec.ts`）6/6 通过；实机中途帧/落位帧及 `reducedMotion: "reduce"` 采样与截图复核通过，无布局偏移或裁切。

## 追加 4：移除管理区域导航栏四个子页直链

- `src/components/site-header.tsx`：移除管理区域导航栏中的「出题后台、重判中心、队列监控、邀请码」直链及未使用的 `visibleAdminDestinations` 引用。管理区域顶部主导航现仅保留「首页」，有管理权限角色另见「管理后台」（未授权用户仍仅见「首页」）；从各管理子页点击顶部「管理后台」即可回到 `/admin` 主控页。
- E2E 与文档：`tests/e2e/admin-navigation.spec.ts` 改为断言管理员与 `problem_setter` 在 `/admin`、`/admin/problems`、`/admin/invitations` 顶部导航中均不出现上述四项直链，并覆盖从 `/admin/problems` 点击「管理后台」返回 `/admin`；`tests/e2e/h4-rejudge-and-float.spec.ts` 改为点击页内「查看队列监控」链接跳转；同步更新 `tests/e2e/README.md`。
- 验证：Web `eslint`、`prettier --check`、`tsc --noEmit`、`vitest run`、`vite build`、`bundle:budget`（`entry graph` 152.6 KiB，`BUNDLE_BUDGET_OK`）全部通过；Chromium E2E（`admin-navigation.spec.ts`、`r0-home-and-palette.spec.ts`、`h4-rejudge-and-float.spec.ts`）7/7 通过。
