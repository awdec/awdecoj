# 02 · 路由与权限矩阵（冻结基线）

> 冻结依据：`src/web/include/const.inc.php`、`db_info.inc.php.example`、`contest-check.php`、`contest_rank_lib.php`、`my_func.inc.php` 及各 `pages/` 入口的服务端判断。
> 原则：**以下全部由服务端判定**，前端隐藏不作为授权依据；`/api/v1` DTO 必须复用这些判断，不得由前端推断可见性。

---

## 1. 角色与身份变量

SESSION 键统一以 `$OJ_NAME . '_'` 为前缀（`OJ_NAME` 生产为 `ZSTUOJ`，dev 为 `MYOJ-DEV`，**不可硬编码丢失**）。

| 角色 | 判定变量 / 条件 | 说明 |
|---|---|---|
| 游客 | 未 `isset($_SESSION[$OJ_NAME.'_user_id'])` | 受 `$OJ_NEED_LOGIN`、`$OJ_PUBLIC_STATUS` 约束 |
| 普通用户 | 已登录，无特权键 | 可看公开状态、本人提交 |
| 提交者本人 | `$row['user_id'] == $_SESSION[$OJ_NAME.'_user_id']` | 源码/CE/RE 的核心授权 |
| `source_browser` | `$_SESSION[$OJ_NAME.'_source_browser']` | 几乎全放行（任意源码、CE、RE、judger、nick、相似度原提交） |
| `administrator` | `$_SESSION[$OJ_NAME.'_administrator']` | 全放行；额外可见 `judger`、IP、`in_date`；强制不共享 HTML 缓存 |
| 比赛创建者 / 比赛管理员 | `$_SESSION[$OJ_NAME.'_contest_creator']` / `_m<cid>` / `_c<cid>` | 由 privilege 表 `rightstr` 刷入 SESSION |
| 题解法特权 | `$_SESSION[$OJ_NAME.'_s<problem_id>']` / privilege `s<pid>` | 可看该题源码 |
| VIP | `$_SESSION[$OJ_NAME.'_vip']` | 自动放行标题含 `[VIP]` 的比赛 |

`privilege` 表 `rightstr` 形态：`c<cid>`（参赛）、`m<cid>`（比赛管理员）、`s<pid>`（题解法）、`p<pid>`（出题人）。登录时 `pages/contest/contest.php` 会把全部 rightstr 刷入 SESSION。

---

## 2. 判题结果编号（不可改语义）

`const.inc.php` 中数组索引即 `solution.result`：

| 编号 | 短名 | 长名 | 颜色类 | 是否终态 |
|---:|---|---|---|---|
| 0 | PD | Pending | grey | 否 |
| 1 | PR | Pending Rejudge | teal | 否 |
| 2 | CI | Compiling | orange | 否 |
| 3 | RJ | Running & Judging | orange | 否 |
| 4 | AC | Accepted | green | 是 |
| 5 | PE | Presentation Error | red | 是 |
| 6 | WA | Wrong Answer | red | 是 |
| 7 | TLE | Time Limit Exceed | orange | 是 |
| 8 | MLE | Memory Limit Exceed | orange | 是 |
| 9 | OLE | Output Limit Exceed | orange | 是 |
| 10 | RE | Runtime Error | orange | 是 |
| 11 | CE | Compile Error | orange | 是 |
| 12 | CO | Compile OK | orange | 是（中间态） |
| 13 | TR | Test Run | teal | 是 |
| 14 | PD | Pending（复用 0 文案） | green | 否 |
| 15 | — | Submitting | grey | 否 |
| 16 | RP | Remote Pending | teal | 否 |
| 17 | RJ | Remote Judging | orange | 否 |

**前端状态机阈值不一致（须在 B4 统一）**：`theme/js/auto_refresh.js` 用 `result<4 || result>14` 与 `result<4`；`submitpage.php` 用 `ra[0]<4 || ra[0]>15`；`pages/submission/status.php` 用 `result<4` 与 `result>15`；筛选下拉只接受 0–11。`/api/v1` DTO 必须给出**单一权威的 `is_terminal` 字段**，不再让前端各自推断。

`lang/cn.php` 存在 4 月 1 日 5% 概率把 `$MSG_Accepted` 改为彩蛋文案，**DTO 应返回稳定枚举而非直接透传语言文本**。

---

## 3. 语言编号与掩码

`$language_name` 索引 0–25（26 项），`$language_ext` 仅 0–24（25 项）；代码以 `count($language_ext)` 为语言总数。

| 编号 | 名称 | ext | 编号 | 名称 | ext |
|---:|---|---|---:|---|---|
| 0 | C | `c` | 13 | Clang | `c` |
| 1 | C++ | `cc` | 14 | Clang++ | `cc` |
| 2 | Pascal | `pas` | 15 | Lua | `lua` |
| 3 | Java | `java` | 16 | JavaScript | `js` |
| 4 | Ruby | `rb` | 17 | Go | `go` |
| 5 | Bash | `sh` | 18 | SQL | `sql` |
| 6 | Python | `py` | 19 | Fortran | `f95` |
| 7 | PHP | `php` | 20 | Matlab | `m` |
| 8 | Perl | `pl` | 21 | Cobol | `cob` |
| 9 | C# | `cs` | 22 | R | `R` |
| 10 | Obj-C | `m` | 23 | Scratch3 | `sb3` |
| 11 | FreeBasic | `bas` | 24 | Cangjie | `cj` |
| 12 | Scheme | `scm` | 25 | UnknownLanguage | **无 ext** |

- 全局 `$OJ_LANGMASK` 为位掩码，**bit=1 表示禁止**（`db_info.inc.php.example` 默认 `33554356`，注释 `=(1<<25)-1-75` 仅允许 0/1/3/6；26 语言版 `67108788`）；判定 `~$OJ_LANGMASK & (1<<$language)` 为允许。
- 比赛级 `contest.langmask` 判定相反：`$langmask & (1<<$language)` 为真则**拒绝**。
- 判题侧 `judge.conf` 的 `OJ_LANG_SET=0,1,...,20` / `OJ_OI_MODE=1` 是 **C/C++ 守护进程配置，Web 侧无同名 PHP 变量**；Web 用 `$language_name/$language_ext` + `$OJ_LANGMASK` 表达同一编号空间。前端配置层不得建模 `$OJ_LANG_SET` / `OJ_OI_MODE` / 已移除的 `$OJ_TEMPLATE`。

---

## 4. `contest_type` 位掩码与 `$contest_locks`

`contest_type` 由后台复选框按 `1<<$i` 按位或生成；默认 `32`（仅勾选索引 5）。`contest_locked($cid, $level)` 的 SQL 同时匹配 `contest_type & level` **或** `title LIKE '%$OJ_NOIP_KEYWORD%'`，即标题含关键词会触发任意 level 的锁定。

| 索引 → 位 | 文案（`lang/cn.php`） | 代码实际用途 |
|---|---|---|
| 0 → 1 | 考试期间不能查阅以前提交的代码 | `contest_locked(...,1)` 默认 level |
| 1 → 2 | 禁止下载 | — |
| 2 → 4 | 禁止排名 | `contest_locked($cid,20)` 组成部分（20 = 4 + 16） |
| 3 → 8 | 禁止查看其他人比赛状态 | `$hide_others`、`$contest_type & 8`（`status.php:142`） |
| 4 → 16 | NOIP：比赛结束后才能查看结果 | `contest.php:61`、`status.php:52`、`status-ajax.php:30`、`submit.php:337` |
| 5 → 32 | 禁止显示对比输出 | `reinfo.php:70,94`（默认勾选） |
| 6 → 64 | 禁止补题 | — |
| 7 → 128 | 仅以最后一次提交记分 | `submit.php:337` |
| 8 → 256 | 禁止 AI 错误解析 | **实现上被 `ceinfo.php:58` / `reinfo.php:64` 当作「比赛期间禁止查看 CE/RE 详情」，文案与实现语义不一致** |

---

## 5. 权限矩阵（角色 × 资源）

`✓` 可见 / `✗` 拒绝 / `△` 有条件（见表下注释）。

| 资源 / 操作 | 游客 | 普通用户 | 本人 | source_browser | administrator | 比赛创建者 |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| 首页 / 公告 / 比赛列表 | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| 题目列表 / 题面（公开题） | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| 题目详情（私有/比赛题） | ✗ | △1 | △1 | ✓ | ✓ | △1 |
| 状态列表（`$OJ_PUBLIC_STATUS=true`） | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| 状态列表（`$OJ_PUBLIC_STATUS=false`） | ✗ | △2 | ✓ | ✓ | ✓ | △2 |
| 他人提交结果（非比赛） | △3 | △3 | ✓ | ✓ | ✓ | △3 |
| 源码 `showsource.php` | ✗ | ✗ | ✓ | ✓ | ✓ | ✗ |
| 编译错误 `ceinfo.php` | ✗ | ✗ | ✓ | ✓ | ✓ | ✗ |
| 运行错误 / WA diff `reinfo.php` | ✗ | ✗ | △4 | ✓ | ✓ | ✗ |
| `judger` 字段 | ✗ | ✗ | ✗ | ✓ | ✓ | ✗ |
| `user_id[nick]`（`?q=user_id`） | **✓（旁路，见偏差）** | ✓ | ✓ | ✓ | ✓ | ✓ |
| 相似度 / 原提交对比 | ✗ | ✗ | ✓ | ✓ | ✓ | ✗ |
| 管理员近期登录日志 | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ |
| 后台管理操作（含 `postkey`） | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ |
| 比赛榜单（封榜期真实排名） | ✗ | ✗ | ✗ | ✗ | ✓ | △5 |
| 现场比赛重定向 / NOIP 结果 | — | ✗ | ✗ | △6 | ✓ | △6 |

注释：
1. 私有密码赛需 `$_SESSION[$OJ_NAME.'_c'.$cid]`（密码或 privilege `c<cid>`）；未开始比赛非管理员直接错误页。
2. `$OJ_PUBLIC_STATUS=false` 时 `status.php:140-146` 把 `user_id` 收敛为 `Guest` 或本人（source_browser 除外）。
3. `status.php:84-95`：管理员/source_browser 无限制；本人限 `contest_id=0 or null`；其他人排除 `$OJ_RANK_HIDDEN`。
4. `reinfo.php` 需 `$ok`（本人 + 非 `contest_locked(...,32)`，或 source_browser）+ `$OJ_SHOW_DIFF` / `$OJ_TEST_RUN` / `is_valid()`；`spj==2 && $OJ_HIDE_RIGHT_ANSWER` 时对非 source_browser 关闭。
5. 封榜期 `contestrank.php:127-130` 把封榜窗口内的结果按 0 处理；`contestrank.xls.php:242` 对管理员豁免。
6. NOIP（标题含 `$OJ_NOIP_KEYWORD` 或 `contest_type & 16`）在比赛期间 `status-ajax.php` 只回显关键词；管理员 / `m<cid>` / source_browser / contest_creator 可豁免 `noip`。

---

## 6. 比赛上下文矩阵（状态 × 条件）

| 场景 | 判定位置 | 行为 |
|---|---|---|
| 公开赛 vs 私有密码赛 | `contest-check.php:55-73` | `private=1` 且无 `c<cid>` SESSION → 查 privilege `c<cid>`，仍无则 `$contest_ok=false` 并输出密码表单 |
| 未开始 | `contest-check.php:86` | 非管理员 → `theme/error.php` 退出 |
| 进行中 | `contest-check.php:82`、`contest.php:263` | 正常参赛；`$OJ_RANK_LOCK_PERCENT` 决定封榜起点 |
| 已结束 | `contest-check.php:82` | `$contest_is_over=true`，按练习方式提交 |
| NOIP / 隐藏他人状态 | `contest.php:61-71`、`status.php:52,142` | `accepted/submit` 打码 `?`；状态列表收敛 `user_id` |
| 封榜 | `contestrank.php:79-88,127-130` | `$view_lock_time` 之后、`end_time+$OJ_RANK_LOCK_DELAY` 之前，结果按 0；**OI 榜缺省 `$OJ_RANK_LOCK_PERCENT=1`（全程封榜），ACM 版为 0** |
| 子网限制 | `contest-check.php:44` | `in_subnet_of_contest($ip,$cid)`，`contest.subnet` 默认 `0.0.0.0/0`；IP 只信 `REMOTE_ADDR` |
| 个人限时赛 | `contest-check.php:101-130` | 描述含 `$OJ_CONTEST_LIMIT_KEYWORD`（默认「限时」）时，从 `loginlog` 取首次访问时间，超时且非 `m<cid>`/管理员则拒绝；`$time_left` 注入描述 |
| 仅最后一次提交记分 | `submit.php:337` | `contest_locked($cid,128)` |
| 考试模式 | `$OJ_EXAM_CONTEST_ID` / `$OJ_ON_SITE_CONTEST_ID` | 源码/CE/RE 额外限制，`$OJ_FREE_PRACTICE` 被强制 false |

---

## 7. 影响权限的配置项（`db_info.inc.php.example`）

| 变量 | 默认值 | 作用 |
|---|---|---|
| `$OJ_NAME` | `'ZSTUOJ'` | SESSION/CSRF/memcache 键前缀；dev 为 `MYOJ-DEV` |
| `$OJ_PUBLIC_STATUS` | `true` | 是否公开所有人的判题结果 |
| `$OJ_RANK_HIDDEN` | `"'admin'"` | 状态列表直接嵌入 SQL 排除 |
| `$OJ_SHOW_DIFF` | `true` | WA 对比可见 |
| `$OJ_HIDE_RIGHT_ANSWER` | `true` | 隐藏选择填空正确答案 |
| `$OJ_TEST_RUN` | `false` | 提交页允许测试运行 |
| `$OJ_SIM` | `false` | 相似度 |
| `$OJ_MARK` | `'mark'` | `mark` 得分 / `percent` 错误比率 |
| `$OJ_CE_PENALTY` | `false` | CE 是否罚时（榜单库 `:45`） |
| `$OJ_FRIENDLY_LEVEL` | `1` | **init.php 无 break 级联会覆盖 `$OJ_VCODE/$OJ_SHOW_DIFF/$OJ_NEED_LOGIN/$OJ_REGISTER`**，默认值不可直接采信 |
| `$OJ_RANK_LOCK_PERCENT` / `$OJ_RANK_LOCK_DELAY` | `0` / `3600` | 封榜比例与赛后持续秒数 |
| `$OJ_NOIP_KEYWORD` / `$OJ_NOIP_HINT` | `'noip'` / `false` | NOIP 关键词与提示 |
| `$OJ_CONTEST_LIMIT_KEYWORD` | `'限时'` | 个人限时赛 |
| `$OJ_OI_1_SOLUTION_ONLY` / `$OJ_CONTEST_TOTAL_100` | `false` / `false` | OI 计分 |
| `$OJ_NO_CONTEST_WATCHER` | `false` | 禁止无权限观战私有比赛 |
| `$OJ_NEED_LOGIN` / `$OJ_VCODE` | `false` / `false` | 全站登录门槛 / 验证码 |
| `$OJ_LONG_LOGIN` / `$OJ_KEEP_TIME` | `false` / `'30'` | 长期登录 |
| `$OJ_SUBMIT_COOLDOWN_TIME` | `10` | 提交冷却秒数（init.php 缺省补 3） |
| `$OJ_LANGMASK` | `33554356` | 语言位掩码（bit=1 禁止） |
| `$OJ_MEMCACHE` / `$OJ_APCU_OK` | `false` / 运行时探测 | 页面输出缓存后端 |
| `$OJ_CSRF` | **全仓无定义** | CSRF 校验默认关闭，需显式 `$OJ_CSRF=true` 才生效 |

会话 cookie 参数不在配置文件，在 `init.php:12-20`：`lifetime=0, path=/, httponly=true, samesite=Strict`。

---

## 8. 301 清单核对结论

- 47 条规则逐条核对无缺号、无重复，全部带 `$is_args$args`（详见 `01-current-state-inventory.md` §2）。
- 查询串透传用例：`GET /status.php?top=123&user_id=abc` ⇒ 期望 `301 Location: /pages/submission/status.php?top=123&user_id=abc`；`/problem.php?id=1000` ⇒ `/pages/problem/problem.php?id=1000`；`/admin/watch.php?x=1` ⇒ `/pages/contest/contest.php?x=1`。可执行校验见 `scripts/check-redirects.sh`（探测串 `w0=probe123`）。
- **验收状态：清单通过，运行时未通过（环境缺兼容层）**。B0 记录偏差，B3 前补 include 后复测，B11 删除任何前台全局脚本前必须再跑一次。

---

## 9. 已知偏差（移交 B4 / B10 / B11 整改）

| # | 偏差 | 风险 | 整改批次 |
|---|---|---|---|
| P1 | `status-ajax.php` 的 `?q=user_id` 分支位于权限判断之前，任何人可取 `user_id[nick]` | 信息泄露 | B4：新 DTO 不复用该分支，权限字段服务端判定 |
| P2 | `?t=json` 直接 `json_encode($row)` 返回 `solution` 整行（含 `judger`、`ip`）未脱敏 | 越权字段泄露 | B4：`SubmissionDTO` 只暴露声明字段 |
| P3 | 状态机阈值 `<4` / `>15` / `<4\|\|>14` 三处不一致；默认 CSV 的 `KB`/`ms` 后缀需前端拆解 | 状态误判 | B4：单一 `is_terminal` + 数值字段 |
| P4 | `contest_type` 位 256 文案（禁止 AI 解析）与实现（禁止查看 CE/RE）不一致 | 权限语义歧义 | B4/B10：DTO 显式 `ce_visible`/`re_visible` 字段 |
| P5 | `$OJ_CSRF` 全仓无定义 → CSRF 校验默认关闭；`#csrf` 注入依赖 jQuery 且产生重复 id | 写请求安全 | B10：一次性 token 显式同源适配器；B8 单独评审 `check_post_key.php` |
| P6 | `theme/js.php` 全局表单/跑马灯行为被后台依赖 | 删除后后台回归 | B11：引用核查 + D7 后台回归 |
| P7 | `cache_start.php` 采信 `X-Forwarded-For`，与部署文档「只取 REMOTE_ADDR」冲突 | 缓存键可伪造 | B1（D3）：开关参与缓存键或 `private, no-store` |
| P8 | `source_available()` 与 `showsource.php` 的 `$ok` 计算后未拦截输出，由模板决定是否渲染 | 源码泄露面 | B4/B10：服务端 DTO 层统一收口 |
