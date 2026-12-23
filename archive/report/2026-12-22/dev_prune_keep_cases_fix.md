# 修复 dev-prune 误删测试点对象文件

- 日期：2026-12-22
- 计划：`archive/ToDoList/2026-12-22/dev_prune_keep_cases_fix.md`

## 问题

`make dev-prune` 的 `prune_files` 按保留清单（keep_keys）清理对象存储，但清单只包含 `test_sets.storage_key`（archive.zip）与题面图片，遗漏 `test_case_manifests` 的 input/output 对象键，导致所有 `testsets/<id>/cases/*`、`uploads/testsets/<id>/cases/*` 测试点文件被删除，做题页样例读取全部失败（`read sample N input: object not found`，页面 500）。今日 13:59 的一次 prune 曾触发该问题（已用 archive.zip 按 SHA-256 恢复 116 个文件，见 `archive/report/2026-12-22/tag_category_and_editor_hint.md`）。

权威参照：`apps/api/cmd/backup-tool` 的备份清单正是三类对象——test_sets 归档、test_case_manifests 测试点、ListStatementImageKeys 题面图片；prune 保留清单应与其一致。

## 修复

- `scripts/local_env.py` `prune()`：keep_keys 查询改为单次 UNION，加入 `test_case_manifests.input_object_key` 与 `output_object_key`（调用序列不变，孤儿对象仍照常清理）
- `tests/test_local_env.py` prune 用例：新增 cases 夹具（保留测试包的 cases 幸存、孤儿测试包的 cases 被清理），并断言保留清单查询确实读取 `test_case_manifests`

## 验证

- `python3 -m unittest discover -s tests -p test_local_env.py`：18 个测试全部通过
- 回归测试有效性：将脚本改动临时 revert 后，新用例按预期失败（FAILED），恢复后通过——测试确实锁定该缺陷
- 真实执行 `make dev-prune` 两次：
  - 第一次：题目 18→9、P1001 提交 126→99、总提交 145→114、用户 18→1、孤立对象 -36、旧缓存 -8；随后逐一校验剩余 58 条 manifest 的 116 个 cases 文件与 9 个 archive.zip，SHA-256 与字节数全部一致（missing=0, mismatched=0）
  - 第二次：P1001 提交 102→99，孤立对象 -0；116 个 cases 文件再次全量校验通过
- 修复后运行 d4-journey E2E（Chromium）4 个用例全部通过：做题页样例正常加载、真实提交判题正常（Worker 取包链路未受影响）

## 备注

- 仅改动 Dev 运维脚本与测试，不涉及 Stable、API 合约与数据库
- prune 的既有裁剪语义（提交、用户、孤儿对象、旧缓存目录）不变
