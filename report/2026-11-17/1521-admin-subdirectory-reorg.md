# 后台 admin 目录按功能域细分整理

时间：2026-11-17 15:21
任务：`src/web/admin/` 35 个文件平铺混杂，按功能域细分子目录整理。经用户确认采用「物理移动 + URL 直接变更、不做旧 URL 兼容」方案。

## 改动内容

### 目录结构（git mv 保留历史）

```
admin/
├── index.php menu2.php help.php admin-header.php ajax.php
├── setmsg.php kindeditor.php admin.css langmask.html msg.txt   # 框架/公共留根
├── problem/   # problem_add_page/add/edit/list/del/data/data_download/download、rejudge（9 个）
├── user/      # user_list/add/import/df_change、changepass、privilege_list/add/delete、users.csv（9 个）
├── news/      # news_list/add_page/add/edit/df_change（5 个）
└── contest/   # contest_list/add（2 个）
```

### 路径与引用修正

- 移动文件内 `../include/`、`../lang/`、`../loginpage.php`、`../problem.php`、`../status.php`、`../contest.php`、`../userinfo.php` 等全部改为 `../../`；`admin-header.php`/`kindeditor.php` 引入改 `../`；`$.post("ajax.php")` 改 `../ajax.php`。同子目录内互链不变。
- `admin/admin-header.php`：PHP 引入改 `__DIR__` 基准（不受包含方深度影响）；新增 `$admin_path_fix`（按 `SCRIPT_NAME` 深度计算），输出的 theme/static/csrf/session/loginpage URL 全部深度自适应。
- `admin/kindeditor.php`：kindeditor 资源 URL 改用 `$admin_path_fix`。
- `theme/css.php`：`$path_fix` 计算增加 admin 子目录分支（`../../`），其余场景行为不变。
- `include/problem.php`：新增题目成功链接改用 `$GLOBALS['admin_path_fix']`（唯一调用方为 admin/problem/problem_add.php）。
- `admin/menu2.php`、`admin/help.php`：全部功能页链接加子目录前缀。
- `theme/problem.php`：题目页「管理测试数据/编辑题目」按钮改 `admin/problem/...`。
- 前台 `theme/js.php`（admin/ajax.php、admin/msg/）、`theme/header.php`、`include/profile.php` 引用的均为根级文件，无需改动。

### 顺带修复的既有死代码

- `admin/setmsg.php` 与 `admin/user/user_df_change.php` 引用的 `oj-footer.php` 在仓库与 git 历史中均不存在（require 必然 fatal），删除这两处死引用。后台页面本就不使用前台 semantic 页脚。

### 文档同步

- `docs/web-php-files.md`：admin 条目展开为子目录说明。
- `docs/web-directory-reorganization.md`：admin 树状图更新为已细分状态。
- `docs/frontend-deps.md`：admin-header.php jQuery 行号 18→24。
- `AGENTS.md`：目录结构说明更新。

## 验证方式与结果

1. **语法**：全部改动 PHP 文件 `php -l` 通过。
2. **实例同步**：经用户确认 `pkexec rsync -a --delete --exclude 'include/db_info.inc.php'` 同步至 `/home/judge/src/web/`；diff 复核实例与仓库一致（仅 live 配置不同）。
3. **curl 全量扫描**（admin 会话）：23 个后台 URL 全部 200，无 Fatal/Warning/Notice；6 个代表页面的全部 css/js 资源 URL 逐一解析验证 content-type 正确（两种深度均通过）。
4. **功能链路**（含 CSRF postkey/getkey 完整流程）：
   - 公告：新增 ✓、getkey 停用切换 ✓、编辑（news_id 字段）✓；
   - 权限：testuser 增 problem_editor ✓ → 列表可见 ✓ → getkey 删除 ✓；
   - 改密：testuser 改同值密码 ✓（fixture 不变）；
   - 跑马灯：setmsg 写入 `admin/msg/127.0.0.1.txt` ✓，首页 marquee 输出 ✓，验证后清空 ✓；
   - ajax：`problem_get_title` ✓、`user_update_nick` ✓（验证后恢复昵称 Tester）；
   - 重判：rjpid=1001 ✓，跳转 `../../status.php?problem_id=1001` 正确；
   - 题目：新增临时题 1003 ✓（成功链接 `../../problem.php?id=1003` 正确）→ getkey 删除 ✓（列表消失、数据目录移除）；
   - 比赛：列表/新增页渲染 ✓、题目标题 ajax ✓（未创建比赛——无删除界面，避免实例垃圾数据）。
5. **浏览器**（browser-use）：登录 → `/admin/` 框架集双 frame 加载 ✓、菜单/导航链接全部指向新子目录 ✓；news_add_page KindEditor iframe 初始化 ✓、CSRF 注入 ✓；user_list 内联编辑 JS（`../ajax.php`、oj_postkey）✓；problem_edit 表单/下载链接 ✓；前台题目页管理按钮指向新路径 ✓；以上页面控制台零 error/warn。

## 过程中的环境问题（已处理）

- `rsync -a` 以 root 执行保留了源属主 awdec，导致实例 web 目录偏离 install.sh 设定的 www-data 属主，setmsg 无法建目录。经用户明确确认后 `pkexec chown -R www-data:www-data /home/judge/src/web` 恢复。**后续同步应改用 `rsync -a --no-owner --no-group` 或同步后 chown，避免复发。**

## 遗留问题与后续建议

- 旧平铺 URL（如 `admin/problem_list.php`）已 404（nginx 回退首页 HTML），用户已确认不做兼容；外部书签需自行更新。
- 实例遗留一条停用状态测试公告 news_id=1006「目录整理回归测试-已编辑」（无公告删除界面，仅能停用），如需彻底清除需数据库操作。
- `pages/submission/reinfo.php:16` 存在同类死引用 `require_once 'oj-footer.php'`（本次范围外，未动），建议后续一并清理。
- `admin/admin.css`、`admin/msg.txt` 未发现任何引用，疑似死文件，本次未动，可另行评估删除。
- 比赛管理仅有列表/新增，无编辑/删除/停用界面（既有功能缺口，与本次整理无关）。