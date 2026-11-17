# iptables 规则累积修复

## 任务目标

修复审查与部署测试中确认的 iptables 规则累积问题：judged 每次启动追加一条 judge 用户出站 DROP 规则，卸载脚本不清理，导致规则无限累积（实测卸载残留 2 条、重装后 3 条）。

## 所做改动

- `src/core/judged/judged.cc`（main 中 iptables 调用）：改为「循环删尽同规则再追加一条」，每次启动归一化为恰好一条，幂等且自愈已有累积。规则语义不变（judge 用户出站 DROP），不削弱隔离。
- `uninstall.sh`：新增 `remove_judge_netrule`，停服务后循环删除 uid 1536 的 DROP 规则；确认提示同步增加该操作说明。
- `uninstall-full.sh`：`remove_hustoj_service` 中停服务后同样清理。两处均用数字 UID 1536（规则在内核中按数字存储，judge 用户删除前后都有效），iptables 不存在时跳过。
- `docs/deployment.md`、`docs/technology-architecture.md`：同步卸载行为与隔离模型描述。

## 验证方式与结果

在运行中的实例上重新编译 judged 并更新 /usr/bin/judged（用户批准的测试机），逐项验证：

| 场景 | 结果 |
| --- | --- |
| 带 3 条累积规则重启 judged | ✓ 归一为 1 条 |
| 再次重启 | ✓ 仍 1 条（幂等） |
| 手工追加 2 条重复后执行卸载脚本的清理循环 | ✓ 3 → 0 |
| 清理后重启 judged | ✓ 重建恰好 1 条 |
| 换二进制后判题回归（提交 C++ A+B） | ✓ AC（solution 1002 result=4） |
| bash -n 两个卸载脚本 | ✓ 通过 |

验证后仓库构建产物已清理。

## 遗留观察

- **judged 不响应 SIGTERM**：每次 systemctl stop/restart 等待 90 秒超时后 SIGKILL（历史日志亦有记录）。本次验证中多次重启因此耗时较长。建议后续为 judged 加信号处理或在 systemd 单元设置 ExecStop/缩短 TimeoutStopSec。
- 运行实例的 /usr/bin/judged 已是修复版；/home/judge/src/core/judged/judged.cc 源码副本仍是旧版，下次从仓库重新部署会同步。
- 卸载脚本的完整流程（含新清理步骤）未再跑整轮卸载-重装循环；清理逻辑已用与脚本完全一致的命令序列实测。