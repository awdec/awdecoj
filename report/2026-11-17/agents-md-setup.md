# 工作报告：创建 AGENTS.md 并加入工作报告约定

日期：2026-11-17

## 任务目标

1. 为项目创建根目录 `AGENTS.md`，为编码代理提供仓库指引。
2. 追加约定：每次工作完成后在 `report/<当天日期>/` 下写入 Markdown 工作报告，当天文件夹不存在时先创建。

## 所做改动

- 新增 `AGENTS.md`：基于 README、docs、部署脚本与源码核查，涵盖项目概述、目录结构、构建与验证方式、部署高风险操作警示、敏感信息规则、代码约定（CSRF、页面模式、判题沙箱安全）与文档同步要求。
- 修改 `AGENTS.md`：新增「工作报告」章节，规定报告路径 `report/YYYY-MM-DD/`、先建日期文件夹、同日多报告不覆盖、报告内容要素。
- 新增本报告 `report/2026-11-17/agents-md-setup.md`。

## 验证方式与结果

- 内容核对：目录结构、makefile 构建命令、`db_info.inc.php.example` 模板、CSRF 检查文件（`check_get_key.php`/`check_post_key.php`）均与仓库实际文件比对确认。
- 本次仅文档改动，无代码变更，无需构建或运行验证。

## 遗留问题 / 后续建议

- 仓库当前不是 git 仓库；若后续初始化 git，建议将 `report/`、真实 `db_info.inc.php`、`data/` 测试数据与上传文件纳入 `.gitignore` 取舍讨论（报告是否入库由维护者决定）。