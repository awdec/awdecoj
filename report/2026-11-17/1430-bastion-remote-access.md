# 堡垒机远程接入打通与 oj-remote 工具

日期：2026-11-17 14:30

## 任务目标

用户提供齐治堡垒机（`baoleiji.zstu.edu.cn`）与目标 OJ 服务器的账号密码，要求打通本机到服务器的连接，能够获取服务器文件、传输到本机，支撑后续测试开发。

## 所做改动

| 文件 | 说明 |
|---|---|
| `~/.ssh/zstu-cred.env` | 新建凭据文件（权限 600），用户填写堡垒机/目标机账号密码；不进仓库 |
| `~/.local/bin/oj-remote` | 新建 pexpect 自动化工具，支持 `exec`/`put`/`get` 三个子命令 |
| `/tmp/gateshell_probe.py` | 调试用临时探测脚本（可清理） |

仓库代码无改动。

## 勘察结论

- 堡垒机 SSH 端口 **60022**（22/2222/22222 不通，443 为 Web 界面），产品为齐治 **GateShell** 交互式菜单。
- 唯一资产「浙理工编程OJ系统」：`10.11.252.252:22`，root，Ubuntu 22.04.5，dell-PowerEdge-R730，根分区 3.6T（已用 42G）。
- GateShell 交互关键点：菜单渲染稳定需约 6 秒；必须**先单独发送 `:`（间隔约 1 秒）进入命令模式**，再发送 `ssh root@10.11.252.252:22`；整行一次性发送会导致字符被解释为快捷键（`s` 排序、`r` 刷新、`e` 编码切换）。目标机密码提示由堡垒机转发。
- **服务器运行的是旧版全功能 HUSTOJ**：web 目录含 `aiapi`、`bbs`、`balloon` 等本 lite 仓库已移除的模块，`src` 下含 `docker` 目录；`/usr/bin/judged` 以裸进程运行（PID 1503，自 2026-01-08），**没有 `hustoj-judged` systemd 单元**；nginx、php-fpm active；web root `/home/judge/src/web`；`judge.conf` 中 `OJ_OI_MODE=1`、语言 0–20。

## oj-remote 用法

```bash
oj-remote exec '<命令>'              # 远程执行，输出干净结果与退出码
oj-remote put <本地文件> <远程路径>    # 上传（base64 分块 + md5 校验）
oj-remote get <远程路径> <本地文件>    # 下载（base64 + md5 校验）
```

实现要点：登录后 `stty -echo` + 固定 PS1，用唯一标记回显解析命令输出与退出码；文件传输走 base64 通道（受终端带宽限制，适合中小文件；大文件建议分批或另寻通道）。

## 验证方式与结果

1. 堡垒机密码认证成功（ssh -v 确认 `Authenticated ... using "password"`）。
2. 通过 GateShell 菜单成功登录目标机，`whoami/hostname` 返回 root / dell-PowerEdge-R730。
3. `oj-remote exec` 正确返回服务状态、目录列表、judge.conf 配置。
4. 文件往返测试：67 字节测试文件 put → get，md5 一致（`e7aaf0b3...`），diff 无差异；远程测试文件已清理。

## 遗留问题与后续建议

- **服务器代码基线与 lite 仓库不同**：严禁将仓库 rsync 覆盖到生产服务器；仓库开发验证继续走本机实例（2026-11-17 已部署）。远程通道用于勘察、取生产数据/题目数据。
- 生产 `judged` 无 systemd 管理、服务器提示需要重启（`*** System restart required ***`），如需改造须另行评估并确认。
- base64 传输大文件（如整站打包）较慢，若有大文件需求可评估 GateShell 是否支持 SFTP/rz-sz 或走 Web 界面。
- 凭据目前为密码认证，建议后续在服务器侧配置密钥并轮换密码；`~/.ssh/zstu-cred.env` 切勿提交。