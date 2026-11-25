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

- 题库搜索、难度/标签筛选、分页；
- 题目详情、KaTeX、CodeMirror、草稿刷新恢复；
- 真实 AC 提交、判题轮询、提交详情；
- 其他匿名会话读取提交返回 404；
- CE 编译日志；
- 移动端题面/代码 Tab；
- 题库页不加载 CodeMirror / KaTeX。

测试会创建真实提交，需要 Worker 与 go-judge 正常运行。默认限流为 IP 30 次/分钟、会话 10 次/分钟。
