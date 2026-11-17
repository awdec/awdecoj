# 本机部署与功能/安全验证报告

## 任务目标

经用户明确批准，在本机（Ubuntu 22.04.5，曾部署过 OJ 的桌面机）执行 deploy.sh 全新部署，并端到端验证判题功能与本轮安全改动。

## 部署前检查

- sudo 无 TTY 不可用，改用 pkexec 图形认证执行特权操作。
- MariaDB 仅系统库，无旧 jol 库、无 hustoj 用户（上次卸载已清除）→ 全新初始化，无数据冲突。

## 部署执行

- `pkexec bash deploy.sh -y`，默认参数（jol/hustoj/admin，密码自动生成）。
- 日志：`/var/log/hustoj/deploy-20261117-020411.log`；凭据：`/root/zstuoj-deploy-credentials.txt`（600 root，含 admin 密码，需用户自行查看）。
- 结果：judge 用户 UID 1536 创建成功，数据库初始化、核心编译、服务注册均完成；nginx/mariadb/php8.1-fpm/memcached/hustoj-judged 全部 active，Web 首页 200。

## 部署中发现并修复的 Bug

**install.sh 包清单 comm locale 不匹配**：清单文件用 `LC_ALL=C sort` 排序，但 `comm` 在中文 locale 下运行，报「输入没有被正确排序」并以非零退出，set -e 使 install.sh 在 write_deployment_state 中止——deployment.env 未生成、清单不完整（uninstall-full 会退化为保守模式）。

- 修复：install.sh 的 comm 加 `LC_ALL=C` 前缀。
- 恢复：利用中止后残留的 packages-before/after.txt 快照，以 `LC_ALL=C comm` 重建清单（仅 similarity-tester 一个新增包），手工补写 deployment.env（四个 CREATED 标志均为 1，与部署前检查一致），权限 600，清理快照文件。
- 注意：/home/judge/install.sh 是修复前同步的副本，下次从仓库重新部署会覆盖。

## 功能与安全验证矩阵

测试夹具：题目 1001（A+B，普通）、1002（A+B，SPJ），数据目录按新权限模型创建（751/640 www-data），SPJ 程序 root:www-data 640；测试用户 testuser/Test12345 经真实注册流程创建。

| 验证项 | 结果 |
| --- | --- |
| 注册（学号必填校验）→ 登录 → 会话 | ✓ |
| C++ AC 提交（1001） | ✓ result=4 |
| C++ WA 提交（1001） | ✓ result=6 |
| Python 读答案探针（1001） | ✓ WA，输出 BLOCKED 行 |
| Python .oracle 探针（读到答案则输出错误值） | ✓ AC，证明答案文件不可读 |
| SPJ 题 AC（1002） | ✓ result=4，证明 SPJ 以 judge 身份成功读到临时授权的答案 |
| SPJ 后权限回收 | ✓ 1.out/2.out/spj 均恢复 640 |
| OS 层 judge 读答案/列目录 | ✓ 均「权限不够」 |
| admin 账号与 administrator/source_browser 权限 | ✓ |
| 数据目录权限模型 | ✓ data 751 www-data:www-data，文件 640 |

## 观察与遗留事项

- **提交冷却 5 秒**（OJ_SUBMIT_COOLDOWN_TIME）：冷却期内的提交被静默丢弃（错误提示代码被注释），测试时曾误判为提交失败。属现有设计，建议后续恢复提示。
- **iptables 规则累积**：部署后 OUTPUT 链已有 2 条相同的 uid 1536 DROP 规则，印证审查发现；卸载脚本不清理的问题仍待修。
- **cron 已启用**：bak.sh 每日 00:01 执行（含 journalctl --vacuum-time=7d，会清桌面机 7 天前日志）；oomsaver 每小时执行。若不需要备份/内存保护，建议注释 /etc/cron.d/hustoj 对应行。
- similarity-tester 来自 apt（命名差异问题仍在，OJ_SIM_ENABLE=0 默认不受影响）。
- 未验证项：admin 后台 UI 登录（密码未读入会话，用户可凭据文件自行验证）、卸载脚本流程、OJ_PYTHON_FREE=0 的 Python chroot 模式。
- 测试夹具保留（题目 1001/1002、testuser、/tmp/ojtest/ 脚本），便于用户复验；如需清理可删除题目与用户。