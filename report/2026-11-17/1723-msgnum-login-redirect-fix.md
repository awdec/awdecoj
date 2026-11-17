# 遗留小修复：$MSG_NUM 缺键 + 登录确定性跳转

- 日期：2026-11-17 17:23
- 前置：1718 目录重组报告"遗留问题"中的两项既有问题，用户批准修复方案。

## 改动

1. `src/web/theme/user/userinfo.php:196`：比赛/作业表表头 `$MSG_NUM`（8 个语言包均未定义，PHP 8 警告 + 表头空白）改用已有的 `$MSG_NUMBER_OF_PROBLEMS`（cn='题'，en='Problems'）。
2. `src/web/api/login.php:123`：普通用户登录成功分支 `setTimeout('history.go(-2)',500)` 改为 `window.location.href='/'`，与管理员分支一致；消除直接打开登录页（历史栈不足）时停在空白 POST 响应页/chrome-error 的问题。

## 验证

- `php -l` 两文件通过；pkexec rsync 增量同步到实例。
- 浏览器：userinfo 比赛表头渲染"题"✓；testuser 退出后重新登录，确定性落在 `http://127.0.0.1/` 且会话生效 ✓（此前该场景跳 chrome-error）。

## 遗留

无新增。1718 报告中其余可选项（双 markdown 引擎收敛、admin BS2→BS3、submitpage 的 CSRF 注入若启用 $OJ_CSRF 需补）不变。