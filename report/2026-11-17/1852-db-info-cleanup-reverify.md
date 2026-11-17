# db_info 字段清理复核（防误删验证）

## 任务目标

应用户要求，对 1845 号清理报告的全部改动做二次复核，确认没有误删有用字段。

## 复核方法与结果

1. **字段集合精确对比**：以本次会话开始时读取的模板原文重建原始字段清单（99 个），与当前模板提取的字段清单（87 个）排序后 diff。差异**恰好等于 12 个目标字段**（A 类 9 + B 类 3），无任何额外删除、无遗漏。
2. **模板只删未改**：`git diff` 中模板无任何新增/修改行；尾部 `require_once pdo.php / init.php` 完整；`OJ_CSS = 'white.css'` 保留（过程中曾误删、已恢复，现值确认无误）。
3. **被删字段零残留**：12 个字段名在 src/（全部文件类型）、deploy/install/uninstall 脚本、etc/、docs/、README.md 中检索均无引用。
4. **判题端不受影响**：`OJ_OI_MODE` 仅剩 judge.conf 侧的三处（judge.conf:40、judge_client.cc:580、my_func.inc.php:411 硬编码生成），均为判题配置链路，与 db_info 无关；`git status` 确认 judge.conf 与 src/core/ 判题源码本次未改动。
5. **安装脚本安全**：install.sh/deploy.sh/src/install/*.sh 无任何针对被删字段的 sed 写入模式。
6. **blockly 清理完整性**：`openBlockly/loadFromBlockly/using_blockly/blockly_loader/transrun/frmBlockly` 全仓库零残留；submitpage.php 中无 `translate` 调用残留；8 个语言文件 numstat 均为 0 增 2 删，恰为两条 BLOCKLY 词条。
7. **动态引用风险排除**：init.php/pdo.php/header.php 无 `compact/extract/可变变量` 等可能隐式消费配置变量的写法。
8. **语法**：11 个改动文件 `php -l` 全部通过（1845 号报告已验）。

## 更正

1830 号分析报告称模板共"95 个字段"，实际原始字段数为 **99**（当时未精确计数）。清理数量结论不变：99 − 12 = 87。

## 结论

**无误删**。所有删除均严格限定在分析确认的 12 个无用字段及其直接关联代码（init.php 一行赋值、submitpage blockly 代码块、8 个语言文件各 2 条词条）。有效字段（含 OJ_CSS、SMTP、日志、Redis、UDP 等）全部保留。

## 遗留

与 1845 号报告一致：C 类 OJ_SAE 分支、D 类模板补定义待后续立项；部署实例旧配置下次同步时更新。