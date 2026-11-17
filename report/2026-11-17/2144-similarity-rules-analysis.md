# status.php 相似度匹配规则分析

## 任务目标

回答用户提问：`http://127.0.0.1/pages/submission/status.php` 中"相似度"的匹配规则是怎样的。纯调研，无代码改动。

## 结论

相似度查重链路：judge_client（AC 后触发）→ sim.sh（遍历同题历史 AC 源码）→ SIM 3.01 token 比对 → sim 表（触发器排除本人）→ status.php 显示（>80% 标记）。

### 触发条件

- `src/core/judge_client/judge_client.cc:4120`：仅当 `OJ_SIM_ENABLE=1` 且本次提交 AC（OI 模式要求最终 AC）才检测。
- 仓库默认 `src/install/judge.conf:25` 为 `OJ_SIM_ENABLE=0`；本机部署的 `/home/judge/etc/judge.conf` 无此项（默认关闭）。

### 比对规则

- `get_sim()`（judge_client.cc:3435）调用 `/usr/bin/sim.sh Main.<ext> <题号>`。
- `src/core/sim/sim.sh`：候选集为 `/home/judge/data/<题号>/ac/*.<同扩展名>`（同题全部历史 AC 源码，按 solution_id 命名归档）；无对应语言检查器时退回 `sim_text`。取遍历顺序中**第一个 >80%** 的匹配即停止（非最高分）。
- 比对引擎为 Dick Grune SIM 3.01（`src/core/sim/sim_3_01`）：token 级比对，忽略注释/空白、标识符归一化；公共片段最小长度 24 token（settings.par:6）；百分比 = 新代码中可在旧代码找到的 token 数 / 新代码总 token 数 × 100（四舍五入，percentages.c）。改名/重排格式不影响，打乱逻辑、掺入无关代码会稀释。
- C 与 C++ 归档互为硬链接（judge_client.cc:3450-3457），可跨这两语言比对。
- 只标记新抄旧：`solution_id <= sim_s_id` 时清零（judge_client.cc:3464）。

### 入库与显示

- 写 `sim(s_id, sim_s_id, sim)` 表（judge_client.cc:1148）；`simfilter` 触发器（src/install/db.sql:214）对同一用户的两份提交置 `s_id=0`，排除自复用。
- status.php:373：`$OJ_SIM` 开启且 `sim>80` 且非自身匹配时，结果加 `*` 前缀 + 青色标签显示被匹配提交编号；`source_browser` 权限可见百分比并链接 comparesource.php 双栏对照。
- `?showsim=N` 参数联表过滤 `sim>=N`（status.php:182-205）。
- Web 端开关 `$OJ_SIM` 默认 false（db_info.inc.php.example:24）；本机部署的 db_info.inc.php 未设置该项，故当前页面不显示相似度。

## 验证方式与结果

- 阅读 judge_client.cc、sim.sh、sim_3_01 源码（percentages.c、settings.par、sim.c）、db.sql、status.php、db_info.inc.php.example，交叉核对阈值与开关。
- 检查本机实例：`/home/judge/etc/judge.conf` 无 OJ_SIM_ENABLE；部署 db_info.inc.php 无 OJ_SIM；`/usr/bin/sim_*` 检查器已安装。结论：功能当前两端均关闭。

## 遗留问题 / 备注

- 阈值 80 在 sim.sh 与 status.php 两处硬编码，如需调整须同步修改。
- sim.sh 取"第一个 >80%"而非最高相似度，且仅比对同扩展名（C/C++ 除外），多语言题目查重覆盖有限。
- 本次为纯问答调研，未改动任何文件。