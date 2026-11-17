# 修复 language=25 提交边界漏洞 + 界面语言精简为 cn/en

## 任务目标

1. 修复此前 ON HOLD 的边界漏洞：`api/submit.php` 允许 language=25（UnknownLanguage）乃至 26 绕过掩码提交。
2. 8 种界面语言仅保留简体中文（cn）与英语（en）。

## 所做改动

### 边界修复

- `src/web/api/submit.php:165`：`$language > count($language_name)`（26，放行 25/26）改为 `$language >= count($language_ext)`（25，有效 0–24）；越界仍按既有逻辑重置为 0。language=25 无对应扩展名，本就不应可提交。
- `src/web/pages/submission/status.php:160`：状态页语言过滤同类 off-by-one（`> count($language_ext)`）一并改为 `>=`，越界置 -1（忽略过滤）。

### 语言精简

- 删除 `src/web/lang/{cnt,fa,ko,ru,th,ug}.php`（仓库 + 实例，实例删除经 pkexec rm 逐路径执行）。
- `src/web/include/init.php`：cookie/GET/Accept-Language 三处白名单由 `cn,ug,en,fa,ko,th` 收为 `cn,en`（Accept-Language 映射 `zh,en`）；**会话分支新增 in_array 校验**，旧会话残留的 ug/fa/ko/th 值不再被信任，回退默认 cn，避免 require 已删文件致致命错误。
- `src/web/api/setlang.php`：切换接口白名单同步收为 `cn,en`。
- `src/web/lang/en.php`：补 `MSG_HELP_USER_IMPORT="import users"`（menu2.php 用户导入菜单 title 使用，en 原缺）。cn/en 键位比对另 3 个差异键（MSG_REMOTE_OJ、MSG_HELP_BACKUP_DATABASE、MSG_FRIENDLY_B1）经全库检索确认无任何使用方，属死键，不补。
- 主题中无语言切换 UI（仅 cookie/GET/会话机制），无需改前端。

## 验证方式与结果

1. 改动文件 `php -l` 全部通过。
2. 边界逻辑用真实 `const.inc.php` 常量表做 CLI 断言：0/6/24 放行，25/26/99/-1 全部拒绝（重置）。
3. 同步实例后浏览器验证：
   - 首页默认中文（标题「主页 - HUSTOJ」），无告警。
   - `?lang=en` 切英文（「Home - HUSTOJ」，导航英文）；「本月之星」等为数据库内容/主题硬编码，非语言包。
   - `?lang=ru`（已删）回退中文，无 fatal/告警。
   - `status.php?language=25` 正常加载，语言下拉仅 All/C/C++/Java/Python，过滤被忽略。
4. 全库检索确认无对已删语言代码的残留引用；docs/install 无相关提及。

## 遗留问题 / 后续建议

- submit.php 的修复经 CLI 逻辑断言 + 状态页浏览器验证；未做真实 language=25 提交（会写入 solution 表），如需端到端可另行探针测试。
- 主题仍有少量硬编码中文（如「本月之星」），英文界面下不翻译，属既有现象，未在本次范围。
- 原 ru.php 的“题目不可用”长解释句随文件删除一并消失（此前遗留项自然关闭）。