# 修复 dev-prune 误删测试点对象文件（Dev 运维脚本缺陷）

- 日期：2026-12-22
- 背景：今日 Dev 做题页全部 500（`read sample N input: object not found`）。排查确认 `make dev-prune` 的 `prune_files` 仅按 `test_sets.storage_key`（archive.zip）与题面图片构建保留清单，未包含 `test_case_manifests` 的 input/output 对象键，执行后所有 `testsets/<id>/cases/*`、`uploads/testsets/<id>/cases/*` 测试点文件被删除，做题页样例读取失败。已用 archive.zip 按 SHA-256 恢复 116 个文件（见 `archive/report/2026-12-22/tag_category_and_editor_hint.md`）。
- 权威参照：`apps/api/cmd/backup-tool` 备份清单正是三类对象——`test_sets.storage_key`、`test_case_manifests` 输入/输出键、`ListStatementImageKeys` 题面图片；prune 的保留清单应与其一致。

## 验收标准

1. `prune()` 的保留清单（keep_keys）包含三类对象键：test_sets.storage_key、test_case_manifests.input_object_key/output_object_key、题面图片；孤儿对象（DB 中已无对应记录）仍被清理。
2. 回归测试：`tests/test_local_env.py` 中 prune 用例覆盖「保留中的 cases 文件幸存、孤儿 cases 文件被清理」，并断言保留清单查询确实读取 `test_case_manifests`。
3. `python3 -m unittest discover -s tests -p test_local_env.py` 全通过。
4. 真实验证：在 Dev 执行 `make dev-prune`，执行后 cases 文件仍在、做题页（含样例）正常加载、E2E 不回归。

## 改动范围

- `scripts/local_env.py`：`prune()` 中 keep_keys 查询 UNION 加入 test_case_manifests 两个对象键列（单次查询，调用序列不变）
- `tests/test_local_env.py`：更新 prune 用例夹具与断言
- 不涉及 Stable；不改变 prune 的既有裁剪语义（提交、用户、孤儿对象、旧缓存）
