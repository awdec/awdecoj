# Modern OJ 在腾讯云轻量双机上的首次部署

适用于 v1.0.6、两台全新 Ubuntu 24.04 LTS x86_64、空库、邀请制训练。本文按上海地域编写。不会带入本机 Stable 的用户、题库或提交。已有线上数据时停止使用首次初始化流程，先按[恢复手册](backup-restore-and-rollback.md)做隔离恢复演练。本文只做过 Compose 静态校验，实际环境需按末尾清单验收。

## 1. 下单与入口

- [活动页](https://cloud.tencent.com/act/pro/lhsale)先看限购和续费，再到[标准购买页](https://buy.cloud.tencent.com/lighthouse?from=lh-doc)比价。两台使用同账号、同地域。选择系统镜像，使用 SSH 密钥。应用机命名 oj-app，判题机命名 oj-judge。均选 Linux 入门型 2 核 4 GB、60 GB SSD、5 Mbps、500 GB/月。若应用机需要更多磁盘空间，可升至通用型 90 GB SSD、6 Mbps、800 GB/月。若优惠仅限一台，4 核 4 GB 3 Mbps 优先分配给判题机。
- 中国内地公开网站先确认个人主体和服务内容满足备案要求。[备案资源要求](https://cloud.tencent.com/document/product/243/18908)规定用于备案的轻量实例包月累计至少 3 个月，备案期间剩余至少 1 个月。建议先买应用机、办备案，联调前再买同地域判题机。若第二台存在限时优惠，先比较总价。
- 在[轻量控制台](https://console.cloud.tencent.com/lighthouse/instance)记录两机内网 IP。防火墙先清理默认放行项，保留当前 SSH 连接，另开窗口确认密钥可用。两机 TCP 22 仅放管理 IP。应用机 443 验收前仅放管理 IP，备案与验收后放开 443 和用于跳转的 80。判题机无需公网业务入站。IPv6 同样检查。
- [DNSPod](https://console.cloud.tencent.com/cns) 添加 oj 的 A 记录指向应用机公网 IP。[证书控制台](https://console.cloud.tencent.com/ssl)用 DNS 验证申请对应域名证书，下载 Nginx 版本。准备完整证书链和私钥，设置续期提醒。
- [COS 控制台](https://console.cloud.tencent.com/cos/bucket)创建上海标准存储、私有读写的桶，保留完整桶名及 APPID 后缀。通过[访问管理](https://console.cloud.tencent.com/cam)分别创建应用与判题凭据，限定到本桶相应对象。应用和归档需要读取、写入，判题只读测试数据。备份另配权限。禁止使用主账号密钥或公开桶。[S3 兼容说明](https://cloud.tencent.com/document/product/436/41284)

## 2. 传输固定版本，准备两台主机

在本地开发仓库执行。先在 SSH 配置中将 oj-app 和 oj-judge 指向两机的管理用户，核对主机指纹。只发 Git 标签内的文件。

```bash
git archive --format=tar.gz -o /tmp/myoj-v1.0.6.tar.gz v1.0.6
for host in oj-app oj-judge; do
  scp /tmp/myoj-v1.0.6.tar.gz "$host:~/"
done
```

在管理电脑的开发仓库执行 `bash scripts/lighthouse-init.sh --install`。脚本先检查两台主机，再通过 Ubuntu 24.04 已配置的软件源安装 docker.io、docker-buildx、docker-compose-v2 和网络工具。两台均输出 INIT_OK 后继续。该脚本只在管理电脑运行，无需存在于 v1.0.6 归档中。以下云端命令在 Bash 中运行，先在登录用户下解包，再进入管理员终端。仅对空目录执行，失败先排查。

```bash
sudo install -d -m 0755 /opt/myoj
sudo tar -xzf ~/myoj-v1.0.6.tar.gz -C /opt/myoj
sudo -i
cd /opt/myoj
umask 077
install -d -m 0700 /etc/myoj
apt-get update
apt-get install -y wireguard curl openssl netcat-openbsd
docker compose version
docker info --format '{{.CgroupVersion}}'
cat /sys/fs/cgroup/cgroup.controllers
```

要求 cgroup v2，控制器含 cpu、memory、pids。构建会从多个镜像仓库和软件源下载依赖。若下载受阻或内存不够，使用可信的同架构构建机按同一份 Compose 和覆盖文件构建，docker save / load 传输镜像，保留项目名和标签，不使用未知来源的判题镜像。

## 3. 加密两机的数据连接

在管理电脑的开发仓库运行以下命令。前提为两个 SSH 别名已核对主机指纹、Ubuntu 用户可非交互 sudo、应用机 2 核和判题机 4 核，eth0 均为腾讯云 10.x 内网地址。脚本不修改云防火墙。

```bash
bash scripts/lighthouse-wg.sh --check
```

核对两机内网地址。在[轻量防火墙](https://cloud.tencent.com/document/product/1207/44577/)中，仅为 oj-app 添加入站允许 UDP 51820，来源为 oj-judge 的内网 IPv4 加 /32，放在对应拒绝规则前。保持 SSH 管理通道，不对公网开放此端口、数据库、Redis 或判题接口。

```bash
bash scripts/lighthouse-wg.sh --apply
```

脚本在两端分别生成 [WireGuard](https://www.wireguard.com/quickstart/) 私钥，只通过 SSH 交换公钥。使用 wg0，应用机 10.77.0.1/30，判题机 10.77.0.2/30。双向 ping 与握手验证成功后启用开机启动，并让应用机 Docker 在 wg0 后启动，不重启 Docker。若验证失败，已生成的文件及已启动的接口保留，核对防火墙和路由后重跑 --apply。已有其他 wg0 配置时停止，不要覆盖。看到 WG_PAIR_OK 后继续。重启后使用以下命令复测。

```bash
bash scripts/lighthouse-wg.sh --verify
```

### 验证 COS 并保存凭据

在管理机的当前开发仓库执行 `python3 scripts/lighthouse-cos.py --bucket 完整桶名含APPID`。需要本机 Go 1.27 和 Python 3、上海私有桶、两机 wg0 已启动。按提示先输入应用再输入判题的 SecretId 和 SecretKey，勿写进命令或发送到聊天。脚本本地编译检查工具，通过 SSH 传输至各自机器临时目录执行。测试覆盖 testsets/、uploads/testsets/、statement-images/ 的应用机读写和匿名拒绝、判题机仅可读前两个目录。每次会写入三个带随机后缀的验证对象，不删除，按输出的精确文件名在 COS 控制台清理即可。若判题机意外有写权限，另检查该文件名追加 .denied 的对象。

两机验证通过后，分别将各自凭据保存为 root 所有的 /etc/myoj/cos.env（0600）。已有文件会复用，不会覆盖。若写入中断，重跑会复用已保存的一侧。看到 COS_PAIR_OK 后再继续。下面的 app.env、judge.env 不要重复设置 OBJSTORE 变量。

### 上线前检查

在管理电脑运行 `bash scripts/lighthouse-preflight.sh`。PREFLIGHT_COLLECTED 仅表示收集完成，逐项检查 SSH、监听地址、COS 配置权限及镜像源响应。另在轻量控制台核对两机入站规则。先保留已有 SSH 会话，验证新的管理来源规则能独立登录后再移除宽泛规则。

保留两机的管理会话和控制台恢复通道。确认 Ubuntu 账号密钥已有备份，执行 `bash scripts/lighthouse-ssh.sh --check`。如要禁用 SSH 密码、交互式认证和 root 直登，执行 `bash scripts/lighthouse-ssh.sh --apply`。脚本逐机新增 00-00-myoj.conf、检查有效配置并重载 ssh.service，以独立公钥连接复核。新配置生效前安排 180 秒临时回退计时器，验证成功即取消。失败时不要重启，保持原会话，等待回退并核对配置。已通过的节点不跟随另一台回退。脚本不会修改云防火墙，云端来源规则需另行管理。

云端镜像源访问失败时，在本地开发电脑运行 `bash scripts/lighthouse-build-check.sh`。仅核对引擎、构建工具、镜像标签、仓库连通性和两个镜像清单。清单通过仍需实际验证构建及传输。

### 云端无法下载镜像时的本地打包

在开发仓库执行 `bash scripts/lighthouse-pack.sh c0201f0` 选择本机已验收的同版本提交，省略提交号则使用原始 v1.0.6 标签。脚本校验提交来源，按 Git 归档构建 linux/amd64 镜像，优先复用已缓存的运行时镜像。Docker 引擎拉取、构建中的依赖下载与 CLI 读取清单是不同步骤。拉取失败时先查引擎代理，不能仅凭 CLI 超时判断标签失效。

PACK_OK 后的目录内包含校验清单、实际提交号、infra 归档、两份镜像包及对应的 Compose 覆盖文件。只需向各节点传输公共文件与本机对应文件，按 SHA256SUMS 核对后解压 infra.tar.gz 到空的 /opt/myoj，使用 docker image load -i 导入对应镜像包。将对应 images.yaml 放在 /etc/myoj，在下文 Compose 函数中追加 `-f /etc/myoj/app.images.yaml` 或 `-f /etc/myoj/judge.images.yaml`（放在 "$@" 之前）。离线流程跳过 build 命令，up 时加 --no-build --pull never。打包本身不连接服务器，未包含运行凭据。

### 通过 SSH 导入离线包

在管理机执行 `python3 scripts/lighthouse-stage.py "$BUNDLE" --upload`，其中 BUNDLE 是 PACK_OK 输出的完整目录。不带 --upload 时只做本地校验。脚本预检两机后分发各自的镜像包及公共配置，校验后导入镜像，不启动容器。导入可能更新同名本地镜像标签，仅针对本项目专用云主机。成功显示 STAGE_PAIR_OK，保留两机各自的 STAGED 路径。失败重跑时会跳过已完成且镜像可用的节点，未完成的节点从远端保留的字节偏移继续传输。SSH 返回 255 时每个阶段最多尝试三次，文件校验失败则清除该文件的分片。每 8 MiB 报告进度，看到 DOCKER_LOAD 表示上传和校验已完成，正在导入。

自动导入后，以下步骤中的 /opt/myoj 工作目录改用各自 STAGED 路径，Compose 覆盖文件使用当前目录的 app.images.yaml 或 judge.images.yaml，无需重复解包和构建。

### 首次自动初始化私网数据服务

仅对首次部署的空环境，在管理机执行 `python3 scripts/lighthouse-data.py "$BUNDLE" --init`。默认不带 --init 时只预检。脚本根据离线包确定发布目录，预检两机，再生成凭据、启动 PostgreSQL 和 Redis、创建数据库角色，并从判题机检查 PostgreSQL 协议握手和 Redis 认证。DATA_PAIR_OK 不代表已创建业务表、导入题库、验证 Worker 数据库登录或启动网站。脚本不会删除卷。失败后可用同一命令重试，检测到已有非托管配置或数据库卷时先核对来源。

应用机 /etc/myoj/bootstrap.json 保存首次初始化凭据，判题机仅接收 Worker 数据库密码与 Redis 密码并独立生成沙箱令牌。配置文件限 root 读取，需妥善加密备份，不输出、不提交。使用自动流程后跳过下面的手工配置生成和 -init-roles 操作，完成题库导入后再单独启动业务服务。

### 首次迁移 Stable 题库

在管理电脑开发仓库执行 `go run ./scripts/lighthousebank`，保持 Stable PostgreSQL 运行。仅适用于 c0201f07e6f3 和数据库版本 13。工具用 oj_app 在 127.0.0.1:5433 的 oj_stable 上读取一致快照，导出题目、历史版本、标签、测试集、清单及旧版测试点。创建者统一映射至新环境预置管理员。只复制被引用的对象，包含历史题面图片。不带用户、密码、提交、会话、邀请码或验题记录。

看到 BANK_EXPORT_OK 后记录路径。压缩包在 ~/.cache/myoj/lighthouse-bank 下，包含明文隐藏数据，禁止分享、提交或放到网站目录。导出后新增的编辑不会自动同步。该步骤不会上传、建表或启动服务。确认 DATA_PAIR_OK 和 BANK_EXPORT_OK 后，再执行以下步骤。迁移期间不要执行下面手工方案的默认种子初始化。


在管理机执行 `python3 scripts/lighthouse-import.py "$BANK" --apply`，BANK 取 BANK_EXPORT_OK 后的完整路径。省略 --apply 只在本机回读校验。该脚本绑定本次上海应用机发布目录 c0201f07e6f3-c7f56c92941d 与指定私有桶。先确认空库，再经 SSH 续传，使用 migrate 容器核对已有对象、写入缺失对象并回读。随后执行 Goose 迁移，在单个事务中替换刚创建的示例题并按表比对。BANK_IMPORT_OK 表示数据已提交，IMPORT_STAGE_CLEAN 表示服务器的临时压缩包和工具已清理。不要重跑默认 migrate 服务或直接启动整套 Compose。

仅上传中断时可重跑同一命令。COS 写入独立于数据库事务，已写入的对象会保留。建表后若报错或结果不明，请先检查目标表和容器状态，禁止删除数据库卷或清空存储桶。此时管理员尚未激活，Web 和 Worker 仍未启动。

### 已导入题库并单独启动 API 后的双机检查

针对本次 c0201f07e6f3 离线发布，在管理机运行 `bash scripts/lighthouse-start.sh --start`。确认 API 版本和数据库就绪后，只在判题机启动 judge-worker 及其依赖，不拉取、构建或重建镜像。检查 rootfs 初始化退出码、Worker 缓存目录、指标和判题容器的端口及特权状态。重复检查用 `--check`。此流程替代下方手工判题机启动步骤。

若 go-judge 重启或缺少 JUDGE_CHECK_OK，运行 `bash scripts/lighthouse-start.sh --diagnose`。该只读命令检查判题机沙箱状态、挂载、控制器、writable-cgroups 配置请求和过滤后的启动日志，并从近期内核日志提取同一 AppArmor 配置的拒绝操作及进程名（可能来自其他容器）。不要转发原始 inspect、Compose 配置或完整日志。修复后用 --check 复核，已激活管理员无需重建。

若诊断出现 `mkdir /sys/fs/cgroup/init: read-only file system`，且 go-judge 正在反复重启或已退出，在管理机运行 `bash scripts/lighthouse-start.sh --repair-cgroup`。该命令要求 Docker 支持 `writable-cgroups=true`，先用断网临时容器检查私有 cgroup v2 子树、控制器和创建目录权限。若探测失败，保持原服务，检查 Docker 报错。禁止挂载整个宿主 cgroup 树或开启 privileged。

探测通过后脚本在判题机写入 `/etc/myoj/judge-cgroup.yaml`，只重建 go-judge，按需启动已有 Worker。后续脚本自动加载此文件，手工调用判题机 Compose 时也需在镜像覆盖文件后追加 `-f /etc/myoj/judge-cgroup.yaml`。若出现新的启动错误，重新执行 `--diagnose`，不要反复重建。成功后运行 `bash scripts/lighthouse-start.sh --check` 复查。

若已创建 containers cgroup，随后出现 `prefork environment failed ... fork/exec /proc/self/exe: operation not permitted`，运行 `bash scripts/lighthouse-start.sh --probe-prefork`。脚本在判题机依次创建两个无网络连接的临时容器，使用原镜像、只读挂载和私有 cgroup，第二次仅临时增加 SETFCAP。每次观察约 5 秒或至进程退出，随后删除临时容器。对比两段 prefork 日志，running 仅表示观察期内进程存活。该命令不修改服务权限，不验证真实判题。

若 SETFCAP 对照组转为 `init_fs: mount /: permission denied` 或只读 bind 重挂载被拦截，可执行 `bash scripts/lighthouse-start.sh --probe-mount`。此命令在判题机通过 apparmor_parser 临时加载随机命名的独立策略（对齐 Ubuntu 24.04 官方沙箱运行时命名策略以显式授权 `userns` 并规避 `apparmor_parser 4.0.1` 对 `MS_NOSUID | MS_PRIVATE` 组合重挂载标志的互斥拆分限制），同时配合 `systempaths=unconfined` 解除外层容器 `/proc` 锁定遮蔽项对内层 `CLONE_NEWUSER` 挂载只读 `proc` 的 `EPERM` 拦截，仅用于断网、只读继承挂载的 SETFCAP 探测容器。正常结束或探测报错时均删除临时容器并卸载临时策略。确认输出 `state running` 且无拒绝记录后，再执行正式持久化修复。

确认 `--probe-mount` 存活后，在管理机运行 `bash scripts/lighthouse-start.sh --repair-sandbox`。脚本先在判题机执行一次断网预启动探针（`SANDBOX_PROBE_OK`），随后安装 root `0600` 的 `/etc/apparmor.d/myoj-go-judge`（启用 `apparmor.service` 开机加载）与 `/etc/myoj/judge-sandbox.yaml`（仅增加 `SETFCAP`、`apparmor=myoj-go-judge` 与 `systempaths=unconfined`，保持 `privileged=false`、私有 cgroup v2 及 `judge_sandbox` 内部断网），重建 `go-judge` 并校验 `judge-worker` 指标与连接就绪，直至输出 `JUDGE_CHECK_OK`。后续手工调用判题机 Compose 时需一并追加 `-f /etc/myoj/judge-cgroup.yaml -f /etc/myoj/judge-sandbox.yaml`。

出现 JUDGE_CHECK_OK 后用 `bash scripts/lighthouse-start.sh --admin` 在本地终端交互激活 admin，不生成邀请码。请保存密码，不要开启 shell 跟踪或录屏。已激活的账号会跳过。待域名 TLS 证书放置到应用机 `/etc/myoj/certs/fullchain.pem` 与 `/etc/myoj/certs/privkey.pem`（`privkey.pem` 权限 `0600`，归属 `root`）后，针对本次离线发布可直接运行 `bash scripts/lighthouse-start.sh --web`，脚本会校验公私钥匹配与有效期，仅以 `--no-build --pull never --no-deps` 拉起 `web`（避免重跑默认 `migrate`；若此前启用了备案期临时 8443 配置，会自动清理临时文件并重建切回标准 80/443 与完整 HSTS），并自动验证 `nginx -t`、HTTPS `/api/v1/healthz`、`/api/v1/readyz` 与 `/metrics` 返回 `404`（输出 `WEB_CHECK_OK`）。以上检查不能替代开放前的真实提交验收。

#### 备案期临时公网 IP 定向访问（过渡配置，待域名备案通过后切回）

> **当前过渡状态标注**：域名与 ICP 备案审核期间，为支持少量定向人员通过公网 IP 访问且不占用/不开放公网 `80`/`443`、不削弱 `APP_ENV=production` 与 `COOKIE_SECURE=true` 安全红线，提供了临时自签 HTTPS 高端口模式（`8443`）。**备案与域名证书就位后必须切回标准 `--web` 模式并收回 `8443` 防火墙规则。**

- 启用：`bash scripts/lighthouse-start.sh --web-temp`。脚本自动从本机 SSH 配置读取 `oj-app` 公网 IPv4（不写入仓库或报告），在应用机生成独立的 30 天自签证书 `/etc/myoj/certs-temp/{fullchain.pem,privkey.pem}`、去掉 `listen 80` 与 `Strict-Transport-Security`（防止自签证书触发浏览器 HSTS 锁死）并改用 `Host $http_host`（保留 `:8443` 以通过 API CSRF `Origin` 校验）的 `/etc/myoj/nginx-temp.conf`，以及使用 `!override` 仅映射 `8443:443` 的 `/etc/myoj/web-temp.yaml`；拉起 `web` 后自动验证 `nginx -t`、`healthz`/`readyz` `200`、`/metrics` `404`、无 HSTS 头及带端口 CSRF 校验通过（输出 `WEB_TEMP_OK`）。
- 防火墙配合：在腾讯云轻量控制台仅对定向来源 IP 放行 `oj-app` 的 TCP `8443`；公网 `80`/`443` 在备案完成前保持关闭。定向访问地址为 `https://<oj-app公网IP>:8443`，首次访问在浏览器确认信任自签证书后即可正常登录、提交与接收 SSE。
- 停用或切回正式域名：
  - 提前关闭临时入口：`bash scripts/lighthouse-start.sh --web-temp-down`（停止并移除 `web` 容器及 `/etc/myoj/{web-temp.yaml,nginx-temp.conf,certs-temp}`，不影响 `api`/`postgres`/`redis` 与判题机），并在云防火墙删除 `8443` 规则。
  - 域名与备案通过后直接切回：将正式域名证书放到 `/etc/myoj/certs/{fullchain.pem,privkey.pem}`，运行 `bash scripts/lighthouse-start.sh --web` 自动清除全部临时文件并切回标准 `80/443` + 完整 HSTS，随后在云防火墙移除 `8443` 规则并按第 6 节放行 `443`/`80`。

## 4. 配置应用机

将证书链和私钥安全放到应用机 /etc/myoj/certs/fullchain.pem 和 /etc/myoj/certs/privkey.pem。私钥权限 600。不要将任何密钥放入 Docker 构建目录。用密码管理器为每个不同用途生成独立的 32 字节随机值，建议编码为 64 位十六进制字符串，避免连接 URL 转义问题。同一占位符须填相同值。

应用机 /etc/myoj/app.env 内容如下。

```dotenv
POSTGRES_USER=postgres
POSTGRES_DB=modern_oj
POSTGRES_PASSWORD=<库管理员密码>
REDIS_PASSWORD=<缓存密码>
INTERNAL_BIND_IP=10.77.0.1
TLS_CERT_DIR=/etc/myoj/certs
MIGRATOR_DATABASE_URL=postgres://oj_migrator:<迁移密码>@postgres:5432/modern_oj?sslmode=disable
APP_DATABASE_URL=postgres://oj_app:<应用密码>@postgres:5432/modern_oj?sslmode=disable
```

应用机 /etc/myoj/init.env 仅用于空库首次创建角色。务必核对与两机连接串中的密码一致。

```dotenv
ADMIN_DATABASE_URL=postgres://postgres:<库管理员密码>@postgres:5432/modern_oj?sslmode=disable
OJ_MIGRATOR_PASSWORD=<迁移密码>
OJ_APP_PASSWORD=<应用密码>
OJ_WORKER_PASSWORD=<判题数据库密码>
```

应用机 /etc/myoj/cloud.yaml 用来补充网络。[Compose 内部网络](https://docs.docker.com/reference/compose-file/networks/)默认隔离外部连接，原配置仅为 API 和 migrate 接入内部网络，访问 COS 需要出口。以下为两者增加独立出口，数据库与 Redis 增加用于端口发布的普通桥接网络，端口仍仅绑定隧道地址。普通桥接网络本身不限制出站目的地址，严格管控时另配出口策略。不能只依赖 UFW，参考 [Docker 防火墙说明](https://docs.docker.com/engine/network/packet-filtering-firewalls/)。

```yaml
services:
  api:
    networks: [cos_access]
  migrate:
    networks: [cos_access]
  postgres:
    networks: [data_bridge]
  redis:
    networks: [data_bridge]
networks:
  cos_access: {}
  data_bridge: {}
```

每次重新登录需重新定义下面的函数。先启动空库，再用管理员连接初始化角色，随后以迁移角色建表和归档。逐条执行，任一步报错立即停止。不要把渲染后的完整配置贴到日志或聊天里。

```bash
cd /opt/myoj
chmod 600 /etc/myoj/{app.env,init.env,cloud.yaml}
ojapp() {
  docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/app.env -f infra/compose.prod.app.yaml -f /etc/myoj/cloud.yaml "$@"
}
ojapp config -q
ojapp build migrate
ojapp build api
ojapp build web
ojapp up -d --wait postgres redis
ojapp run --rm --no-deps --env-from-file /etc/myoj/init.env --entrypoint /usr/local/bin/migrate migrate -init-roles
ojapp up -d web
ojapp ps -a
```

检查 migrate 以 0 退出、api 和 web 持续运行，数据库和 Redis 仅显示 10.77.0.1 绑定。初始化成功后把 init.env 中的密码安全托管并移除临时文件。若 Compose 不支持 --env-from-file，从原安装源更新 Compose 插件后再继续，避免混装 Docker CE 与 Ubuntu 软件包。管理员激活采用交互输入，避免将密码写入命令历史。

```bash
read -rsp '输入独立的管理员强密码 ' OJ_ADMIN_PASSWORD
export OJ_ADMIN_PASSWORD
ojapp exec -T -e OJ_ADMIN_PASSWORD api /usr/local/bin/admin-bootstrap -if-pending -invites=0
unset OJ_ADMIN_PASSWORD
```

## 5. 配置判题机

判题机 /etc/myoj/judge.env 如下。只交付 Worker 所需权限。不要把 app.env 或 init.env 传到判题机。

```dotenv
WORKER_ID=judge-shanghai-01
WORKER_DATABASE_URL=postgres://oj_worker:<判题数据库密码>@10.77.0.1:5432/modern_oj?sslmode=disable
REDIS_URL=redis://:<缓存密码>@10.77.0.1:6379/0
JUDGE_TOKEN=<独立随机令牌>
```

先确认隧道端口可达，再启动一个 Worker。

```bash
cd /opt/myoj
chmod 600 /etc/myoj/judge.env
nc -zvw3 10.77.0.1 5432
nc -zvw3 10.77.0.1 6379
ojjudge() {
  docker compose --env-file /etc/myoj/cos.env --env-file /etc/myoj/judge.env -f infra/compose.prod.judge.yaml "$@"
}
ojjudge config -q
ojjudge build judge-rootfs-init
ojjudge build judge-worker
ojjudge up -d
ojjudge ps -a
```

judge-rootfs-init 应以 0 退出。go-judge 和 judge-worker 应持续运行。5050 不映射到宿主机。若沙箱无法启动，按[加固手册](judge-threat-model-and-hardening.md)检查 cgroup、只读挂载、内核与安全策略，严禁改用 privileged、移除 no-fallback 或直接运行用户代码。

## 6. 开放前验收与维护

1. 从允许的管理客户端访问实际域名。检查 HTTPS 证书、/api/v1/healthz 和 /api/v1/readyz 均返回 200，/metrics 返回 404。检查两机公网均无法连接 5050、5432、6379、8080、9090、9091。检查重启后隧道、端口绑定和服务恢复。
2. 对相同版本在 Dev 完成真实判题、并发和沙箱测试。不要将 Dev 自动化脚本或凭据指向云端或 Stable。在云端邀请开放前按加固手册独立核验沙箱隔离、资源限制和安全评审。用管理员创建受控验收账号，手动验证登录、邀请码、上传私有测试包及题面图片、标程验题、样例、C++ 和 Python 正式提交、错误答案及 SSE 更新。确认 Worker 首次能从 COS 下载，匿名请求不能读取私有对象。
3. 记录提交到开始执行的等待时间、执行耗时、CPU、内存及磁盘。先用一个 Worker。等待时间持续上升且 CPU 饱和时优先升判题机。校园网共享 IP 触发 429 时先核对限流和 Nginx 的客户端地址传递，不关闭限流。
4. 上线前按[联合备份与恢复](backup-restore-and-rollback.md)配置 PostgreSQL 与对象存储的每日定时备份与健康巡检。针对本次离线发布，可在管理机直接执行：
   - `bash scripts/lighthouse-ops.sh --install-backup`：在应用机安装每日 `03:15`（本地时间）运行的 `myoj-backup.timer`（`/var/backups/modern-oj/` 权限 `0700`，保留最近 7 份跨介质 SHA-256 联合快照，后续可定期将最新快照加密同步至异地）。
   - `bash scripts/lighthouse-ops.sh --backup-now` 与 `bash scripts/lighthouse-ops.sh --backup-drill`：立即生成联合快照，并在独立临时库 `modern_oj_restore_drill` 与临时目录中完成空库还原、跨介质 SHA-256 与 13 表行数对账及篡改拒绝演练（`BACKUP_DRILL_PASS`），不触碰生产库或 COS。
   - `bash scripts/lighthouse-ops.sh --install-monitor` 与 `bash scripts/lighthouse-ops.sh --check-health`：在双机安装每 5 分钟运行的 `myoj-monitor.timer`，巡检磁盘占比、WireGuard 隧道、容器与 AppArmor 状态、API/Worker 内部队列与租约指标、TLS 证书剩余有效期（`< 14 天` 告警）及最近备份时效（`> 36 小时` 告警），写入系统日志并支持通过 `/etc/myoj/alert-webhook.env`（设置 `ALERT_WEBHOOK_URL`）推送外部告警。
   - 续证后执行 `ojapp exec -T web nginx -t` 和 `ojapp exec -T web nginx -s reload`。
5. 全部通过才开放公网网站和发放邀请码。出现异常先收回公网访问并保留数据库、卷和备份，避免 down -v 或自动降级数据库。

## 备案期双机从 1.0.6 升级到 1.1.0

仅用于现有托管 8443 环境。管理机运行 `bash scripts/test_lighthouse_release.sh`，发布授权后执行 `bash scripts/lighthouse-release.sh --apply`。本机须能访问 Docker、双机 SSH 和镜像源。构建只使用 v1.1.0 标签。上传期间服务保持运行。联合备份通过后暂停 Web，等待任务结束，再保存一份 PostgreSQL 快照并迁移。迁移阶段开始后失败会保留现场，Web 可能持续停服。排除错误后用同一命令重试，禁止自动降级或重新初始化题库。额外的 pre-v110 快照不在每日轮换范围内。

成功标志为 `RELEASE_OK v1.1.0`。该标志覆盖双机容器、内部探针和应用机回环 HTTPS，不含外网访问及真实用户提交。发布包路径记录在 `${XDG_CACHE_HOME:-$HOME/.cache}/myoj/lighthouse/v110.bundle`。后续使用包内 start.sh --check、ops.sh --check-health，原启动脚本仍绑定旧版本。
