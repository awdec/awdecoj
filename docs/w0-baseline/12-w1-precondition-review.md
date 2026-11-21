# 12 · W1 前置整改复核与 P7 独立安全评审

- 日期：2026-11-21 08:1x
- 触发：项目所有者于 08:08 书面签认 G1 并选择「全量 W1（含 B3）」，授权本轮尽力闭环 [11 · 评审签认记录](11-review-signoff.md) §5 条件 A/B/C（V4 / V5 / P7）。
- 结论：**三项均受运维权限所限无法在本会话闭环**；按 [11 §8.3](11-review-signoff.md) 如实登记遗留，B3 的代码实现与静态/契约/黑盒验证不依赖这些条件，受阻项只影响对应 E2E 与性能验收结论，**不伪造实测数据**。
- 本文件为只读复核 + 评审结论，**未修改任何运行时代码**，未修改任何安装/卸载脚本。

---

## 1. 环境复核实测（2026-11-21）

| 项 | 复核命令 / 依据 | 实测结果 | 判定 |
|---|---|---|---|
| 执行身份 | `id` | `uid=0(root) gid=0(root) 组=0(root),65534(nogroup)` | 名义 root，但受沙箱文件系统策略限制 |
| V4 · nginx 配置目录 | `ls -ld /etc/nginx/sites-available` + `test -w` | `drwxr-xr-x nobody:nogroup`，`NOT_WRITABLE` | 受阻 |
| V4 · dev 配置文件 | `ls -l /etc/nginx/sites-available/myoj-dev.conf` + `test -w` | `-rw-r--r-- nobody:nogroup 603B`，`NOT_WRITABLE` | 受阻 |
| V4 · nginx 校验/重载 | `nginx -t` | 语法 OK，但 `/var/log/nginx/error.log` 与 `/run/nginx.pid` 均 `Permission denied`，`test failed` | 受阻（连带无法 reload） |
| V4 · 301 清单解析 | `bash scripts/check-redirects.sh` | 总计 47、PASS=0、NOT_301=47、FAIL=0，退出码 1；结论「被测环境未加载 301 兼容层」 | **规则清单无误**，HTTP 实测受阻 |
| V4 · 规则文件 | `docs/migration/legacy-redirects.conf` | 52 行 / 47 条 `return 301`，逐条带 `$is_args$args` 查询串透传 | 清单完整 |
| V5 · MySQL | `mysqladmin ping` / `mysql -u root -e "SELECT 1"` | `ERROR 1698 (28000): Access denied for user 'root'@'localhost'`（auth_socket） | 受阻 |
| V5 · dev 凭据 | `head -c 0 src/web/include/db_info.inc.php` | `NOT_READABLE`（`640 nobody:nogroup`） | 受阻 |
| V5 · 题目数据目录 | `ls -ld /home/judge-dev/data` + `test -w` | `drwxr-x--x nobody:nogroup`，`NOT_WRITABLE` | 受阻 |
| dev 实例可用性 | `curl -s -o /dev/null -w %{http_code} http://127.0.0.1:8080/` | `200`；旧路径 `/problemset.php` → `404` | 实例正常，V4 复现 |
| 工具链 | `node -v` / `npm -v` / `php -v` | `v22.22.2` / `10.9.7` / `PHP 8.1.2`；`src/web/frontend/node_modules` 已在位 | 可用 |
| P7 · 现状代码 | `src/web/include/cache_start.php:10-16` | 仍采信 `HTTP_X_FORWARDED_FOR` 拼入缓存键 | 见 §2 |

与 2026-11-20 B0 签认时的权限受阻事实（[11 §5](11-review-signoff.md)）完全一致，本轮未出现新的可用权限。

---

## 2. P7 独立安全评审（`cache_start.php` 采信 XFF）

> 对应 [09 · 决策记录](09-decision-record.md) D3 补充项 / V2 / P7、[11 §3](11-review-signoff.md) 条件 C。按 D3 签认，该项须「B3 独立安全评审，造数后单独验证并灰度」。

### 2.1 代码事实

```php
$sid = $OJ_NAME . $_SERVER["HTTP_HOST"];
$OJ_CACHE_SHARE = (isset($OJ_CACHE_SHARE) && $OJ_CACHE_SHARE)
                  && !isset($_SESSION[$OJ_NAME . '_' . 'administrator']);   // 管理员强制关闭共享
if (!$OJ_CACHE_SHARE && isset($_SESSION[$OJ_NAME . '_' . 'user_id'])) {
    $ip = $_SERVER['REMOTE_ADDR'];
    if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {                         // ← P7
        $REMOTE_ADDR = $_SERVER['HTTP_X_FORWARDED_FOR'];
        $tmp_ip = explode(',', $REMOTE_ADDR);
        $ip = htmlentities($tmp_ip[0], ENT_QUOTES, "UTF-8");
    }
    $sid .= session_id() . $ip . $_SESSION[$OJ_NAME . '_' . 'user_id'];
}
$sid .= $_SERVER["REQUEST_URI"];
$sid = md5($sid);
```

### 2.2 风险分析

| 维度 | 结论 |
|---|---|
| 触发面 | 仅在 `$OJ_CACHE_SHARE = false`（含全部管理员、或站点关闭共享缓存）**且已登录**时进入；共享缓存开启时对游客不拼 IP，XFF 分支不生效 |
| 可伪造性 | `X-Forwarded-For` 由客户端请求头提供，可被任意伪造；取首段后仅做 `htmlentities`，未校验是否为合法 IP |
| 跨用户数据泄露 | **不成立**：键同时含 `session_id()` 与 `$_SESSION[...user_id]`，攻击者无法伪造他人二者 |
| 实际危害 | 同一登录会话内缓存键分叉 → 缓存命中率下降、`cache/` 条目与 APCu/memcache 占用膨胀（可构造缓存投毒式放大）；以及与 `docs/deployment.md:131-134`「客户端 IP 只取 `REMOTE_ADDR`」的**一致性/合规偏差** |
| 与 D3 的关系 | D3 主结论「灰度页 `private, no-store`」已在 B1 落地且 G1 验证通过；P7 是**独立**的全站缓存键整改，二者不互相阻塞 |

**风险等级**：中低（可用性/一致性，非越权或数据泄露）。

### 2.3 评审决定

**本轮不落盘修改 `cache_start.php`**，登记为遗留 L9。理由：

1. **验证前提不满足**：D3 签认明文要求「须在造数后单独验证并灰度」，而 V5 造数受阻（§1），无法在真实数据规模下复测缓存命中率与条目数。
2. **波及面与 B3 验收冲突**：改 `$sid` 生成规则会改变**所有引入 `cache_start.php` 页面**的共享缓存键，与 B3 验收项「30 秒页面缓存语义与基线一致」直接冲突，需要独立灰度窗口与回滚预案，不能夹带在首页竖切里。
3. **风险可延后**：已确认不构成跨用户泄露；B1 的 `frontend_v2_prepare()` 通过 `unset($GLOBALS['cache_file'])` 阻断命中页写共享缓存，灰度链路不依赖 P7。
4. **不违反 B0「零运行时改动」原则的延续**：偏差修复须在其归属批次内单独评审、单独灰度、单独回滚（[09 §5](09-decision-record.md) 处理原则）。

**触发闭环的条件**：V5 造数完成 + B3 灰度窗口开启前，单独评审下列补丁并灰度；灰度期间观测缓存命中率、`cache/` 条目数、页面响应体积与串版数。

### 2.4 整改补丁草案（**未应用**，供 root 运维/单独评审使用）

```diff
--- a/src/web/include/cache_start.php
+++ b/src/web/include/cache_start.php
@@
         if (!$OJ_CACHE_SHARE&&isset($_SESSION[$OJ_NAME.'_'.'user_id'])){
-                $ip = ($_SERVER['REMOTE_ADDR']);
-                if( !empty( $_SERVER['HTTP_X_FORWARDED_FOR'] ) ){
-                    $REMOTE_ADDR = $_SERVER['HTTP_X_FORWARDED_FOR'];
-                    $tmp_ip=explode(',',$REMOTE_ADDR);
-                    $ip =(htmlentities($tmp_ip[0],ENT_QUOTES,"UTF-8"));
-                }
+                // P7：客户端 IP 只取 REMOTE_ADDR，不采信可伪造的 X-Forwarded-For。
+                // 与 docs/deployment.md「客户端 IP 只取 REMOTE_ADDR」保持一致。
+                $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
                 $sid.=session_id().$ip.$_SESSION[$OJ_NAME.'_'.'user_id'];
         }
```

> 该补丁改变共享缓存键，应用前后须按 [04-regression-suite](04-regression-suite.md) 的缓存/权限用例回归，并在灰度窗口单独观测；**不得在本轮 W1 中静默应用**。

---

## 3. B3 采用的替代验证方式（不伪造结论）

| 受阻验收项 | 替代验证 | 明确不宣称 |
|---|---|---|
| 旧根路径 301 与查询串透传 E2E | 规则清单解析：`check-redirects.sh` 47 条完整解析，逐条核对 `location =` 精确匹配与 `$is_args$args` 透传；提供 §4 的 root 加载后复测命令 | 不宣称「47/47 HTTP PASS」 |
| 真实数据规模 / Web Vitals（LCP/INP/CLS p75）/ 大榜单性能 | DTO 契约测试用**独立进程 fixture** 验证字段、枚举、权限过滤与错误结构；前端用组件测试与静态预算检查；性能项标为待运维 | 不采集、不编造 LCP/INP/CLS 数值 |
| 端到端判题验证（M2/M4） | 新端点 `private, no-store` 与权限字段由 PHP 单测覆盖（不依赖真实 DB 连接） | 不宣称完成端到端判题 |
| `cache_start.php` XFF 整改 | §2 独立安全评审结论 + 补丁草案 + 触发条件 | 不宣称已整改 |

B3 其余验收项（现场比赛重定向、NOIP 排除、长期登录刷新、30 秒缓存语义、轮播键盘/暂停/reduced-motion、关闭开关回退旧首页、零未处理异常/零 404）在本会话内按可验证部分正常执行。

---

## 4. 交予 root 运维的一页命令清单

### 4.1 V4 · 加载 301 兼容层（条件 A）

```bash
# 1) 备份
sudo cp /etc/nginx/sites-available/myoj-dev.conf \
        /etc/nginx/sites-available/myoj-dev.conf.bak-20261121

# 2) 在 myoj-dev.conf 的 server 块内、`location /` 之前插入一行（注意 47 条 location 均为精确匹配）：
#    include /home/awdec/myoj/docs/migration/legacy-redirects.conf;
sudo sed -i '/    location \/ {/i\    include /home/awdec/myoj/docs/migration/legacy-redirects.conf;' \
        /etc/nginx/sites-available/myoj-dev.conf

# 3) 校验并重载
sudo nginx -t && sudo nginx -s reload

# 4) 复测（预期 总计=47 PASS=47 NOT_301=0 FAIL=0，退出码 0）
bash /home/awdec/myoj/docs/w0-baseline/scripts/check-redirects.sh
```

> 若插入位置导致精确匹配被 `location /` 抢占，把 include 放到 server 块首行之后重试；重载失败则用 `.bak-20261121` 恢复。

### 4.2 V5 · dev 造数（条件 B）

```bash
# 依据 docs/deployment.md §验收 与 03-baseline-measurement.md §3 数据规模口径
# 1) 用 dev 库 myoj_dev 的凭据（src/web/include/db_info.inc.php，需 root 读取），禁止使用生产库名 jol
# 2) 建题 >=1000、提交 >=10000、用户 >=500、比赛 >=20、榜单 >=500 行
# 3) 传数据到 /home/judge-dev/data/<problem_id>/，提交正确/错误程序各一次
# 4) 重采 M2/M4 真实数据规模基线，再补 Web Vitals（p75、Slow 4G、>=5 次有效运行）
```

### 4.3 P7 · 独立灰度（条件 C）

```bash
# 1) 完成 V5 造数，记录当前缓存命中率与 cache/ 条目数
# 2) 单独评审 §2.4 补丁，按 04-regression-suite 缓存/权限用例回归
# 3) 在 B3 灰度窗口内单独灰度，观测命中率/条目数/响应体积/串版数，保留快速回滚
```

---

## 5. 遗留项登记（更新至 [11 §6](11-review-signoff.md)）

| # | 遗留项 | 归属 | 本轮结论 |
|---|---|---|---|
| L1 (V4) | dev 301 兼容层未加载 | B3/B11 | 规则清单 47 条完整、HTTP 实测受阻；命令见 §4.1，待 root 运维 |
| L2 (V5) | dev 无题目/提交数据，M2/M4 待测 | B3/G2 | MySQL auth_socket + 数据目录不可写 + 凭据不可读，受阻；命令见 §4.2 |
| L3 (P7) | `cache_start.php` 采信 XFF | B3 灰度窗口 | **独立安全评审已完成**（§2），结论：中低风险、不构成跨用户泄露；补丁草案已给出但**未应用**，待造数后单独灰度（L9） |
| L4 | D2 脚本类待办 | 待用户指定 | G1 签认时确认接受，继续冻结 |
| L5 | Web Vitals 未采集 | B3/G2 | **已部分闭环（2026-11-21）**：dev 预演值已用真实 Chromium + Slow 4G + CPU 4× 采集（双版本各 5 次、p75、10/10 版本断言 MATCH），见 [`2026-11-21-w1-web-vitals.txt`](baseline-data/2026-11-21-w1-web-vitals.txt)；**生产 p75 / V5 造数后重采仍依赖 L2，未闭环** |
| L8 | ~~真实两版产物切换回滚未演练~~ **已闭环（2026-11-21）** | W1 | W1 重建前端产物后 B1/W1 两版 hash 共存，`scripts/rollback-s4-drill.py` 真实演练 20 PASS / 0 FAIL（切回 B1 manifest → 2 个旧资源 200 无 404 → 切回 W1 → 3 个新资源 200 且非空 → 关闭开关回旧首页 → finally 恢复）；见 [10 §4/§7](10-rollback-drill.md) 与 [`2026-11-21-w1-s4-rollback-drill.txt`](baseline-data/2026-11-21-w1-s4-rollback-drill.txt) |
| **L9（新）** | P7 补丁未应用 | B3 灰度窗口 | 验证前提（造数）与独立灰度条件未满足，本轮只产出评审结论与草案；**L10/G2 专项轮次亦未静默应用** |
| ~~L10~~ | ~~B2 完整交付未交付~~ | ~~W2 前评审~~ | **已补齐闭环（2026-11-21）**：22 组件 / Storybook 23 story / 组件级 axe 23 PASS / 视觉基线 37 张 / 组件测试 13 项 / [15 依赖评审](15-b2-dependency-review.md)，见 [w0 资产 §7.1](README.md) |
| **G2** | ~~B3 → W2 指标门禁未达标~~ **已放行（分支 2，有条件）** | ~~W2 开工闸门~~ **已解锁** | 监控看板 v1 规格 [13](13-monitoring-dashboard.md)、遥测链路、看板/告警（`A-LCP` 真实触发、selftest 3/3 PASS）、Web Vitals 真测均已交付；LCP 绝对预算仍 FAIL（gray p75 7592 ms > 2500 ms），根因登记 **L11**。第二轮补正判定口径（[14 §2.1](14-g2-metrics.md)：§5 B3 验收标准 OR 分支 + §12.2 相对判定）并交付 [16 整改项](16-l11-remediation.md) 与 [`g2-relative.txt`](baseline-data/2026-11-21-w1-g2-relative.txt)（逐次相对不劣化 5/5）。**2026-11-21 12:14 项目所有者书面签认「采用分支 2」**（[11 §9](11-review-signoff.md) / [16 §6.1](16-l11-remediation.md) / [`2026-11-21-g2-branch2-signoff.json`](baseline-data/2026-11-21-g2-branch2-signoff.json)）⇒ **G2 有条件放行、W2（B5/B6）解锁可开工**；判定书 [14 §2.2](14-g2-metrics.md)。**绝对 LCP 仍 FAIL**（阈值未改，复核顺延 B11）；生产 p75 / 真实灰度窗口 / V5 造数 / V4 / P7 转为生产放量与 W5 终验独立前置，不免除、不伪造；**生产全量灰度未放行**；`A-LCP` 保持启用 |
| **L11** | 遗留公共壳资源导致首页 LCP 约 8.4 s | 公共壳 / **B11 退场期** | `semantic.min.css` 628,645 B 渲染阻塞 + `slide0.jpg` 310,060 B 轮播图；归因见 [`2026-11-21-w1-lcp-diagnosis.json`](baseline-data/2026-11-21-w1-lcp-diagnosis.json)。[16 · 服务端基线偏差整改项](16-l11-remediation.md)（§5 B3 验收标准**分支 2** 所需）含定量归因、P0–P3 分级治理、责任批次、复测触发；[`2026-11-21-w1-l11-probe.txt`](baseline-data/2026-11-21-w1-l11-probe.txt) 实测 6 组 × 5 次证明**局部治理后 LCP 仍 6504 ms、分支 1 在 混合期物理不可达**，「异步 CSS」会把 legacy CLS 推到 0.5793。未改动公共壳（D6/D7 不触发）；**2026-11-21 12:14 已由 G1 同一签认人书面批准（分支 2）**，治理方案仍全部零落盘，绝对 LCP 复核顺延 B11 |

> **2026-11-21 L10 / G2 专项复核补充**：本轮确认 V4 / V5 / P7 仍受 §1 记录的四重运维权限限制，无变化；但**首页 Web Vitals 并不强依赖 V5 造数即可验证采集链路与阈值判定**，故用 dev 空库预演值完成了 L5 的部分闭环，并据此定位 L11。所有 dev 预演值均标注「不代表生产 p75」，未伪造真实灰度指标或回退率。

---

## 6. 结论

- V4 / V5 因 nginx 配置目录、judge-dev 数据目录、MySQL 认证与 dev 凭据四重权限限制**无法闭环**；P7 因「造数后单独验证并灰度」前提不满足，**按评审决定不落盘代码**。
- 三项均不构成 B3 代码实现的依赖；B3 按 [11 §8.3](11-review-signoff.md) 继续开工，受阻项只影响对应 E2E / 性能 / 缓存整改的验收结论，并在 W1 工作报告中如实标注。
- 本轮未修改 `deploy.sh` / `install.sh` / `uninstall.sh` / `uninstall-full.sh`（AGENTS.md 默认冻结），未修改任何运行时代码，未触碰数据库与判题数据。
- **L10/G2 专项轮次补充（2026-11-21）**：L10 已补齐闭环、L5 部分闭环（dev 预演值）、L11 新登记；V4/V5/P7 权限硬阻无变化，P7 补丁仍未应用。
- **「继续 G2」第二轮补充（2026-11-21）**：补正 [14 §2.1](14-g2-metrics.md) 判定口径（§5 B3 验收标准 OR 分支、主方案 §12.2 相对判定）；交付 [16 整改项待签认稿](16-l11-remediation.md)、[治理可行性探针实测](baseline-data/2026-11-21-w1-l11-probe.txt)（不落盘公共壳，证明分支 1 绝对预算在 混合期物理不可达）、[G2 判定证据生成器](scripts/g2-relative-check.py) 与 CI 证据一致性护栏。V4/V5/P7 权限硬阻**无变化**，P7 补丁仍未应用；新增探针与判定脚本均不改运行时代码、不碰数据库与判题数据、不伪造生产 p75 或真实用户回退率。**该轮 G2 仍未放行、W2（B5/B6）继续冻结**（时点状态，已于 12:14 被第三轮签认取代），签认条目见 [16 §6](16-l11-remediation.md)。本轮对 `src/web/var/telemetry/` 的写权限用 `setfacl` 精确授予 dev 的 `www-data`，属 dev 运行时调整，**未写入任何安装/卸载脚本**；若部署到生产须另行评审该目录的属主与轮转策略。
- **「采用分支 2」第三轮签认补充（2026-11-21 12:14）**：项目所有者（G1 同一签认人）书面批准 [16 §6](16-l11-remediation.md) 第 1/2/4/5 项、不选第 3 项，记录见 [11 §9](11-review-signoff.md) 与 [`2026-11-21-g2-branch2-signoff.json`](baseline-data/2026-11-21-g2-branch2-signoff.json)。**G2 由「未放行」转为「分支 2 有条件放行 → W2（B5/B6）解锁可开工」**，L11 整改项转为「已批准」；判定书 [14 §2.2](14-g2-metrics.md)、[`g2-relative.txt`](baseline-data/2026-11-21-w1-g2-relative.txt) 与 CI 护栏同步更新。**V4 / V5 / P7 权限硬阻仍无变化，P7 补丁仍未应用**：三项连同生产只读观测、真实灰度窗口一并保留为**生产全量放量与 W5 终验**的独立前置，不因签认免除、不伪造、不视为已测，**生产全量灰度未放行**。绝对 LCP 7592 ms > 2500 ms 仍记 FAIL（阈值未改、复核顺延 B11），`A-LCP` 保持启用、不静默不调参。本轮未修改任何运行时代码、未触碰数据库与判题数据、未改四个安装/卸载脚本、未调整灰度开关（仍默认全关）。
