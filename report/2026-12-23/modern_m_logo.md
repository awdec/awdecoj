# 折叠 M 图标验收

开发分支按选定稿用 SVG 描绘折叠 M，导航与认证页面共用 modern-m.svg。旧 JPG 保留但不再引用。透明 favicon.svg 配套 32px PNG 与 16/32/48px ICO，替换图标时应同步导出并更新 HTML 中的缓存版本。未发布 Stable。

前端 lint、格式、类型、118 个单测、构建和体积检查通过，最大常规页 157.7 KiB gzip。Firefox 离线拦截页面请求读取 dist，阻断 API，执行 brand.spec.ts 的断言通过，覆盖 1280px 登录页、375px 注册页与三种图标解码。未验证真实标签栏缓存。Dev 联机复验可运行 `pnpm --dir apps/web exec playwright test brand.spec.ts`。

完整 make check 切换到可写 Go 缓存后通过 go vet，但环境禁止监听回环端口，依赖临时 Redis 和 HTTP 服务的 Go 测试失败。未运行完整联机 E2E。
