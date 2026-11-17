# 对比 zstuoj-old 与当前项目（HUSTOJ-lite）差异分析

## 任务目标

对比上层目录 `/home/awdec/zstuoj-old`（旧版完整 HUSTOJ 生产源码脱敏副本）与本项目 `/home/awdec/zstuoj`，总结当前项目相比 old 的优化内容。纯只读分析，未修改任何代码。

## 方法

- `diff -rq` 全量对比两侧 `src/`：old 独有 188 项、new 独有 25 项、内容不同 119 个文件（old 共 2085 文件，new 共 1146 文件）。
- 三个并行探索代理分别深入：判题核心与数据层、前端架构重构、Web 安全与部署运维；结论以实际代码 diff 为准，docs/ 与既有 report/ 佐证。

## 结论摘要

### 1. 功能精简与攻击面缩减（old 独有模块被移除）

- 论坛 bbs/、AI 接口 aiapi/（13 个 LLM 代理）、远程 OJ 抓题（remote.php + remote_pku/hdu/bas/luogu 及 10 个后台抓题页）、打印 printer*、气球 balloon*、代码分享 sharecode*、第三方登录 login_qq/renren/weibo、faqs/discuss、install.php、admin/phpfm.php（网页文件管理器）。
- db.sql 删除 mail/reply/topic/printer/balloon/share_code/solution_ai_answer 7 张表；judge_client 删 python2 探测与 OJ_MC 人工判题；judge.conf 删默认 admin 凭据项。
- 编译产物（judged、judge_client、*.o）不再入库。

### 2. 前端架构重构（"前端一体化"）

- 根目录 46 个 PHP 收敛为 5 行薄壳入口，旧 URL 兼容；逻辑迁入 `api/`（15 个端点）与 `pages/`（31 页，按 auth/problem/contest/submission/user/misc 分域）。
- 6 主题（template/bs3/bshark/mdui/sidebar/sweet/syzoj）合并为单一 `theme/`（syzoj 为基，并入 bs3 共享资源）；前台统一 Semantic UI 2.4.2，Bootstrap 退居后台。
- 资源归位：include/ 只剩 PHP，自有资源迁 `static/`，第三方库迁 `vendor/`，全部本地化无 CDN；清理死资产，新增 DOMPurify 3.2.6 闭合 markdown XSS。
- 新增功能：批量注册 batch_register、测试数据在线管理 admin/problem_data.php（文件名白名单）、题面/数据下载。

### 3. 判题核心安全与修复

- judgehub.cc：`system()` 改 `execl`，消除 UDP 报文命令注入。
- judge_client.cc：SPJ 后 chmod 640+chgrp 回收答案文件权限防选手读答案；output.name 路径校验 bug、文件名缓冲溢出隐患、多处判空防崩溃；新增 OJ_STOP_ON_FIRST_FAIL；修复子任务重复计分。
- judged.cc：iptables 规则先删净再追加（修重启累积）；cron 降权至 www_uid 并加 rlimit；失败路径补 mysql_close；STOP 信号处理加固。
- okcalls*.h 系统调用白名单与 old 完全一致（未放宽沙箱）。
- makefile 改链 -lmariadb；make.sh 加 set -euo pipefail。

### 4. Web 安全加固

- CSRF postkey 校验后一次性销毁防重放；set_*_key 不覆盖已有 token。
- init.php 只信 REMOTE_ADDR，弃 X-Forwarded-For 等可伪造头。
- 请求日志对 password/postkey/getkey/csrf 打码；SQL 报错不回显。
- getSafeZipPath 防 Zip Slip；userinfo 外部命令 escapeshellarg；比赛描述 bbcode 转义修存储 XSS；privilege_delete 输出 htmlentities；problem_add 时限/内存范围校验；rejudge 删无鉴权批量改判；测试数据 chmod 0640；移除 OJ_AUTO_SHARE 自动共享源码。

### 5. 部署运维改进

- 30+ 发行版安装脚本收敛为 Ubuntu 22.04/24.04 的 install.sh + deploy.sh（set -euo pipefail、参数校验、随机凭据生成、凭据文件 600、部署清单）。
- 管理员安装时直接入库授权，消除 old "手工注册 admin 抢注"窗口；DB 用户仅授 localhost 的 jol 库；配置文件权限收紧（db_info 640、judge.conf 700）。
- 卸载默认保数据，--purge 显式确认；uninstall-full.sh 按清单清理不动共享环境。
- 真实 db_info.inc.php 移出仓库，仅留 .example 模板；新增 docs/、report/、AGENTS.md 文档体系。

## 验证方式与结果

- 全量 diff 统计 + 关键文件逐一 diff/阅读核对；三个代理结论交叉一致。
- 本次为只读分析，未运行构建或部署。

## 遗留问题 / 后续建议

- 密码哈希仍沿用 md5+sha1+盐，登录限速/验证码机制未升级，可作为后续加固项。
- `src/core/judge_client/1.sh` 为开发临时脚本（make+docker build+重启 judged），与"默认本机判题、不用 Docker"的仓库约定不符，建议确认后清理。
- old 的 FPS/XML 题目导入导出（problem_export*/problem_import_*）被删除且无替代，若有迁移需求需另行实现。