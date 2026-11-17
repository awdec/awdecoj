# 安装/卸载脚本重新适配（实施）

日期：2026-11-17 22:52

## 任务目标

依据 22:40 复审报告（`2240-install-uninstall-readapt-audit.md`），用户批准按当前项目实际结构对部署/卸载脚本做重新适配。本次修改仓库内脚本与文档，未执行任何部署/卸载，未改动运行实例 `/home/judge`。

## 所做改动

### deploy.sh

- `check_project_files` 的 `src/web/theme/jquery.min.js` 改为 `src/web/theme/js/jquery.min.js`（根层副本已在主题归位时删除，原路径导致预检直接失败）。
- `write_credentials` 移到 `run_install` 成功之后，安装失败不再产生可能失真的凭据文件。

### install.sh

- `sync_project` 由 tar 覆盖式同步改为 **rsync 镜像同步**（`rsync -a --delete`）：
  - 删除目标端多余代码文件，解决目录重组后旧页面/旧 `template/` 残留问题。
  - 锚定顶层排除运行时目录 `/data/ /etc/ /run*/ /log/ /backup/ /problem_pdf/ /client*.pid`，修复原 `--exclude='run*'` 误伤 sim 源码 `runs.c/runs.h` 的问题。
  - 保护运行时写入点（逐一核实代码确认）：`src/web/upload/`（kindeditor 与 FPS 导入上传）、`src/web/admin/msg/`（setmsg.php）、`src/web/image/bg.url`（init.php bing 壁纸）、`src/web/SaaS/`、`src/web/include/db_info.inc.php`（生产配置）。
  - `upload/` 整体排除后单独补 `index.html`（防目录列表），开发期上传产物（如 `upload/127.0.0.1/`）不再渗入生产。
  - 排除项不触发删除，故同步后定点清理旧部署落地的 `AGENTS.md`、`docs/`、`report/`。
- `rsync` 加入 apt 包列表；`sync_project` 移到装包之后；新增 `check_source_tree` 在装包前做源码完整性预检（保留快速失败）。
- `validate_inputs` 补 `DB_NAME`（字母数字下划线）、`ADMIN_EMAIL`（字母数字及 `._@+-`）、`ADMIN_EMPLOYEE_NUM`（字母数字）校验，防止拼 SQL 时被引号破坏。
- 重复部署状态保留：`capture_deployment_state` 不再 `rm -rf` 状态目录，改为继承旧 `deployment.env` 的创建标志（OR 语义）并备份旧包清单；`write_deployment_state` 将旧清单与本次差分包 `sort -u` 合并。`ensure_database` 不再把 `DATABASE_CREATED` 重置为 0。
- `install_systemd_service` 前执行 `locale-gen zh_CN.UTF-8`（失败仅 warn），匹配单元文件的 LANG 设置。

### uninstall-full.sh

- 二进制删除列表补 `/usr/bin/sim_text`（make.sh 源码路径会安装）。
- 新增 `remove_created_command_links`：仅当 `gmcs/lua/luac/f95` 是指向安装时目标（mcs/lua5.4/luac5.4/gfortran）的符号链接时才删除，避免误删用户自有文件。

### src/install/db.sql

- `users` 表补 `employee_num varchar(30) NOT NULL DEFAULT ''`（位于 school 之后，与 install.sh ALTER 的 AFTER 一致），落实 AGENTS.md 结构变更同步要求；已有部署仍由 `apply_schema_fixes` 的幂等 ALTER 覆盖。

### docs/deployment.md

- 同步机制说明改为 rsync 镜像（保护清单、旧文件清理、开发期产物处理）；补充凭据写入时机、受管卸载的 sim_text/符号链接清理与清单跨部署合并。

## 验证方式与结果

- `bash -n` 四个脚本全部通过。
- deploy.sh 预检 9 个路径逐项实测全部存在（含修正后的 jquery 路径）。
- db.sql 的 install.sh sed 变换实测：`create database`/`use` 正确替换为自定义库名；`employee_num` 列已就位。
- **/tmp 沙箱实测脚本真实函数**（source install.sh 后调用，非副本）：
  - `sync_project` 20 项断言全过：sim `runs.c/runs.h` 同步成功；旧 admin 根页面/旧 template/旧 theme 根 jquery 被删除；生产 db_info、用户上传、admin/msg、bg.url、SaaS、测试数据、judge.conf、run0/log/backup/problem_pdf/pid 全部保留；开发上传产物与 .git/swp 未部署；AGENTS.md/docs/report 被清理；upload/index.html 补齐。
  - 状态合并 5 项断言全过：首次标志写入、重复部署继承 DATABASE_CREATED/DB_USER_CREATED、包清单跨部署合并、中间文件清理。
  - 沙箱中 `cannot delete non-empty directory: src/web/image` 警告为沙箱特有（源未建 image/ 目录），真实仓库含该目录，不会出现；被保护文件完好。
- 运行时写入点核查：logger→/var/log/hustoj、bing 历史→/dev/shm、PDF→/home/judge/problem_pdf、FPS/用户导入→$OJ_DATA 与 /tmp，均在 src 外，不受镜像同步影响。

## 遗留问题与后续建议

- 运行实例 `/home/judge` 上的脚本副本未更新（需 root，建议用户确认后 `sudo rsync` 四个脚本与 db.sql 过去，或下次重装时自动带上）。
- 端到端验证（干净 Ubuntu 22.04/24.04 虚拟机跑 deploy.sh → 两种卸载）仍未执行，开发机禁止运行部署脚本。
- `uninstall.sh`（保守卸载）按定位仍不清理二进制/符号链接/凭据，与 uninstall-full 的差异已在 docs 说明。
- 仓库中未跟踪的开发上传文件 `src/web/upload/127.0.0.1/` 仍在工作区（已被 .gitignore 忽略、不再部署），可自行删除。