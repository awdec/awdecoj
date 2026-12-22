# V1.0.6 同版本 Stable 同步验收记录

日期：2026-12-22

## 范围与版本

- 本次将编辑器前缀补全、提示词模板调整、题目页小字移除及用户提供的导航 Logo 同步到本机 Stable `http://127.0.0.1:3000`。
- 根目录 `logo.jpg` 已移入 `apps/web/src/assets/logo.jpg` 并由导航品牌链接引用，不在根目录保留重复文件。
- 部署提交：`c0201f07e6f3fab2b415e20e327bfb877a11eade`。
- 对外版本与 Git 标签均保持 `v1.0.6`；标签仍指向 `15dda406b7b01bc239fd0c117bcb426a93dec3d3`，没有移动、删除或新建标签。
- 未推送远程，未部署生产环境。无关未跟踪文件 `docs/runbooks/tencent_lighthouse.md` 未纳入提交、未修改、未删除。

## 部署前验证

- 最终候选执行 `make dev-check`，退出 0：Python 本机环境测试 **20/20**、Web **28 个文件共 118/118**、Go vet/test/build、OpenAPI 契约及格式检查全部通过。
- 最重常规页为 **157.6 KiB gzip / 250 KiB**，`BUNDLE_BUDGET_OK`。完整日志临时保存在 `/tmp/myoj-dev-check-final.log`，未提交日志。
- Chromium、Firefox、WebKit 执行导航与编辑器定向回归，**42/42 通过（2.2m）**。覆盖 Logo 真实加载、小字不存在、按钮保留、前缀补全、提示词模板、格式化及 `Ctrl+Enter` 真实提交流程。
- 独立只读复审未发现 Blocker、Major 或 Minor 问题。
- 待部署差异不包含 `db/migrations`、`internal/version/version.go`、Web package、OpenAPI、Dockerfile 或生产版本配置测试等冻结路径。

## 同版本部署

执行：

```bash
make stable-deploy VERSION=v1.0.6 REVISION=c0201f07e6f3fab2b415e20e327bfb877a11eade
```

结果：退出 0。命令先备份并校验快照，再切换 Stable 分离工作区、构建 Web/Go 二进制、执行迁移与启动检查。前端构建及 `BUNDLE_BUDGET_OK` 通过；goose 保持版本 **13**，无迁移执行，测试集归档 **0** 个，admin bootstrap 幂等跳过。

- 部署前快照：`/home/awdec/myoj-runtime/stable/backups/1797941540006814664`。
- 独立执行 `sha256sum -c SHA256SUMS`，`db.dump`、`testsets.tar`、`revision` 全部成功；快照 revision 为部署前的 `15dda406b7b01bc239fd0c117bcb426a93dec3d3`。
- 部署日志临时保存在 `/tmp/myoj-stable-deploy-c0201f0.log`，未提交日志或凭据。

## Git 与运行记录

| 检查 | 结果 |
|---|---|
| Stable HEAD | `c0201f07e6f3fab2b415e20e327bfb877a11eade`，干净的分离工作区 |
| 版本标签 | `v1.0.6^{commit}` 仍为 `15dda406b7b01bc239fd0c117bcb426a93dec3d3` |
| `release` | `v1.0.6` |
| `release-revision` | `c0201f07e6f3fab2b415e20e327bfb877a11eade` |
| 健康检查 | 直接 API `:8081` 与 Nginx `:3000` 均返回 `status=ok`、`version=1.0.6` |
| 服务状态 | Stable judge/worker/api/web 均 running，PostgreSQL/Redis healthy；Dev 四个服务亦保持运行 |

## Stable 页面与真实判题验收

验收使用仓库外临时 Node 脚本，通过 Nginx 入口登录并操作 Stable Chromium；脚本只在运行时读取 Stable 管理员口令，不输出口令或 Cookie，结果记录后已删除脚本并销毁浏览器上下文。

| 检查 | 结果 |
|---|---|
| 登录与题库 | admin 登录 HTTP 200，`/api/v1/me` 返回 `username=admin`；题库共 **59** 题 |
| 导航 Logo | 桌面及 390px 移动视口均可见，图片真实加载，`naturalWidth=640`，使用构建后带哈希的 `logo-*.jpg` |
| 编辑器小字 | 「验证代码」「快速提交」均不存在；「运行样例」「提交代码」「代码模板」入口可见 |
| 前缀补全 | 在题目编辑器真实输入 `push`，可见补全菜单包含 `push_back` |
| 快捷真实提交 | 通过编辑器 `Ctrl+Enter` 提交 C++20 A+B 夹具，提交 `e814f4d6-6e1e-4582-891e-2fa45f04ad2d` 为 `FINISHED / AC`，**6/6** 测试点通过，详情 `username=admin`，结果弹窗显示 AC |
| 会话清理 | 登出 HTTP 204；原会话随后访问 `/api/v1/me` 返回 401 |

验收结论：`STABLE_ACCEPTANCE_PASS`。

## 边界

- 仅操作本机 Stable，没有运行 Dev 专用自动化套件、没有使用 Stable 配额豁免，也没有执行 `dev-prune`。
- 没有数据库 migration 或判题链路变更；真实 AC 提交验证了现有沙箱链路仍可用。
- 本文及对应提交只补充验收记录，不改变 Stable 已记录的实际运行提交 `c0201f07e6f3fab2b415e20e327bfb877a11eade`。
