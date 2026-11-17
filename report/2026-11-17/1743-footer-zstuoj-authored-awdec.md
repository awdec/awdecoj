# 全站底部版权文案改为 ZSTUOJ / Authored by awdec

日期：2026-11-17 17:43

## 任务目标

将全站底部 "HUSTOJ is powered by HUSTOJ, Theme by SYZOJ" 修改为 "ZSTUOJ is powered by HUSTOJ, Authored by awdec"。

## 所做改动

- `src/web/theme/footer.php`：底部文案唯一来源。将原动态前缀（`$domain==$DOMAIN?$OJ_NAME:...`）+ "Theme by SYZOJ"（含 syzoj 链接）替换为固定文案 "ZSTUOJ is powered by HUSTOJ, Authored by awdec"。保留 HUSTOJ 的 GitHub 链接；"Authored by awdec" 为纯文本。备案号（`$OJ_BEIAN`）区块不受影响。

## 验证方式与结果

- `php -l theme/footer.php` 通过。
- rsync（`--no-owner --no-group --inplace`、绝对路径、pkexec）同步到运行实例。
- 浏览器（browser-use）读取 `.footer` 文本：首页与公告页均精确显示 "ZSTUOJ is powered by HUSTOJ, Authored by awdec"。footer 为全站共享 include，故全站生效。
- 全仓库 grep 确认 "powered by / Theme by / SYZOJ" 文案仅此一处；`docs/` 中的 syzoj 均指主题目录来源，与底部文案无关，无需改文档。

## 遗留问题 / 后续建议

- 无。原动态前缀用于 SaaS 子域显示 "X's OJ"，本次按需求改为固定 ZSTUOJ；如未来恢复多站点子域 branding，可再评估是否恢复动态前缀。