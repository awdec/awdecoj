# 去掉底部 "HUSTOJ" 的超链接

日期：2026-11-17 18:22

## 任务目标

底部 "ZSTUOJ is powered by HUSTOJ, Authored by awdec" 中 "HUSTOJ" 一词原带指向 github.com/zhblue/hustoj 的超链接，用户要求去掉，整句改为纯文本。

## 所做改动

- `src/web/theme/footer.php`：移除包裹 "HUSTOJ" 的 `<a href="https://github.com/zhblue/hustoj" …>` 标签，保留文字。底部整句现为纯文本，无任何链接。

## 验证方式与结果

- `php -l theme/footer.php` 通过；rsync（`--no-owner --no-group --inplace`、绝对路径、pkexec）同步实例。
- 浏览器（browser-use）读取首页 `.footer`：文本为 "ZSTUOJ is powered by HUSTOJ, Authored by awdec"，可见 `<a>` 数量为 0（注释里的 Debian/Loongson 链接不计）。footer 全站共享，故全站生效。

## 遗留问题 / 后续建议

- 无。