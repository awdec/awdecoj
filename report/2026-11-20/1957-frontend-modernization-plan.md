# 前端现代化重构方案工作报告

## 任务目标

为现有 HUSTOJ-lite 前台制定一套完整、可渐进落地的现代化重构方案。方案需覆盖技术选型、目录与组件架构、状态管理、关键页面重构、动效和过渡设计、性能与可访问性、迁移步骤、风险点、交付物清单与验收标准，并与现有 PHP 单体架构、权限/CSRF、比赛封榜、判题轮询和第三方资源约束保持一致。

## 所做改动

1. 只读梳理现有前台实现：
   - 公共布局：`src/web/theme/header.php`、`footer.php`、`css.php`、`js.php`。
   - 关键页面模板：`theme/index.php`、`theme/problem/`、`theme/submission/`、`theme/contest/`、`theme/user/`。
   - 页面与接口入口：`src/web/pages/`、`src/web/api/`。
   - 现状文档：`docs/frontend-deps.md`、`docs/technology-architecture.md`、`docs/web-php-files.md`、`docs/migration/legacy-redirects.conf`、`README.md`。
2. 新增完整方案文档：`docs/frontend-modernization-plan.md`（663 行，17 个一级章节）。
   - 推荐“PHP 服务端壳 + Vue 3/TypeScript/Vite 岛屿 + `/api/v1` JSON 适配层 + 页面级灰度/回滚”的混合架构，而非一次性全站 SPA。
   - 覆盖技术栈、目录结构、组件分层、DTO 与状态归属、批量判题轮询、设计令牌、动效矩阵、六类关键页面、性能预算、WCAG 2.2 AA、测试与安全、Phase 0–5 迁移、风险表、交付物及验收清单。
   - 纳入源码探索补充约束：`?spa` 不是 SPA、`api/service.php` 当前禁用、会话保活 iframe、一次性 CSRF token、PHP 页面输出缓存、旧根路径 301、后台仍可能依赖前台主题样式、`dark.css` 反色实现不可沿用、提交页草稿键兼容。
   - 调整迁移顺序：状态 DTO 先作为 Phase 1 技术样板；提交工作区移到 Phase 4 最后灰度，避免最复杂页面与基础设施同时变更。
3. 更新 `README.md` 的“相关文档”列表，加入前端重构方案链接。

## 验证方式与结果

- 使用文档结构检索核对 `docs/frontend-modernization-plan.md`：章节编号连续，包含技术选型、组件架构、状态管理、六类关键页面、动效、性能、可访问性、迁移、风险、交付物和验收标准；共 663 行。
- 检查 `README.md` 新增链接目标为 `docs/frontend-modernization-plan.md`，文件实际存在。
- 本轮仅新增/修改 Markdown 文档，未修改 PHP、判题核心、数据库、第三方资源或运行时配置；因此没有 PHP 语法检查、构建或浏览器运行回归项。
- 没有执行部署脚本、生产实例变更或破坏性操作。

## 遗留问题与后续建议

- 当前成果是评审用方案，不代表已冻结技术版本或已完成实现；下一步应进入 Phase 0，固化回归基线、测试数据、浏览器矩阵、性能预算、权限矩阵和 `/api/v1` OpenAPI。
- 方案中的 Vue、TanStack Query、Pinia、测试工具等依赖应在实施前结合团队维护能力和部署环境确认并锁定版本。
- 真正上线前需建立开发实例上的视觉回归、端到端、权限、XSS/CSRF、旧 URL 301 和性能回归；提交/判题链路必须在比赛中无预案切换前完成灰度演练。
- 实施阶段如改变目录、部署资源或技术架构，应同步更新 `docs/technology-architecture.md`、`docs/web-php-files.md`、`docs/frontend-deps.md` 与部署文档，并补充构建产物和 npm 依赖的安全维护规则。
