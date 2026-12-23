# 腾讯云轻量双机部署：判题机沙箱权限修复与联调落实计划

> 日期：2026-12-23（状态：**双机部署、公网 `8443` 端到端全链路验收、定时联合备份与恢复演练、定时健康巡检、双机重启自恢复实测已全部完成；当前运行备案期临时公网 IP `8443` 自签 HTTPS，仅待域名与 ICP 备案通过后通过 `--web` 切回正式 `80/443`**）
> 目标版本：`v1.0.6`（同版本提交 `c0201f07e6f3fab2b415e20e327bfb877a11eade`）
> 关联文件：`scripts/lighthouse-diagnose.py`、`scripts/lighthouse-start.sh`、`docs/runbooks/tencent_lighthouse.md`

## 1. 当前状态与问题根因

1. **已完成部分**：
   - `oj-app`：WireGuard 私网（`10.77.0.1/30`）、COS 凭据、PostgreSQL 18、Redis 7、三角色最小权限、Goose 迁移（v13）、Stable 59 道题库及对象导入、`admin` 激活与 `api` 服务（`healthz` / `readyz` 正常）均已就绪。
   - `oj-judge`：WireGuard 私网（`10.77.0.2/30`）、COS 只读凭据、`judge-rootfs-init`（`Exited (0)`）、`judge-worker`（`running`）及私有 cgroup v2 可写配置（`/etc/myoj/judge-cgroup.yaml`）均已就绪。
2. **当前阻塞报错**：
   - `--probe-mount` 中临时 AppArmor 策略 + `CAP_SETFCAP` 已越过 `fork/exec /proc/self/exe: operation not permitted` 与 `/` 传播挂载，但在 `init_fs: mount bind[/judge-rootfs/bin:bin:ro]: remount: permission denied` 失败。
   - 内核 AppArmor 拒绝日志：
     `mount exe info=failed flags match flags=ro, nosuid, remount, rbind, rprivate name=/tmp/go-judge.../bin/`
   - **根因**：在 Linux user/mount namespace 内将已 bind 挂载的子目录重新挂载为只读时，`go-judge`（`go-sandbox`）会保留挂载点既有安全标志（如 `nosuid`、`nodev`、`noexec`、`relatime` 等）并携带 `remount, rbind/bind, rprivate` 标志调用 `mount(2)`；原临时策略仅写了 `remount options=(ro,bind)` 与 `remount options=ro`，未能覆盖组合标志及 `maskPath` / `pivot_root` 后续只读重挂载与遮蔽挂载。

## 2. 修复与部署落实步骤

1. **完善最小权限 AppArmor 策略与能力集**：
   - 在保持**非 `privileged`**、禁止改写 `/proc` 与非 cgroup `/sys` 敏感路径、维持无外网 `judge_sandbox` 内部网络的前提下，精确补齐 `go-judge` 沙箱预启动与评测运行所需的挂载规则（覆盖 `/judge-rootfs/**`、`/etc/go-judge/containerPasswd.txt`、`/dev/{null,urandom,zero}`、`tmpfs`、`proc`、`/tmp/go-judge*/**` 及 pivot 后挂载点的只读 `remount` 与 `maskPath` 遮蔽挂载），并通过本机 `apparmor_parser` 语法编译校验。
2. **升级探测与正式持久化修复流程**：
   - 更新 `scripts/lighthouse-diagnose.py` 中的探测策略，并在 `scripts/lighthouse-start.sh` 中增加正式沙箱权限修复/持久化模式（将受控 AppArmor 策略安装至 `/etc/apparmor.d/myoj-go-judge` 并加载到内核，同时通过 Compose 覆盖文件持久化 `cap_add: [SETFCAP]` 与 `security_opt: [apparmor=myoj-go-judge, writable-cgroups=true]`，严禁使用 `--privileged`）。
   - 补齐 `tests/test_lighthouse_diagnose.py` 与 `tests/test_lighthouse_start.sh` 单元测试并在本机通过全部校验。
3. **判题机实机验证与正式服务拉起**：
   - 在 `oj-judge` 先执行 `--probe-mount` 验证断网探测容器 `state running` 且无 AppArmor 拒绝记录。
   - 执行正式修复命令重建 `go-judge`，确认 `bash scripts/lighthouse-start.sh --check` 通过并输出 `JUDGE_CHECK_OK`。
   - 在 `oj-judge` 内部校验 `go-judge` `/config` 安全属性（`cgroupType=2`、`memorySwapLimitEnabled=true`、`seccomp=true`、`fixSymlinkEscape=true`）及 `judge-worker` 连接就绪状态。
4. **应用机备案期临时定向访问、上线前验收与正式切回清单**：
   - [x] **[过渡配置，待切回]** 通过 `bash scripts/lighthouse-start.sh --web-temp` 在 `oj-app` 启用公网 IP 自签 HTTPS 临时访问（仅映射 `8443:443`、不占用 `80`/`443`、`/etc/myoj/certs-temp` 与正式证书目录隔离、临时 Nginx 配置移除 HSTS 并以 `$http_host` 保留 `:8443` 通过 CSRF 校验）。
   - [x] 通过公网 `https://<oj-app>:8443` 完成端到端全链路验收（端口暴露面扫描、SPA/健康检查/`/metrics` `404`、邀请码注册与带端口 CSRF、59 题库与 COS 题面图片鉴权、样例自测、C++20/Python 3 真实提交、SSE 推送、Worker COS 缓存与登出吊销，临时验收数据已清理回基线）。
   - [x] 通过 `scripts/lighthouse-ops.sh` 配置每日联合冷备（`myoj-backup.timer`，保留 7 份）与每 5 分钟双机健康巡检告警（`myoj-monitor.timer`），完成首次 2441 对象全量快照及隔离恢复对账演练（`BACKUP_DRILL_PASS`）。
   - [x] 完成 `oj-judge` 与 `oj-app` 顺序重启自恢复实测（`CLOUD_REBOOT_RECOVERY_PASS`）。
   - [ ] **[域名与备案通过后必做]** 上传正式域名证书至 `/etc/myoj/certs/{fullchain.pem,privkey.pem}` → 运行 `bash scripts/lighthouse-start.sh --web` 自动清理临时配置并切回标准 `80`/`443` + 完整 HSTS → 在腾讯云防火墙删除临时 `8443` 规则并放行 `443`/`80`（并可按需在 `/etc/myoj/alert-webhook.env` 配置外部告警 Webhook 与异地同步 `/var/backups/modern-oj/` 快照）。
   - [x] 同步更新 `docs/runbooks/tencent_lighthouse.md` 与 `report/2026-12-23/` 部署进展报告。
