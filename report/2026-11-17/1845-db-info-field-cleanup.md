# db_info.inc.php 无用字段清理（A → B）

## 任务目标

按 1830 号分析报告结论，经用户批准后执行 A 类（完全无引用）→ B 类（有引用但无效）字段清理。C 类（OJ_SAE 遗留分支）与 D 类（模板补定义）不在本次范围。

## 所做改动

### A 类：模板删除 9 个无引用字段

`src/web/include/db_info.inc.php.example`：
`OJ_HOME`、`OJ_DICT`、`OJ_DL_1ST_WA_ONLY`、`OJ_CONTEST_RANK_FIX_HEADER`、`OJ_OFFLINE_ZIP_CCF_DIRNAME`、`OJ_ON_SITE_TEAM_TOTAL`、`OJ_OPENID_PWD`、`OJ_SHOW_METAL`、`SAE_STORAGE_ROOT`。

### B 类：模板删除 3 个无效字段 + 关联代码

- 模板删除 `OJ_OI_MODE`（判题端读 judge.conf 同名项，PHP 侧从不读此变量）、`OJ_DOWNLOAD`（只写不读）、`OJ_BLOCKLY`（资源目录已不存在）。
- `src/web/include/init.php`：删除 OJ_FRIENDLY_LEVEL switch 中 case 8 的 `$OJ_DOWNLOAD=true;` 赋值，保留 case 8 空 fall-through，级别语义不变。
- `src/web/theme/submission/submitpage.php`：删除 blockly UI 块（按钮/容器）、`using_blockly` 变量、`do_submit()` 中的 `if(using_blockly) translate();`、`openBlockly()/translate()/loadFromBlockly()` 三个函数。
- 8 个语言文件（cn/cnt/en/fa/ko/ru/th/ug）：删除 `$MSG_BLOCKLY_OPEN`、`$MSG_BLOCKLY_TEST` 词条。

### 过程插曲

编辑模板时一度误删有效字段 `OJ_CSS`，同轮立即恢复，最终 diff 确认 `OJ_CSS` 保留。

## 验证方式与结果

- 11 个改动文件全部 `php -l` 通过。
- 全仓库（src/ + deploy/install/uninstall 脚本）grep 确认 12 个被删字段及 blockly 相关符号零残留。
- `git diff` 复核：模板共删 13 行 = 本次 12 字段 + 前次会话已删的 `OJ_INDEX_NEWS_TITLE`（已核实全仓库无引用，安全）；init.php/submitpage.php diff 中其余差异为前次会话未提交的路由改动，非本次引入。
- docs/ 与 README.md 无被删字段及 blockly 提及，无需同步。
- 未在部署实例上手工验证页面（提交页 blockly 开关默认 false，删除的代码路径原本不可达，风险极低）。

## 遗留问题与后续建议

1. 部署实例的 `db_info.inc.php` 仍含旧字段，多余变量无读取点、不影响运行；下次同步代码时可一并更新。
2. C 类 `OJ_SAE` 及约 9 处 `saestor://` 死分支建议单独立项清理。
3. D 类：模板可补定义 `OJ_REDISAUTH`、`OJ_ON_SITE_CONTEST_ID`、`OJ_EXAM_CONTEST_ID`（代码有 isset 保护，当前不报错）。
4. 本次改动与前次会话未提交改动混在同一工作区，提交时注意区分。