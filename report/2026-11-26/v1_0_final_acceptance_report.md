# Modern OJ — V1.0（`v1.0.0`）终审收尾与正式上线验收报告

- 日期：2026-11-26
- 版本：`1.0.0`（Git 标签：`v1.0.0`）
- 关联计划：[v1_0_implementation_plan.md](file:///home/awdec/myoj/ToDoList/2026-11-26/v1_0_implementation_plan.md) · [modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md)
- 发行手册：[RELEASE_V1_0.md](file:///home/awdec/myoj/docs/RELEASE_V1_0.md)
- 阶段报告：[v1_0_r0_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r0_report.md) · [v1_0_r1_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r1_report.md) · [v1_0_r2_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r2_report.md) · [v1_0_r3_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r3_report.md) · [v1_0_r4_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r4_report.md)

---

## 1. 终审收尾发现并闭环的上线阻塞项

在按 V1.0 正式上线标准对全仓代码、生产编排、反向代理、CI 工作流与运维手册进行终审走查时，定位并修复了以下 5 项影响生产部署或 CI 门禁的关键问题：

1. **GitHub Actions CI 生产 Compose 校验与实 Redis 测试门禁补齐**（[ci.yml](file:///home/awdec/myoj/.github/workflows/ci.yml)）：
   - R2 引入分角色必填变量后，`ci.yml` 的 `compose` 任务缺少 `MIGRATOR_DATABASE_URL`、`APP_DATABASE_URL`、`WORKER_DATABASE_URL`，会导致 `docker compose config` 失败；现已补齐全部必填变量，并在 `go` 任务开启 `REQUIRE_REDIS_TESTS: "1"` 与 `TEST_REDIS_URL`，在 CI 中直接针对上游 `redis:7-alpine` 运行 Redis Streams 全生命周期测试。
2. **生产应用节点 Compose 与 API 镜像闭环修复**（[compose.prod.app.yaml](file:///home/awdec/myoj/infra/compose.prod.app.yaml)、[compose.prod.judge.yaml](file:///home/awdec/myoj/infra/compose.prod.judge.yaml)、[Dockerfile.api](file:///home/awdec/myoj/infra/Dockerfile.api)）：
   - 修复生产 `api` 容器连接开启 `--requirepass` 的 `redis` 时未携带 `REDIS_PASSWORD` 的问题（改为 `${APP_REDIS_URL:-redis://:${REDIS_PASSWORD:?...}@redis:6379/0}`）；
   - 为生产 `migrate` 与 `api` 容器补齐 `OBJSTORE_*` 私有对象存储配置与 `AUTH_RATE_IP_PER_MIN`，避免在 `read_only: true` 容器根文件系统下回退写本地 `.data/objstore` 并确保与 `judge-worker` 共享同一 S3/MinIO 桶；
   - 为 `read_only: true` 的 `api` 与 `judge-worker` 增加 `/tmp:rw,noexec,nosuid,nodev` `tmpfs` 挂载，保障超过 8 MiB 的 multipart ZIP 上传临时缓冲不触发只读文件系统报错；
   - `Dockerfile.api` 补齐编译安装 `testset-archive`、`admin-bootstrap`、`backup-tool`（共 5 个运维/运行二进制），且生产 `migrate` 容器入口升级为串联 `/usr/local/bin/migrate && /usr/local/bin/testset-archive`，新库首次上线即可自动完成种子测试包归档。
3. **生产 Nginx 与 API 大体积 ZIP 测试包上传通道修复**（[modern-oj.conf](file:///home/awdec/myoj/infra/nginx/modern-oj.conf)、[admin_problems.go](file:///home/awdec/myoj/apps/api/internal/httpserver/admin_problems.go)）：
   - 修复 Nginx 全局 `client_max_body_size 256k;` 拦截 V0.4 管理端最大 64 MiB 测试集 ZIP 上传（`413 Request Entity Too Large`）的问题：新增精确匹配 `^/api/v1/admin/problems/[0-9]+/testsets$` 的专道配置（`client_max_body_size 66m; proxy_request_buffering off; proxy_read_timeout 90s; proxy_send_timeout 90s;`），其余公开接口继续维持 `256k` 严格限制；
   - `handleUploadAdminProblemTestSet` 通过 `http.NewResponseController(w)` 将单请求读写截止时间延长至 `75s`，避免被 `http.Server` 默认 `20s/30s` 提前中断。
4. **构建脚本、隔离测试与配置回归门禁补齐**（[Makefile](file:///home/awdec/myoj/Makefile)、[v02_e2e_test.go](file:///home/awdec/myoj/tests/v02_e2e_test.go)、[prod_release_config_test.go](file:///home/awdec/myoj/tests/prod_release_config_test.go)）：
   - `Makefile` `build` 目标补齐 `bin/migrate` 与 `bin/backup-tool`；
   - 新增自动化门禁测试 `TestV1ReleaseConfigAndVersionParity`，静态扫描生产 Compose 所有 `${VAR:?...}` 必填项与 `ci.yml` 的完备对应关系、Nginx/Dockerfile 关键安全配置以及 Go / Web / OpenAPI 三端 `1.0.0` 版本号一致性。
5. **契约、运行手册与协作文档统一升版至 `1.0.0`**：
   - 同步更新 [openapi.yaml](file:///home/awdec/myoj/contracts/openapi.yaml)（`version: "1.0.0"`）、[AGENTS.md](file:///home/awdec/myoj/AGENTS.md)、[README.md](file:///home/awdec/myoj/README.md)、[modern_oj_v0_3_to_v1_0_plan.md](file:///home/awdec/myoj/ToDoList/modern_oj_v0_3_to_v1_0_plan.md)、[backup-restore-and-rollback.md](file:///home/awdec/myoj/docs/runbooks/backup-restore-and-rollback.md) 与 [judge-threat-model-and-hardening.md](file:///home/awdec/myoj/docs/runbooks/judge-threat-model-and-hardening.md)。

---

## 2. 终审全链路实测验收矩阵

### 2.1 代码门禁、构建与实库/沙箱测试

| 验收项 | 执行命令 / 范围 | 实测结果 |
|---|---|---|
| 格式、Shell 语法与静态检查 | `gofmt -l`、`bash -n scripts/*.sh`、`go vet ./...` | **通过**（零告警、零未格式化文件） |
| 全量二进制构建 | `api`、`judge-worker`、`migrate`、`admin-bootstrap`、`testset-archive`、`backup-tool` | **6/6 编译通过** |
| OpenAPI 契约与生产配置门禁 | `TestRouterAndResponsesMatchOpenAPIContract` + `TestV1ReleaseConfigAndVersionParity` | **通过**（路由、Schema、TS 生成物与 `1.0.0` 版本完全对齐） |
| Go 全包实库 + Redis + 沙箱测试 | `REQUIRE_DB_TESTS=1 REQUIRE_JUDGE_TESTS=1 REQUIRE_REDIS_TESTS=1 go test -count=1 ./...` | **全部 16 个含测试包 100% 通过**（含三角色最小权限拒绝断言、配额并发咨询锁、CAS 缓存、Redis Streams 全生命周期与沙箱红队测试） |
| Web 前端门禁与三浏览器 E2E + CWV | `make check`（Vitest 16 文件 61 用例，`bundle:budget` 入口 `150.3 KiB` / 最重常规页 `158.5 KiB <= 250 KiB`）+ Chromium/Firefox/WebKit Playwright（见 [v1_0_r4_report.md](file:///home/awdec/myoj/report/2026-11-26/v1_0_r4_report.md)） | **通过**（48 passed / 0 failed；三浏览器 `LCP <= 1268ms`、`INP <= 80ms`、`CLS <= 0.0674`） |

### 2.2 数据库迁移回滚、角色权限与跨介质灾备演练

| 验收项 | 实测过程与指标 | 结论 |
|---|---|---|
| **`v13 -> v3 -> v13` 全量迁移回滚重放** | `TestLiveV02FullEndToEndAndRollbackDrill` 在隔离 Schema 执行 `00001..00013` Up → `DownTo(3)`（逆序回滚 `00013..00004`）→ `Up(13)` 重放 + 8 题 56 测试点私有存储归档 | **通过**（全链路 `48.60s`） |
| **最小权限三角色初始化与隔离** | 实库执行 `bash scripts/init-db-roles.sh` + `migrate -status`（`00001`–`00013` 已应用）；`oj_worker` 读取 `users`/`user_sessions`/`invitation_codes`/`audit_logs` 均返回 SQLSTATE `42501` | **通过** |
| **跨介质 SHA-256 备份恢复与防篡改** | 实时库运行 `backup-tool` 同步 → 空白目录还原 → `manifest.sha256` 校验 → 跨介质 `reconcile`（`LIVE_ROLE_AND_BACKUP_RECONCILE_PASS`），配合宿主机 `make backup-drill` 五步演练（`BACKUP_DRILL_PASS`） | **通过** |

### 2.3 真实沙箱判题、红队隔离、并发与混合负载基准

| 验收项 | 实测指标 | 结论 |
|---|---|---|
| **沙箱红队回归（`verify-sandbox-redteam.py`）** | `cgroup=v2 (memory, pids)`、`seccomp=True`、`fixSymlinkEscape=True`；外网/云元数据/回环 DB 连接全部 `ENETUNREACH`；128MiB 内存炸弹判 `MLE`；fork 炸弹 `procPeak=4`；FD 炸弹止于 `253`；`/etc/shadow` 与 symlink `copyOut` 逃逸全部阻断 | **`SANDBOX_REDTEAM_PASS`** |
| **双语言诊断夹具（`verify-judge.py`）** | C++20 9 组（AC/WA/CE/TLE/MLE/RE/OLE/大二进制/NUL 输出）+ Python 3 7 组 + `float_eps` 5 组（含超差 WA 与 `NaN` 拦截），零隐藏测试点字段泄露 | **21/21 `ALL_VERDICTS_PASS`** |
| **10 并发提交验收（`verify-concurrency.py`）** | 10 个并发客户端在 `SUBMIT_MAX_IN_FLIGHT=3` 与速率限制下自动退避重试，10 个唯一 UUID 全部落库完成且结论为 `AC` | **10/10 `CONCURRENCY_PASS`** |
| **整题重判低优隔离（`verify-rejudge`）** | 314 条历史提交整题重判期间，28 次前台实时提交全部 `AC`，中位延迟 `2.14s`（详见 [RELEASE_V0_5.md](file:///home/awdec/myoj/docs/RELEASE_V0_5.md) §3） | **`REJUDGE_PRIORITY_PASS`** |
| **混合负载 + 实时 SSE 压测（`bench-mixed-api.py`）** | 10 线程并发压测各 1680 次请求：题库列表 `p50=3.95ms / p95=5.76ms`、题目详情 `p50=2.55ms / p95=3.57ms`、判题脉搏 `p50=1.99ms / p95=2.88ms`（均远优于 `< 300ms` 预算）；6 次双语言提交创建 `p95=12.29ms`、SSE 首包 `p95=2.46ms`、端到端 `FINISHED` `p95=605.78ms`（6/6 `AC`） | **`BENCH_MIXED_PASS`** |

---

## 3. 上线签收结论

Modern OJ 第一个正式大版本 **`V1.0.0`（`v1.0.0`）** 的功能范围（D0–D4、E0–E4、F0–F4、G0–G4、H0–H4、R0–R4）、安全红线、性能预算、跨浏览器表现、数据库最小权限、沙箱隔离及跨介质备份恢复流程已全部验证达标，**准予签收上线**。
