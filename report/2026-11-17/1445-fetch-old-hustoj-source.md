# 从生产服务器获取旧版 HUSTOJ 开发源码（zstuoj-old）

日期：2026-11-17 14:45

## 任务目标

从远程生产服务器（10.11.252.252，经 GateShell 堡垒机）获取 HUSTOJ 相关开发文件，放到项目上级目录 `/home/awdec/zstuoj-old`，不包含题目、测试数据、数据库文件等数据资源。

## 所做改动

| 路径 | 说明 |
|---|---|
| `/home/awdec/zstuoj-old/` | 新建，解压远程源码包（69M，2085 个文件），结构 `src/`（core、docker、install、web）+ `etc/judge.conf` |
| `zstuoj-old/src/web/include/db_info.inc.php` | 脱敏：数据库密码（2 处）、`OJ_OPENID_PWD`、微博/人人/QQ 的 ASEC 密钥 → `REDACTED` |
| `zstuoj-old/etc/judge.conf` | 脱敏：`OJ_PASSWORD` → `REDACTED` |

仓库代码无改动。远程 `/tmp/hustoj-dev.tar.gz` 与本机临时文件已清理。

## 打包范围

**包含**：`src/core`（判题核心）、`src/install`（部署脚本与 db.sql 等 schema）、`src/docker`、`src/web`（PHP 源码 + 6 套主题 bs3/bshark/mdui/sidebar/sweet/syzoj + ace/kindeditor 等前端资源）、`etc/judge.conf`。

**排除**（数据资源/无关内容）：
- `src/web/hello/`（67M，hello-algo 教程站，与 OJ 无关）
- `src/web/upload/`（用户上传）
- `src/install/jol.tar.gz`（旧源码归档）
- `src/web/include/QQWry.Dat`（IP 地理库数据）
- 未打包 `/home/judge/data`（测试数据）、`backup`、`log`、`run*`、数据库 dump

`install/db.sql`、`update.sql` 等为表结构 schema，属开发文件，予以保留。

## 验证方式与结果

1. 传输完整性：28M tar 包经 `oj-remote get`（base64 通道）下载，md5 `0d11c5ae86526c30fd717c0934596423` 两端一致。
2. 排除项核对：`hello/`、`upload/`、`QQWry.Dat`、`jol.tar.gz` 均不存在于本地副本。
3. 关键文件在位：`judged.cc`、`judge_client.cc`、`db.sql`、6 套主题目录齐全。
4. 敏感信息扫描：全树 grep 生产数据库密码无残留；`aiapi/` 下 API key 均为占位文本，无需脱敏。

## 观察与后续建议

- 旧版与 lite 仓库差异显著：多主题 `template/`（syzoj 为生产默认）、`aiapi`/`bbs`/`balloon` 等模块、`sqlite` 前端库；可作为功能对照与迁移参考，**不可直接覆盖生产**。
- 生产 `judge.conf` 配置 `OJ_USE_DOCKER=1`、`OJ_INTERNAL_CLIENT=1`，但服务器上无运行中的 docker 容器，judged 为裸进程——配置与实际运行方式存在出入，后续如需改造判题链路应先核实。
- `db_info.inc.php` 显示生产 `$OJ_OI_MODE=false` 而 `judge.conf` 为 `OJ_OI_MODE=1`，两端 OI 模式语义不同，对比时注意。
- zstuoj-old 含脱敏后的生产配置，仍建议不纳入 git 仓库、不对外分享。