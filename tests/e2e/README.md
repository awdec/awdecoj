# Playwright 端到端测试

套件位于本目录，Playwright 配置在 `apps/web/playwright.config.ts`。

## 运行

需要完整的本地环境（PostgreSQL、go-judge、Worker、API、Web）。最简单：

```bash
make dev
# 另一个终端
PLAYWRIGHT_CHROMIUM_PATH=/snap/bin/chromium make test-e2e
```

也可以让 Playwright 自动执行 `make dev`（`reuseExistingServer` 已开启）；首次需要安装浏览器：

```bash
pnpm --dir apps/web exec playwright install chromium
make test-e2e
```

## 覆盖范围

- 未登录全站拦截、登录/登出、错误凭证与邀请码注册；
- 非管理员后台访问拦截、个人主页、资料修改与其他会话吊销；
- 题库、做题页、判题弹窗和提交详情不显示开发阶段标记、服务健康状态或底层技术栈说明；
- 题库搜索、难度/标签筛选、分页；
- 题目标题下按题号、难度、标签排列，正式通过后及刷新后显示「已通过」、KaTeX、CodeMirror 单行和多行缩进（Tab 增加 4 个空格，Shift+Tab 减少一级，Esc 后按 Tab 移出焦点）、输入及自动保存时状态栏高度和开关位置保持不变、按用户隔离的草稿刷新恢复；
- 提交详情保留实际测试点卡片，隐藏提交编号、完成提示和测试点说明；
- C++20 / Python 3 真实 AC 提交、SSE 状态推送、提交详情与跨账号隔离；
- 提交列表按共享列宽对齐结果、题目、提交用户、语言、通过数、耗时、内存、时间和详情字段，覆盖多行列坐标、窄屏横向滚动及详情跳转（`submissions-layout.spec.ts`，使用真实 AC / WA 提交）；
- 提交用户名精确搜索、详情用户标识，以及管理员 `all` 与普通用户 `mine` 的搜索隔离（`submissions-username.spec.ts`，使用真实双用户提交）；
- CE 编译日志及 16 KiB 截断；
- 移动端题面/代码 Tab；
- 做题页桌面端工作区占满页头以下区域，分隔条、时空限制和编辑器从顶部固定，题面在左栏独立滚动；覆盖分栏调整、极矮视口右栏兜底及移动端普通文档流（`p0-sticky-editor.spec.ts`）；
- 出题工作台真实上传 PNG、草稿预览、匿名拒绝、普通用户发布前不可读、发布后显示和归档后不可读（`g4-admin-problems.spec.ts`，每个浏览器额外注册一个普通用户）；
- 题库页不加载 CodeMirror / KaTeX；
- 管理员用户名悬停/键盘聚焦进入管理后台、管理区域导航仅保留首页与管理后台、分角色聚合卡片、命令面板入口收敛，普通用户不可见也不能直接打开（`admin-navigation.spec.ts` 与 `r0-home-and-palette.spec.ts`）；
- `float_eps` 比较器出题与验题、单条/整题重判（含二次确认）、历次评测结论、队列监控；流程经用户名菜单与管理后台聚合页进入（`h4-rejudge-and-float.spec.ts`）；
- 训练总览首页顶部日期/问候语整体左对齐、问候语紧邻日期右侧且不显示统计、四块内容（判题脉搏、每日打卡、推荐题单、近期提交）与判题脉搏（24 小时双折线、通过率、键盘逐小时查看）；每日打卡覆盖真实抽签、总天数/连续天数、刷新持久化和重复请求幂等；`Ctrl+K` 命令面板跳页/搜题/切换主题、普通用户不显示后台入口（`r0-home-and-palette.spec.ts`，未配置账号时会通过一次性邀请码注册普通测试用户，也可以设置 `OJ_TEST_STUDENT_USERNAME` / `OJ_TEST_STUDENT_PASSWORD`）；
- 编辑器竞赛 snippet 展开、C++/Python 真实 WASM 格式化、`Ctrl+S` 立即草稿保存及失败保留原文、重复快捷键串行保存、格式化期间提交/自定义测试/样例运行保护、`Ctrl+Enter` 取消快捷提交与点击按钮真实判题、WASM 网络错误重试、懒加载就绪态、公用设备模式、自定义模板新增/插入/持久化/编辑/删除、跨语言拦截与焦点恢复（`editor-enhancements.spec.ts`）。

浏览器可用 `PLAYWRIGHT_CHROMIUM_PATH` 指定；不设置时使用 Playwright 自带的 Chromium。

测试会创建真实账号与提交，需要 Worker 与 go-judge 正常运行。提交默认限流为 IP 30 次/分钟、用户 10 次/分钟，认证接口另有独立 IP 限流。

Dev 服务已经就绪且只需复跑浏览器套件时，在开发目录执行以下命令。它会运行三浏览器的全部用例，不会重新准备百条重判批次。请使用 Dev 专用测试数据。未提供普通用户账号时，命令面板角色用例每个浏览器会新增一个普通账号和一个已使用的邀请码。登录和注册表单只在 HTTP 429 且 Retry-After 有效时最多重试 3 次，其他错误按原断言处理。

```bash
E2E_BASE_URL=http://127.0.0.1:5173 E2E_BROWSERS=chromium,firefox,webkit make test-e2e OJ_ISOLATED=1
```
