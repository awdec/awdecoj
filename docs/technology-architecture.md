# 技术架构

## 总体结构

```text
浏览器
  -> Nginx
  -> PHP-FPM
  -> PHP Web 站点
  -> MariaDB/MySQL
  -> judged
  -> judge_client
```

项目是传统单体 OJ：PHP 负责页面、账户、题库、比赛和后台；C/C++ 判题核心负责编译、运行、资源限制与结果写回。

## Web 层

- PHP：页面入口、表单处理、后台管理与数据库访问。
- Nginx + PHP-FPM：HTTP 服务与 PHP 执行。
- Semantic UI 2.4.2、jQuery、ACE Editor、MathJax、DOMPurify：前台主题与提交页面使用的前端资源（前台单框架 Semantic UI；Phase D 已删除过渡补差层 `theme/css/compat.css`，前台零 Bootstrap 痕迹）；Bootstrap 3 仅后台管理外壳使用。库版本与引入位置见 `docs/frontend-deps.md`。
- `src/web/include/`：配置、数据库连接、权限、会话和公共函数。
- `src/web/theme/`：唯一主题（原 `template/syzoj/`，已合并 `template/bs3/` 的共享前端资源）。

## 判题层

- `src/core/judged/`：判题调度守护进程。
- `src/core/judge_client/`：代码编译、运行、资源限制、结果比对与回写。
- `src/core/sim/`：代码相似度检测。
- `etc/judge.conf`：判题服务运行配置。
- `data/`：题目测试数据目录；部署后使用 `/home/judge/data/`。

## 数据与部署

- MariaDB/MySQL：保存用户、题目、提交、比赛、源码、编译信息、运行信息和成就（`achievement`）。
- `src/install/db.sql`：基础数据库初始化脚本。
- `install.sh`：安装系统依赖、配置 Nginx/PHP-FPM/MariaDB、编译判题核心并注册服务。
- `deploy.sh`：部署参数校验、凭据生成与安装入口。
- `systemd`：管理 `hustoj-judged`。
- `cron`：运行备份（每日 00:01）、内存保护（每小时）与成就结算（`src/install/settle.php`，每日 00:00，幂等）任务。

## 当前范围

当前版本不包含训练队管理、打卡、用户画像、推荐、AI 辅助、外部平台同步、文档站或 Docker 判题。默认采用本机判题。

## 安全提示

部署前必须更新数据库密码与管理员密码。不要将生产配置、测试数据、用户上传文件或备份文件提交到代码仓库。

本机判题的隔离模型：

- 选手代码以 `judge` 用户（UID 固定为 1536，`judge_client` 硬编码）运行，受 ptrace 系统调用白名单、rlimit 与独立网络命名空间约束；C/C++ 等编译型语言额外 chroot 到工作目录。`judged` 启动时维护一条 judge 用户出站 DROP 的 iptables 规则（先删尽再追加，幂等不累积），卸载脚本负责清理。
- 编译同样在 `judge` 用户下执行，不以 root 编译。
- 测试数据目录为 `www-data:www-data`，目录 751、文件 640，`judge` 用户不可读取答案；`judge_client` 以 root 拷贝数据，SPJ 执行前临时授权、执行后回收。每日备份以 `umask 077` 生成。
- Java、Bash、PHP、C#、Octave、Cobol、R 及 Python（`OJ_PYTHON_FREE=1`）不 chroot，依赖上述数据权限防止答案泄露；`OJ_COMPILE_CHROOT` 保持关闭（扩展语言兼容性差，且编译已降权）。
- 残留风险：不 chroot 的语言仍可读取系统上其他 world-readable 文件，以及同一 `judge` UID 下其他并行判题的工作目录；SPJ 执行期间被授权的个别文件存在短暂可读窗口。
