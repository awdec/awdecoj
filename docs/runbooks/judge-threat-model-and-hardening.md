# go-judge 生产威胁模型与原生 Ubuntu 加固清单（V0.2）

> 适用范围：Modern OJ V0.2 受控公测 / 小团队内测生产环境（原生 Ubuntu 24.04 LTS）
> 关联配置：[`infra/compose.prod.app.yaml`](../../infra/compose.prod.app.yaml) · [`infra/compose.prod.judge.yaml`](../../infra/compose.prod.judge.yaml) · [`infra/judge/mount.prod.yaml`](../../infra/judge/mount.prod.yaml)

## 1. 核心架构隔离原则

1. **物理 / 虚拟化双节点分离**：
   - **应用节点（App Node）**：部署 Nginx（TLS 1.2/1.3）、Go API、PostgreSQL 18、Redis 7。API 容器以只读根文件系统 + 非特权 UID `65532` 运行，**不含编译器、不含源码执行能力、不持有沙箱网络路由**。
   - **判题节点（Judge Node）**：独立 Linux VM / 主机，仅运行 `judge-worker` 与 `go-judge`。
2. **绝不使用 `--privileged`**：`go-judge` 生产配置采用 `cap_drop: [ALL]` 后仅按需授予 `SYS_ADMIN`、`SETUID`、`SETGID`、`SYS_CHROOT`、`KILL` 与私有 cgroup v2 命名空间。
3. **固化工具链根文件系统**：通过 [`Dockerfile.judge-rootfs`](../../infra/judge/Dockerfile.judge-rootfs) 构建只读 `/judge-rootfs` 卷挂载至沙箱，彻底消除对宿主机 `/usr`、`/etc` 的耦合。

## 2. 威胁矩阵与缓解控制

| 威胁类别 | 攻击向量示例 | 生产缓解控制 | 验证方式 |
|---|---|---|---|
| **API 远程命令执行** | 构造恶意源码参数诱导 API 执行 shell | API 进程无任何 `os/exec` 调用；只做长度/JSON 校验并写入 PostgreSQL | `grep -rn "os/exec" apps/api` 为空 |
| **沙箱内核/进程逃逸** | Fork 炸弹、危险系统调用、提权尝试 | `-no-fallback` 强制启用 cgroup v2（`pids` ≤ 64/32）与 seccomp；Worker 启动时调用 `/config` 强校验 `Seccomp`、`memory`/`pids` controller 与 `MemorySwapLimitEnabled` | Worker 启动自检 + `re.cpp` / `re.py` |
| **内存与 Swap 耗尽** | 分配数百 MiB 堆内存或触发 Swap 抖动 | cgroup v2 `memory.max` + `memory.swap.max` 严格限制在题目 `memory_limit_mb`（编译阶段 512 MiB） | `mle.cpp` / `mle.py` 稳定返回 `MLE` |
| **输出炸弹与 JSON 膨胀** | 无限打印标准输出或百万级 `\0` 字节 | 单测试点 Collector `Max = 16 MiB`，超限立即终止并判定 `OLE`；Worker HTTP 解码上限预留 6 倍 `\u00xx` 转义预算；编译日志截断至 16 KiB | `ole.cpp`、`ole.py`、`nul-output.cpp` |
| **编译期敏感文件读取** | `#include "/etc/shadow"` 或读取宿主私钥 | 沙箱仅只读挂载固化 `/judge-rootfs/{bin,usr,lib,lib64}` 与伪造 `containerPasswd.txt`；宿主机 `/etc/shadow`、`/home`、Docker Socket 均未挂载；`/proc/kcore`、`/proc/keys` 被 `maskPath` 遮蔽 | 编译包含敏感路径的诊断代码返回文件不存在 |
| **沙箱内网横向探测 / SSRF** | 用户代码发起外网连接或请求云元数据 `169.254.169.254` | `go-judge` 每次执行位于独立 network namespace（无网卡出站），且容器本身仅接入 `internal: true` 的 `judge_sandbox` 网络 | 用户代码 `socket.connect` 立即返回 `ENETUNREACH` / `EACCES` |
| **隐藏测试点数据泄露** | 通过公开 API、SSE 或测试点明细窃取隐藏用例 | `submission_test_results` 表物理无输入输出文本列；`sample_runs` 仅查询 `WHERE is_sample = TRUE`；编译日志经路径脱敏与控制字符清洗 | `contract_test.go` 与 `api_test.go` 字段白名单断言 |
| **未授权访问 go-judge** | 局域网扫描 `5050` 端口直接投递命令 | `go-judge` 不映射宿主机公网端口，且启用 `-auth-token=${JUDGE_TOKEN}` Bearer 鉴权 | 未携带 Token 请求 `/version` 返回 `401` |

## 3. 原生 Ubuntu 24.04 上线前安全核查清单

在独立 Judge 主机启动前逐项确认：

- [ ] `stat -fc %T /sys/fs/cgroup/` 输出为 `cgroup2fs`
- [ ] `/sys/fs/cgroup/cgroup.controllers` 包含 `cpu memory pids`
- [ ] GRUB 已开启 Swap 记账（若内核默认未开则设置 `swapaccount=1`），Worker 启动日志无 `memory swap limit is unavailable` 报错
- [ ] `ss -tlnp` 确认宿主机 `0.0.0.0` 公网网卡未监听 `5050`、`5432`、`6379`、`9090`、`9091`
- [ ] `JUDGE_TOKEN`、`POSTGRES_PASSWORD`、`REDIS_PASSWORD` 均使用 ≥ 32 字节高熵随机密钥且未提交 Git
- [ ] Nginx 已配置有效 TLS 证书，访问 `https://<domain>/metrics` 返回 `404`
- [ ] 运行 `make verify-judge` 全部 C++20 / Python 3 夹具（含 `OLE`、大二进制、`NUL` 输出）16/16 通过
