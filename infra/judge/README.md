# 本地 go-judge（开发测试）

## 安装

先安装宿主机 C++20 编译器（原生 Ubuntu：`sudo apt install build-essential`）。Worker 固定调用
`/usr/bin/g++`，go-judge 的只读 `/usr` 挂载不会自行提供编译器。

```bash
mkdir -p "$HOME/.local/opt/go-judge"
cd "$HOME/.local/opt/go-judge"
curl -fsSLO https://github.com/criyle/go-judge/releases/download/v1.14.1/go-judge_1.14.1_linux_amd64.tar.gz
tar -xzf go-judge_1.14.1_linux_amd64.tar.gz
```

仓库内的 `scripts/run-go-judge.sh` 默认读取 `$HOME/.local/opt/go-judge/go-judge`，也可用
`GO_JUDGE_BIN` 指定路径。运行 `make judge` 启动。

## 安全边界

- 仅监听 `127.0.0.1:5050`；不向局域网或公网暴露。
- 用户代码只进入 go-judge 沙箱；API 与 Worker 不直接执行源码。
- 本配置复用宿主机 `/usr`、`/lib` 等只读挂载与 seccomp/cgroup；**仅适用于本地 Demo**。
- 启动使用 `-no-fallback`，cgroup 不可用时直接失败；Worker 另核验 seccomp、memory/pids controller 与 swap 限制。缓存文件 TTL 为 10 分钟。
- 生产环境必须使用独立 Judge 主机/VM、最小权限、网络隔离，并完成威胁建模与安全评审。
- 不要照搬官方快速开始中的 `--privileged` 作为公开生产方案。

## 当前限制

本地 D3 使用 `infra/judge/mount.yaml` 与 `containerPasswd.txt` 启动。若宿主机缺少某些只读挂载路径
（如 Java/GHC），go-judge 仍可启动；C++20 只需要 `/usr`、`/lib`、`/lib64`、`/tmp` 与 `/w`。
