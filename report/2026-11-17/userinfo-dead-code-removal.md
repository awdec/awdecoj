# userinfo 死代码删除（$iplocation / $school / $group_name）

## 任务目标

确认 `pages/user/userinfo.php` 里的 `$iplocation`（及其 `require_once include/iplocation.php`）与只出现在注释块中的 `$school`/`$group_name` 确属死代码，确认无误后删除。

## 核查过程（三方验证）

### 1. 全仓 grep（所有文件类型，排除 `vendor/`）

- `iplocation`（大小写不敏感）命中仅：`pages/user/userinfo.php:8,15`（本次删除对象）、`pages/user/online.php:12-13` + `theme/user/online.php:35,73`（**真实使用**，`$location->getlocation($u['ip'])`）、`include/iplocation.php` 类自身、`docs/web-directory-reorganization.md:133` 目录树。**userinfo 链路上没有任何地方读取 `$iplocation`**。
- `$school` / `$group_name` 命中分布在 admin/ajax.php、user_import.php、pages+theme/submission/status.php、auth/batch_register.php、api/register.php、api/login.php——都是各自页面自己的同名变量/查询参数，与本页无关；**本页链路的唯一消费点是 theme/user/userinfo.php 第 67-68 行，而这两行处在 `<!-- <div class="meta"> … </div> -->` 注释块内**（PHP 在 HTML 注释里仍会执行并输出到注释文本中，所以只删赋值会留下未定义变量告警，必须连注释块一起删）。
- `getMappedSpecial` 另有两个真实调用方（`pages/auth/batch_register.php:99`、`api/register.php:186`），函数保留在 `include/my_func.inc.php`。

### 2. 运行实例

对 `/home/judge/src/web` 同样 grep：`iplocation` 与 `school/group_name` 的命中集合与仓库完全一致（userinfo 只有赋值、只有注释块引用），说明线上也没有其它消费方。

### 3. Git 历史

- `git log -S'iplocation->get_position'` 全仓历史：零命中——本页从未真正用过它。
- `git log -S'iplocation' -- <userinfo paths>` 只命中基线提交 `17657e3 前端一体化`，即基线就带着这两行死代码。
- 基线版本（HEAD 的旧路径 `src/web/theme/userinfo.php` 第 64-66 行）里 `.meta` 块**已经是注释状态**，不存在「刚被谁注释掉、稍后会启用」的情况。

### 附：删除的实际收益

`IpLocation::__construct()` 会 `@fopen(include/QQWry.Dat)`（938,748 字节）并注册 shutdown 关闭函数（`include/iplocation.php:53-64`）。本页实例化后从不查询，等于每次访问用户页白开一次这个数据文件；删除后 `include/` 少一次 require，也省掉这次无用的文件打开。`include/iplocation.php` 与 `QQWry.Dat` 本体保留（`online.php` 在用），文档 `docs/web-directory-reorganization.md`、`docs/web-php-files.md` 对它们的描述依旧准确，未改。

## 改动

- [src/web/pages/user/userinfo.php](file:///home/awdec/zstuoj/src/web/pages/user/userinfo.php)：删 `require_once(OJ_ROOT . "/include/iplocation.php");`、`$iplocation = new IpLocation();`、`$school = $row['school'];`、`$group_name = $row['group_name'];`、`if (empty($group_name)) $group_name = "[" . getMappedSpecial($user) . "]";`。`$row = $result[0];` 保留（`$email`/`$nick` 仍依赖）。
- [src/web/theme/user/userinfo.php](file:///home/awdec/zstuoj/src/web/theme/user/userinfo.php)：删掉整个注释块 `<!-- <div class="meta"> … $school … $group_name … </div> -->`（4 行）。

## 验证方式与结果

- `php -l` 两个文件均无语法错误。
- 残留 grep（`iplocation`/`IpLocation`/`$school`/`$group_name`/`getMappedSpecial` 对这两个文件）：零命中。
- 反向确认存活调用方未被误删：`pages/user/online.php:13` 的 `new IpLocation()`、`theme/user/online.php:35,73` 的 `getlocation()`、`batch_register.php:99` 与 `api/register.php:186` 的 `getMappedSpecial()` 均原样保留。
- 实例端渲染验证仍做不了：本会话 `pkexec` 报 `must be setuid root`（shell 带 `no new privileges`），无 root 无法写 `/home/judge/src/web`。

## 遗留 / 后续

1. **待同步**（累计 3 个文件，前两轮改动也在里面）：

   ```sh
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/theme/problem/problemset.php /home/judge/src/web/theme/problem/problemset.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/pages/user/userinfo.php /home/judge/src/web/pages/user/userinfo.php
   sudo rsync -a --no-owner --no-group --inplace \
     /home/awdec/zstuoj/src/web/theme/user/userinfo.php /home/judge/src/web/theme/user/userinfo.php
   ```

   同步后请回归：用户页昵称卡片正常（成就、通过题数、排名、有邮箱时的 mailto 行仍在），学校/分组本就不显示；另请打开在线用户页 `/pages/user/online.php` 确认 IP 归属地仍显示（它才是在用 `IpLocation` 的页面）。
2. **同类死代码（本次未动，等你定）**：theme/user/userinfo.php 第 12-20 行的「等级」计算（`$calsed`/`$calledid`/`$acneed`/`$accall` 及循环）唯一出口是第 70-81 行同样被 `<!-- -->` 注释掉的等级表格，即每次访问都在算但永不显示；要删就是「循环 + 数组 + 注释表格」一起清掉（注意 `$AC` 本身仍被卡片使用，不能连带删）。
3. 上轮遗留的待答项：常显的「竞赛&作业」对无参赛记录用户仍显示表头 + `0/0` 合计行，是否改为「暂无」提示。
