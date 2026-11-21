# 迁移执行 Runbook（G3–G8，签认后逐条执行）

前提：R0/R1/R4 报告签认；4 片上传合并 md5 == 12675daf44ffecad7891a646e4d6265a；openjdk 安装确认；G1 本地副本 md5 一致。
所有远程命令经 `oj-remote exec`；凭据只以 shell 变量传递，不回显、不入日志。

## 0. 变量与上传物确认
```bash
oj-remote exec 'cat /tmp/lite-part-0* > /root/zstuoj-lite.tar.gz && md5sum /root/zstuoj-lite.tar.gz'   # 须等于 12675daf…
oj-remote exec 'mkdir -p /root/zstuoj-lite-20261118 && tar xzf /root/zstuoj-lite.tar.gz -C /root/zstuoj-lite-20261118 && ls /root/zstuoj-lite-20261118/install.sh'
# schema-align.sql / legacy-redirects.conf 经 oj-remote put 上传至 /root/
DBP=$(oj-remote exec 'grep -oP "DB_PASS\s*=\s*\"\K[^\"]+" /home/judge/src/web/include/db_info.inc.php')  # 变量持有，勿 echo
```

## G3 停服（维护页 + 停判题）
```bash
oj-remote exec 'mkdir -p /var/www/maint && printf "<h1>系统维护中</h1><p>OJ 升级迁移，预计 30 分钟内恢复。</p>" > /var/www/maint/maint.html'
# maint.conf: listen 80 default_server; root /var/www/maint; error_page 503 /maint.html; location / {return 503;} location = /maint.html {}
oj-remote exec 'cp /root/maint.conf /etc/nginx/sites-available/maint.conf && ln -sf /etc/nginx/sites-available/maint.conf /etc/nginx/sites-enabled/maint.conf && rm -f /etc/nginx/sites-enabled/hustoj.conf /etc/nginx/sites-enabled/default && nginx -t && systemctl reload nginx'
oj-remote exec 'kill $(cat /home/judge/etc/judge.pid) 2>/dev/null; pkill -f /usr/bin/judge_client; sleep 2; pgrep -f judged || echo JUDGED_STOPPED'
```
判据：外网 curl 503；pgrep 空。

## G4 schema 对齐（计时）
```bash
oj-remote exec '{ time mysql jol < /root/schema-align.sql ; } 2>&1; mysql -N -e "SELECT COUNT(*) FROM jol.solution; SELECT COUNT(*) FROM jol.users; SELECT COUNT(*) FROM jol.problem;"'
```
判据：rc=0；计数 == G1 counts.txt；耗时 ≤ 本机 1m27s × 4（超即暂停评估）。结构比对快照留证（G4 脚本远程版）。

## G5 覆盖部署
```bash
oj-remote exec "cd /root/zstuoj-lite-20261118 && OJ_DB_PASS='$DBP' OJ_ADMIN_PASS= bash install.sh"   # 日志留存 /root/install-<ts>.log
```
要点：OJ_ADMIN_PASS 留空 → 保留生产 admin 密码；OJ_DB_PASS 传现值 → ALTER USER 不轮换。
判据：rc=0；systemctl is-active hustoj-judged nginx php8.1-fpm mariadb memcached；upload/msg/db_info/problem_pdf 保护目录在位。
注意：install.sh 会把 sites-enabled 切到 hustoj.conf → 立即重新挂维护页（G6 期间保持停服），并给 hustoj.conf 临时加 `listen 8080;` 供冒烟。

## G6 配置回merge
```bash
# judge.conf（值来自 G1 快照 + 定案）
oj-remote exec 'sed -i -e "s/^OJ_RUNNING=.*/OJ_RUNNING=16/" -e "s/^OJ_OI_MODE=.*/OJ_OI_MODE=1/" -e "s/^OJ_CPU_COMPENSATION=.*/OJ_CPU_COMPENSATION=0.60/" -e "s/^OJ_LANG_SET=.*/OJ_LANG_SET=0,1,3,6/" -e "s/^OJ_USE_DOCKER=.*/OJ_USE_DOCKER=0/" -e "s/^OJ_INTERNAL_CLIENT=.*/OJ_INTERNAL_CLIENT=1/" -e "s/^OJ_SHM_RUN=.*/OJ_SHM_RUN=0/" /home/judge/etc/judge.conf'
# db_info：langmask=75（0,1,3,6），其余保留生产值；核对 OJ_NAME=ZSTUOJ、DB_PASS 未被改
oj-remote exec 'sed -i "s/\$OJ_LANGMASK=[0-9]*/\$OJ_LANGMASK=67108788/" /home/judge/src/web/include/db_info.inc.php'   # bit=1 为禁止；67108788=仅允许 0,1,3,6
# nginx：redirects include + hello alias + 临时 8080
oj-remote exec 'sed -i "/server {/a\    listen 8080;\n    include /root/legacy-redirects.conf;\n    location /hello/ { alias /home/judge/hello-site/; }" /etc/nginx/sites-available/hustoj.conf && nginx -t && systemctl reload nginx'
# 清理旧启动/旧 cron
oj-remote exec 'sed -i "/\/usr\/bin\/judged/d" /etc/rc.local; crontab -l | grep -vE "bak\.sh|oomsaver\.sh" | crontab -; mkdir -p /home/judge/problem_pdf && chown judge:judge /home/judge/problem_pdf; chown -R www-data:www-data /home/judge/src/web/upload'
oj-remote exec 'systemctl restart hustoj-judged'
```
判据：judge.conf/db_info diff 白名单化（对照 G1 快照）；rc.local 无 judged；crontab 无 bak/oomsaver；judged 进程唯一；nginx -t ok。

## G7 冒烟（经 8080，维护页仍挡 80）
清单：首页/题库/题目 1000（description 回退）/登录 migr-smoke（预备期创建）/提交 C++ AC+WA、Java AC/比赛页 cid=8795/后台 admin（hash 与 G1 admin-hash.txt 一致证明未重置）/旧 URL 301 抽查 5 条/settle.php 手动/month_ac 核对。
判据：全过；任一失败 15 分钟无法定位 → 回滚。

## G8 放行
```bash
oj-remote exec 'sed -i "/listen 8080;/d" /etc/nginx/sites-available/hustoj.conf && ln -sf /etc/nginx/sites-available/hustoj.conf /etc/nginx/sites-enabled/hustoj.conf && rm -f /etc/nginx/sites-enabled/maint.conf && nginx -t && systemctl reload nginx'
```
观察 30 min：nginx error 无新增 5xx 模式、判题队列趋势、堡垒机连通复测、站内新闻发迁移完成公告。

## 回滚（触发条件见计划 §7）
路径①（未跑 G4）：维护页 → 停 judged → `rsync -a --delete /home/judge/src-old-20261118/ /home/judge/src/` → G1 快照还原 nginx/rc.local/crontab/judge.conf/db_info → 旧二进制在 src-old/core 内（judged/judge_client 需 cp 回 /usr/bin）→ rc.local 拉起或 systemd 指向旧二进制 → 撤维护页冒烟。
路径②（已跑 G4）：同上 + `zcat /root/pre-migration-20261118/jol-pre.sql.gz | mysql jol`（远程实测计时留证）。

## 执行教训（2026-11-18 实际执行回填）

1. **mirror --delete 范围是整个仓库根→/home/judge**：G2 放在 /home/judge 下的 hello-site、src-old 被 install.sh 同步清除。预备物一律放 /root 或 /var/www；hello-site 最终在 /var/www/hello-site（/root 700 会使 nginx alias 403）。
2. **maint 与 hustoj 同占 80 default_server 冲突**：install 的 nginx restart 失败会把 nginx 停掉（公网 connection refused）。冒烟期 hustoj.conf 注释 80 listen、加 8080；G8 恢复。reload 瞬间可能有单次 503 竞态，复测确认。
3. **langmask bit=1 为禁止**（submit.php `if ($langmask & (1<<$lang)) error`）。允许 0,1,3,6 的 26 语言掩码=67108788；生产原值 33554356=(1<<25)-1-75 交叉验证一致。设反会全语言拒提。
4. **judge.pid 含 null 字节**，`kill $(cat …)` 失效；用 pgrep 取 PID。旧 judged 忽略 SIGTERM，窗口内 SIGKILL。
5. **冒烟脚本语义**：api/session.php 只输出 keepalive 脚本（登录断言用首页是否含用户名）；csrf token 为 32 位混合大小写字母数字；提交冷却 OJ_SUBMIT_COOLDOWN_TIME=10s，连发需间隔 ≥11s；api/csrf.php 需 Referer 含 host。
6. **install.sh 的 rc 标记文件会被失败运行残留**：重跑前 rm 旧 rc，等待器以新文件为准。
7. 远程无 curl：HTTP 断言用 python3 urllib；503/301 以 HTTPError 形式抛出属预期。