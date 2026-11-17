# judged SIGTERM 优雅停止修复

## 任务目标

解决 judged 不响应 SIGTERM、每次 systemctl stop/restart 等待 90 秒超时被 SIGKILL 的问题。

## 根因

上游 HUSTOJ 的故意设计：`call_for_exit` 信号处理器在非 DEBUG 模式下拒绝停止（打印 "HUSTOJ Refusing to stop... Please use kill -9!"），仅 DEBUG 模式设置 STOP 标志走优雅退出。systemd 发送的 SIGTERM 被处理器吃掉，只能等 TimeoutStopSec（默认 90 秒）后 SIGKILL。

## 所做改动

`src/core/judged/judged.cc`（两处）：

- `static bool STOP` → `static volatile sig_atomic_t STOP = 0;`（信号处理器与主循环共享的标志，用标准类型保证原子性与可见性）。
- `call_for_exit` 无条件 `STOP = 1;`，移除处理器中的 printf（异步信号不安全）与拒绝停止分支。主循环 `while(!STOP)` 与 UDP 等待前的 `if(STOP) return` 检查不变，退出时正常 mysql_close。

优雅退出路径本就存在（DEBUG 模式一直在用）：空闲时 UDP 接收超时 1 秒、sleep 1 秒，停止在秒级完成。pid 文件锁为 flock，进程退出自动释放。正在判题的 judge_client 子进程由 systemd 按 cgroup 清理，未完成提交保持 result<4，judged 下次启动自动重判，不丢提交。

## 验证方式与结果

重新编译并更新运行实例的 /usr/bin/judged（同时同步 judged.cc 到 /home/judge/src/core/judged/）：

| 场景 | 结果 |
| --- | --- |
| 新二进制 systemctl stop 耗时 | ✓ 6 ms（修复前 90 秒） |
| systemctl start 后服务状态 | ✓ active |
| iptables 规则归一化仍工作 | ✓ 恰好 1 条 |
| 判题回归（提交 C++ A+B） | ✓ AC（solution 1003 result=4） |

注：修复后首次 restart 仍耗时 90 秒，属预期——停止的是尚含拒绝逻辑的旧进程；此后新进程的 stop/start 均为毫秒级。重启后立即查 iptables 曾短暂为 0，是守护进程子进程尚未执行到规则步骤的测量时序问题，1 秒后确认正常。

## 遗留事项

- 无新增遗留。systemd 单元未改动（默认 90 秒超时保留为兜底，正常停止已秒级完成）。
- 仓库构建产物已清理。