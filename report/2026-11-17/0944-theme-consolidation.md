# 主题合并：template/syzoj + template/bs3 → theme/

日期：2026-11-17
任务：只保留 syzoj 一个主题，合并 bs3 共享资源，删除 bs3，并将 `src/web/template/syzoj/` 调整为 `src/web/theme/`（下层内容保持），同时移除多主题切换机制。

## 一、前置清点结论

- `bs3` 已不是完整主题，仅存共享静态资源（2.2M），被 syzoj 与后台硬编码引用，**不能直接删**。
- 资源比对：`jquery.min.js`、`bootstrap-theme.min.css`、`tex-chtml.js`、`marked.min.js`（syzoj 在 `js/` 下）、MathJax `output/` 字体、全部 glyphicons/KaTeX 字体在 syzoj 中已有**完全相同**副本，无需重复拷贝。
- 真正缺失的只有 `bootstrap.min.css`（syzoj 无副本），已拷入 `theme/bootstrap.min.css`。
- **版本差异**：全站实际加载的 bootstrap JS 是 bs3 的 **v3.4.1**；syzoj 自带副本为 v4.5.0 且无引用。为保持行为不变，用 bs3 的 v3.4.1 覆盖 `theme/bootstrap.min.js`。
- `$OJ_CSRF` 全站未定义，`api/submit.php` 中 `bs3` 的 CSRF 分支为死代码，移除模板条件不改变行为。

## 二、所做改动

### 目录与资源
- `src/web/template/syzoj/` → `src/web/theme/`（内容保持）。
- 新增 `theme/bootstrap.min.css`；`theme/bootstrap.min.js` 覆盖为 v3.4.1。
- 删除 `src/web/template/bs3/` 与空 `template/` 目录。删除前已备份至 `/tmp/bs3-theme-backup-20261117.tar.gz`。

### 路径引用（批量 + 手工）
- 全部 `template/$OJ_TEMPLATE/…`、`template/bs3/…`、`template/$OJ_ASSET_TEMPLATE/…` 改为 `theme/…`（marked/MathJax 指向 `theme/js/`）。涉及 `pages/**`、`api/**`、`include/init.php`、`include/contest-check.php`、`admin/admin-header.php`、`admin/menu2.php`、`index.php` 及 `theme/*.php` 内部 include。
- 相对路径修正（目录少了一层）：`theme/header.php`、`theme/js.php` 的 `../../` → `../`；`theme/css/style.css` 的 `@import` 改为 `../bootstrap.min.css`；`theme/problem.php` 的 markdown-it 路径、`theme/footer.php` 提示文字。

### 移除多主题机制
- `include/db_info.inc.php.example`：删除 `$OJ_TEMPLATE`。
- `include/init.php`：删除 `tp` 参数/cookie 换肤块；`include/pdo.php`：删除 global 中的 `$OJ_TEMPLATE`。
- `include/my_func.inc.php`：`create_subdomain()` 去掉 `$template` 参数与模板白名单、配置串中的 `$OJ_TEMPLATE`。
- `api/saasinit.php`、`admin/user_df_change.php`：同步调用签名。
- `api/submit.php`、`pages/submission/status.php`：去掉 `bs3`/`syzoj` 模板条件。
- `admin/menu2.php`：删除 `$OJ_TP`/`$OJ_ASSET_TEMPLATE` 与 bs3 专属 setmsg 菜单项。
- `index.php`：删除非 syzoj 的新闻查询分支；`theme/modifypage.php`：删除 SaaS 模板下拉。
- `deploy.sh`：项目完整性校验路径改为 `theme/index.php`、`theme/jquery.min.js`。

### 文档
- `docs/technology-architecture.md`、`docs/web-php-files.md`、`AGENTS.md` 更新为 `theme/` 单主题表述。
- `docs/web-directory-reorganization.md` 顶部加注：模板合并已完成，相关表述以 `theme/` 为准。

## 三、验证方式与结果

- `php -l`：`src/web` 全部 200 个 PHP 文件通过；`bash -n deploy.sh` 通过。
- 同步到本机实例 `/home/judge/src/web`（rsync --delete，保留 `db_info.inc.php` 凭据，仅删其中 `$OJ_TEMPLATE` 行；经用户确认）。
- HTTP 冒烟：首页、problemset、problem、status、contest、login、register、viewnews、admin 及全部 theme 资源均 200。
- 浏览器走查（无控制台错误）：
  - 首页、题目页 1001 渲染正常；`marked`/`MathJax`/`jQuery`/bootstrap(modal) 均可用，MathJax 字体从 `theme/js/output/chtml/fonts/woff-v2/` 成功加载。
  - 登录（admin）→ 后台 `menu2.php` 下拉正常展开、setmsg 项按预期消失；`news_list.php` 内容页正常。
  - 公告页 `viewnews.php?id=1004` Markdown 渲染正常；错误页（公告不存在）经 `theme/error.php` 正常渲染。

## 四、遗留问题 / 后续建议

- **既有问题（非本次引入）**：MathJax `output/chtml/fonts/woff-v2/` 仅 6 个 woff，缺 `MathJax_Size2-Regular.woff` 等；nginx 对缺失文件回退首页（200 HTML），浏览器解析字体失败后回退渲染。合并前后行为一致，如需完整公式字形可补齐 MathJax 字体目录。
- `theme/` 内仍残留若干无引用的重复副本（如顶层与 `js/` 下的 bootstrap v4.5.0、jquery、tex-chtml 等），本次按"内容保持"要求未清理，可后续按实际引用再收敛。
- `lang/*.php` 中 `$MSG_TEMPLATE` 文案与注释里的 `template/` 字样为历史残留，无功能影响，未改动。
- `/tmp/bs3-theme-backup-20261117.tar.gz` 为删除前备份，确认无误后可自行清理。