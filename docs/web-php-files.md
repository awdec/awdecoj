# Web PHP 文件说明

`src/web/` 是 PHP 站点根目录。当前项目保留基础 OJ 主干页面和后台管理功能。

## 用户与会话

| 文件 | 作用 |
|---|---|
| `loginpage.php`、`login.php`、`logout.php` | 登录与退出。 |
| `registerpage.php`、`register.php` | 用户注册。 |
| `modifypage.php`、`modify.php` | 资料与密码修改。 |
| `userinfo.php` | 基础用户资料、提交统计与通过题目展示。 |
| `session.php`、`vcode.php`、`csrf.php` | 会话、验证码和表单安全支持。 |

## 题库与提交

| 文件 | 作用 |
|---|---|
| `problemset.php`、`problem.php`、`problemstatus.php` | 题目列表、题面与单题统计。 |
| `submitpage.php`、`submit.php` | 代码提交页面与提交处理。 |
| `status.php`、`status-ajax.php` | 提交状态列表和轮询。 |
| `ceinfo.php`、`reinfo.php` | 编译错误和运行结果详情。 |
| `showsource.php`、`showsource2.php`、`getsource.php` | 源码查看。 |

## 比赛与排名

| 文件 | 作用 |
|---|---|
| `contest.php`、`contest-check.php` | 比赛列表、详情和权限检查。 |
| `contestrank*.php` | ACM、OI、滚榜与补题榜。 |
| `conteststatistics.php` | 比赛统计。 |

## 后台与公共资源

- `admin/`：题目、公告、用户、比赛和权限管理。
- `include/`：数据库、配置、权限、缓存和公共函数。
- `theme/`：唯一主题（原 `template/syzoj/`，已合并 `template/bs3/` 的共享前端资源；不再保留多主题切换）。
- `ace/`：代码编辑器。
- `kindeditor/`：后台富文本编辑器。
- `mergely/`：源码对比页面资源。
- `image/`、`upload/`、`lang/`：站点资源、上传目录和语言文本。

已移除训练、成员、获奖、打卡、画像、推荐、AI 与外部平台同步页面。
