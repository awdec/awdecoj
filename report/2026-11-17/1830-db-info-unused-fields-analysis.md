# db_info.inc.php 无用字段只读分析

## 任务目标

审计 `src/web/include/db_info.inc.php.example` 中全部 95 个配置字段，找出在代码中无实际作用的字段。仅只读分析，未修改任何代码。

## 方法

1. 提取模板中全部 `static $XXX` 变量名。
2. 对每个变量在 `src/`（php/js/cc/h/sh/sql）及 `deploy.sh`、`install.sh`、`uninstall*.sh`、`etc/` 中全量检索引用（排除模板自身）。
3. 对零引用与单文件引用项逐一核实消费点上下文，并验证相关资源/模块是否存在（CSS 文件、登录模块、Blockly 资源、markdown 库、logger、online、recent-contest 等）。

## 结论

### A. 完全无引用（9 个，可安全删除）

| 字段 | 说明 |
|---|---|
| `$OJ_HOME` | 无任何读取 |
| `$OJ_DICT` | 在线翻译功能已不存在 |
| `$OJ_DL_1ST_WA_ONLY` | 无任何读取（下载控制实际无消费点，见 B 类 OJ_DOWNLOAD） |
| `$OJ_CONTEST_RANK_FIX_HEADER` | 榜单固定表头功能未实现 |
| `$OJ_OFFLINE_ZIP_CCF_DIRNAME` | 离线比赛导入功能已移除（admin/contest/ 仅存 add/list） |
| `$OJ_ON_SITE_TEAM_TOTAL` | 无任何读取 |
| `$OJ_OPENID_PWD` | OpenID 登录模块已移除（include/ 无 login-openid.php） |
| `$OJ_SHOW_METAL` | 榜单无任何 medal/metal 逻辑 |
| `$SAE_STORAGE_ROOT` | 无任何读取（SAE 存储根地址） |

### B. 有引用但实际无效（3 个）

- **`$OJ_OI_MODE`**：PHP 侧从不读取该变量。判题端 `judge_client.cc:580` 读的是 `judge.conf` 中的 `OJ_OI_MODE`；`my_func.inc.php:411` 生成 farm 配置时也是硬编码 `OJ_OI_MODE=1`。db_info 中此字段无效（judge.conf 中的同名项仍有效，勿混淆）。
- **`$OJ_DOWNLOAD`**：只写不读。仅 `init.php:115`（OJ_FRIENDLY_LEVEL=8 分支）赋值 true，全仓库无任何读取点。
- **`$OJ_BLOCKLY`**：`theme/submission/submitpage.php:194` 有消费点，但 `src/web/blockly/` 资源目录不存在，开启后 iframe 指向 `blockly/demos/code/index.html` 会 404。功能已残缺，字段连同 submitpage 中相关代码可一并清理。

### C. 遗留平台分支（有引用，属可选清理）

- **`$OJ_SAE`**：仍被 `pdo.php`、`memcache.php`、`setmsg.php`、`js.php`、`api/submit.php`、`include/problem.php` 等约 9 处引用，但均为新浪云（SAE）`saestor://` 分支，平台早已停用，默认 false 永不触发。删字段需同步清理这些分支（与 1527 号报告中 msg.txt 结论一致）。

### D. 反向问题：代码引用但模板未定义（供参考）

- `$OJ_REDISAUTH`：header.php / api/submit.php / rejudge.php 引用，模板未定义（isset 保护，行为正常但配置不完整）。
- `$OJ_ON_SITE_CONTEST_ID`、`$OJ_EXAM_CONTEST_ID`：init.php:140 与 header.php 引用，模板未定义。

### 其余字段均有效

DB_*、SMTP_*（email.class.php 被 user_df_change/privilege_add 及注册激活流程使用）、OJ_MEMCACHE/MEMSERVER/MEMPORT、OJ_REDIS*、OJ_UDP*（含 JUDGE_HUB_PATH）、OJ_CSS（white.css 存在）、OJ_LOGIN_MOD（hustoj/ldap/moodle/discuz 模块均在）、OJ_MARKDOWN（两库均在）、OJ_LOG_*（logger.php 存在且 init.php 无条件实例化）、OJ_ONLINE（online.php 存在）、OJ_RECENT_CONTEST（recent-contest.php 存在）、OJ_AINO（实为复制干扰 JS，非已移除的 AI 功能）、OJ_VCODE、OJ_SUOJIN、OJ_ENCODE_SUBMIT（base64.php 存在）等，均有真实消费点。

## 验证方式与结果

- 全量 grep 计数 + 逐项上下文核实 + 资源文件存在性检查，均为只读操作。
- 未运行部署/判题操作，未修改任何源码。

## 后续建议

1. 若批准清理：先删 A 类 9 字段；B 类中 OJ_OI_MODE、OJ_DOWNLOAD 直接删，OJ_BLOCKLY 需连带 submitpage.php 的 blockly 代码块；C 类 OJ_SAE 建议单独立项（涉及 6+ 文件分支）。
2. 同步在模板中补定义 D 类字段（或明确注释其可选性），并更新 docs/web-php-files.md 相关说明。
3. 注意 install.sh/deploy.sh 未引用任何 A/B 类字段，删除不影响部署脚本。