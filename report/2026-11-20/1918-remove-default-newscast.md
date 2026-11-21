# 移除首次部署自动写入的 HelloWorld 公告

## 任务目标

首次部署（数据库不存在时）`install.sh` 会导入 `src/install/db.sql`，其中一条 `INSERT INTO news` 会写入标题为 `HelloWorld!`、作者 `zhblue` 的默认公告，内容是一串指向 hustoj.com / gitee / github 的上游推广链接。该公告与本项目无关，且新部署的站点会带着一条外来广告，故移除该插入逻辑。

## 所做改动

| 文件 | 改动 |
| --- | --- |
| `src/install/db.sql` | 删除 `news` 建表语句之后的整条 `INSERT INTO \`news\`(user_id,title,content,time,importance,defunct) VALUES ('zhblue','HelloWorld!',…);`（原第 60 行，单行 1.6KB） |

未改动：`news` 表结构本身、`AUTO_INCREMENT=1004`（仅影响首条公告的起始编号，无代码依赖）、`install.sh:463` 的 `DELETE FROM news WHERE title="题单模板" …`（那是给旧库清理题单模板公告的，与本次无关）、`db.sql` 中存储过程内的 `INSERT INTO privilege`（管理员授权，属有效初始化数据）。

## 影响范围

- `install.sh` 仅在 `INFORMATION_SCHEMA` 里查不到目标库时才导入 `db.sql`（`ensure_database()`），因此该公告只会出现在**全新安装**的实例上；已有库不受影响，本次改动也不会去删线上已有的那条。
- `scripts/setup-dev-instance.sh:409-413` 同样导入 `db.sql`，开发实例一并生效。
- 首页不受影响（首页只展示本月之星与最近比赛）。导航「公告」进入 `pages/misc/news.php`，为空时渲染表头 + 空 tbody，不报错；如需更友好可加一行空状态提示。

## 验证方式与结果

- 全仓库检索 `helloworld`（忽略 `report/`、`.workbuddy/`、`.git`）→ 零命中。
- `grep -n "INSERT INTO \`news\`" src/install/db.sql` → 零命中；文件行数 225 → 224，仅少这一行，其余语句与结尾完整。
- 未做真实建库验证（本机无 root MySQL 权限）；被删的是一条独立完整的 `INSERT … ;` 语句，不涉及前后语句拼接。

## 遗留问题与后续建议

1. **线上已有实例仍带着这条公告**，需要的话手工清：
   ```sql
   DELETE FROM news WHERE user_id='zhblue' AND title='HelloWorld!';
   ```
2. 公告列表为空时页面只有表头，可考虑给 `theme/misc/news.php` 补一个「暂无公告」空状态（需同步 `lang/` 文案，本次未做）。
3. `news` 表 `AUTO_INCREMENT=1004` 是上游遗留，新库首条公告从 1004 开始编号，无功能影响。
