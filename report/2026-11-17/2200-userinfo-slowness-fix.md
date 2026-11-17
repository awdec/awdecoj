# 用户页加载缓慢修复（移除 GitHub 外呼 + 本地头像）

前置诊断见同日 `2146-userinfo-slowness-diagnosis.md`。用户批准方案：starred 检查整体移除；头像只用本地。

## 任务目标

消除 userinfo 页两处慢因：服务端 `starred()` 每次请求同步外呼 GitHub API（0.6–2.5s，最坏 10s）；客户端 gravatar 头像外链在本机网络不可达导致首次加载 >30s。

## 所做改动

| 文件 | 改动 |
|---|---|
| `src/web/include/my_func.inc.php` | 删除 `starred()` 函数（GitHub API 检查，唯一调用点在 userinfo） |
| `src/web/pages/user/userinfo.php` | 删除 `if (!$starred && starred($user))` 外呼块，`$starred` 仅读 `users.starred` 字段 |
| `src/web/theme/user/userinfo.php` | 移除 gravatar/QQ 头像外链逻辑，统一 `<img src="/image/avatar.svg">`；星标 title 改为"星标用户" |
| `src/web/image/avatar.svg` | 新增本地默认头像（简洁 SVG 人像剪影） |
| `src/web/pages/submission/status.php` | 星标 title 同步改为"星标用户"（原文案描述的点亮机制已移除） |

数据库 `users.starred` 字段保留，status 页星标展示逻辑不变（仅读库）。

## 验证方式与结果

- `php -l`：4 个改动 PHP 文件全部通过。
- rsync（`-a --no-owner --no-group --inplace`，无 --delete）同步 5 个文件到 `/home/judge/src/web`。
- 浏览器（admin 登录态）验证：
  - 整页导航不再超时（修复前 >30s）。
  - fetch 计时 4 次：**5–12ms**（修复前 600–1600ms），与首页/题库页同级。
  - 头像 `http://127.0.0.1/image/avatar.svg` 加载成功（150×150）。
  - 页面 HTML 与所有 img/script/link 资源引用**零外链**。
  - 星标图标、"排名 1"、"通过 1 题"、提交热力图（canvas 已渲染）、饼图均正常。
  - 回归：testuser 用户页 200/7ms；`/pages/submission/status.php` 200/10ms 无 Fatal；不存在用户仍正确报错。

## 遗留问题 / 后续建议

- 模板中"提交列表"链接指向 `/status.php?user_id=...`，实测 404（nginx 无对应 rewrite），属**既有问题**，与本次改动无关，建议后续统一为 `/pages/submission/status.php`。
- `userinfo.php` 的 `runPlatformSpider()` 死代码未清理（本次未获批准，保持原样）。
- `userinfo.php:92` 用 `mysql_query_cache` 执行 UPDATE 的可疑写法未动。
- 登录日志展示 `password` 列的安全性评估仍待处理。