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
- 题库搜索、难度/标签筛选、分页；
- 题目详情、KaTeX、CodeMirror、按用户隔离的草稿刷新恢复；
- C++20 / Python 3 真实 AC 提交、SSE 状态推送、提交详情与跨账号隔离；
- CE 编译日志及 16 KiB 截断；
- 移动端题面/代码 Tab；
- 题库页不加载 CodeMirror / KaTeX；
- `float_eps` 比较器出题与验题、单条/整题重判（含二次确认）、历次评测结论、队列监控（`h4-rejudge-and-float.spec.ts`）；
- 训练总览首页四块内容与判题脉搏、`Ctrl+K` 命令面板跳页/搜题/切换主题、普通用户不显示后台入口（`r0-home-and-palette.spec.ts`，角色用例需设置 `OJ_TEST_STUDENT_USERNAME` / `OJ_TEST_STUDENT_PASSWORD`）。

浏览器可用 `PLAYWRIGHT_CHROMIUM_PATH` 指定；不设置时使用 Playwright 自带的 Chromium。

测试会创建真实账号与提交，需要 Worker 与 go-judge 正常运行。提交默认限流为 IP 30 次/分钟、用户 10 次/分钟，认证接口另有独立 IP 限流。
