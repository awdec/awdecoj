# db_info 模板 OJ_NAME 默认值改为 ZSTUOJ

## 任务目标

将 `src/web/include/db_info.inc.php.example` 中 `$OJ_NAME` 默认值由 'HUSTOJ' 改为 'ZSTUOJ'。

## 所做改动

- `src/web/include/db_info.inc.php.example:15`：`static $OJ_NAME = 'ZSTUOJ';`（单行）。

## 验证方式与结果

- `php -l` 通过。
- 核查 install.sh / deploy.sh / src/install/*.sh：无任何对 OJ_NAME 的 sed 覆写，新部署将直接采用 ZSTUOJ 默认值。

## 影响范围说明

- 仅影响模板与未来新部署。**本机运行实例不受影响**：实例使用已生成的 db_info.inc.php（当前 OJ_NAME 仍为 HUSTOJ）。
- 若日后要改实例的 OJ_NAME，注意它是会话键前缀（`$_SESSION[$OJ_NAME.'_user_id']` 等）、日志文件名（/var/log/hustoj/{$OJ_NAME}.log）与 memcached/Redis 缓存键的组成部分，变更会使现有登录会话失效并切换缓存/日志命名空间，需单独评估。

## 遗留

无。