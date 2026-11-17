# 用户页加载缓慢诊断（userinfo.php?user=admin）

## 任务目标

复现并定位 `http://127.0.0.1/pages/user/userinfo.php?user=admin` 加载缓慢、卡顿的原因。仅诊断，未改动代码。

## 复现过程与数据

- 匿名 curl 访问返回 "No such User!" 错误页（1.4ms）：`admin` 在 `$OJ_RANK_HIDDEN` 中，匿名不可见，属设计行为，非本次问题。
- 内置浏览器保有 admin 登录态，首次导航该页 **>30s 超时**（页面最终加载成功）。
- 页面内 fetch 计时（登录态）：userinfo 稳定 **600–1600ms**；对照首页 9ms、problemset 6ms —— 慢是用户页特有。
- `users` 表：admin 与 testuser 的 `starred` 均为 0；solution 仅 4 行（排除数据量/慢查询因素）。
- 本机直连测试：
  - `api.github.com/users/admin/starred`：HTTP 404，connect 2.15s，总耗时 **2.5s**。
  - `www.gravatar.com/avatar/...`：连接完全挂起，curl 17.7s 超时退出（exit 28），**不可达**。
- 页面头像 `<img>` 加载失败（naturalWidth=0），src 为 gravatar 外链。

## 根因（两处，相互独立）

### 1. 服务端 TTFB 慢：starred() 每次请求同步调 GitHub API

`src/web/include/my_func.inc.php:331` `starred()`：当 `users.starred=0` 时，每次打开用户页都会同步 curl `https://api.github.com/users/<user>/starred`（`CURLOPT_TIMEOUT=10`）。本机到 GitHub 约 1–2.5s，网络差时最长阻塞 10s。调用点在 `src/web/pages/user/userinfo.php:72`。

- `starred()` 内部的 pdo_query 不走缓存，且 GitHub 返回 404/非数组时不写任何负缓存 → **每次请求都重复外呼**。
- 即使 GitHub 成功点亮星标，外层 `mysql_query_cache` 缓存的 users 行在 TTL 内仍是 starred=0，会重复外呼。

### 2. 客户端"卡顿"主因：gravatar 头像外链不可达

`src/web/theme/user/userinfo.php:42-59`：头像默认用 `https://www.gravatar.com/avatar/<md5(email)>?d=&s=500`（QQ 邮箱则用 `https://q1.qlogo.cn`）。本机网络下 gravatar 连接挂起直至浏览器超时，`<img>` 无 onerror 回退、无 loading=lazy，页面 load 事件被拖住数十秒 → 表现为首次打开 >30s、转圈卡顿。

## 次要观察（非本次慢因，未处理）

- `userinfo.php:18` `runPlatformSpider()` 定义后无任何调用，属死代码（外部平台同步已移出项目范围）。
- `userinfo.php:92` 用 `mysql_query_cache()` 执行 UPDATE users solved/submit：写语句的结果被当查询缓存，TTL 内不会真正执行更新，功能上可疑。
- `userinfo.php:100` 登录日志查询并展示 `password` 列（loginlog 中的口令痕迹），建议后续评估移除。

## 修复建议（待批准后实施）

1. **starred()**：移除同步 GitHub 外呼。方案 A（推荐，契合"不含外部平台同步"的项目范围）：整体移除 GitHub 检查与 starred 点亮逻辑，页面星标仅读库；方案 B：保留但加负结果缓存（如 APCu/memcached 24h）并缩短超时。
2. **头像**：默认改为本地头像资源；gravatar/QQ 头像作为可选增强，`<img>` 加 `onerror` 回退本地头像与 `loading="lazy"`，避免外链阻塞页面。
3. 顺手清理 `runPlatformSpider` 死代码（可选）。

## 验证方式与结果

- 计时对照（浏览器 fetch）：userinfo 600–1600ms vs 其他页 6–9ms，确认页面特有。
- DB 查询确认 starred=0、solution 仅 4 行。
- curl 直连 GitHub/gravatar 量化外呼延迟与不可达。
- 未修改任何代码与数据；测试用临时 cookie 文件 /tmp/ojtest/slow_cookies.txt 未实际写入（命令被权限拦截），沿用现有浏览器会话完成验证。

## 遗留问题

- 修复方案需用户选择（尤其 starred 功能去留）。
- 登录日志展示 password 列的安全性评估。