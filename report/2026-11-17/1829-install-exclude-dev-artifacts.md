# 安装脚本排除开发期产物 + 清理实例残留

日期：2026-11-17 18:29

## 任务目标

用户核实：安装脚本会把仓库的 `AGENTS.md`、`docs/`、`report/` 一并装到服务器。确认后要求：① 改脚本加排除项；② 清掉实例上已落地的这三项。

## 调查结论

- `install.sh` 的 `sync_project()` 用 `tar -cf - .` 把整个仓库解到 `/home/judge`，原排除项仅 `.git/node_modules/run*/log/client*.pid/*.swp/*.swo`，**未排除** AGENTS.md/docs/report。
- 实例证实落地：`/home/judge/AGENTS.md`、`/home/judge/docs/`、`/home/judge/report/`（9 文件，部署时快照）。
- 非 Web 泄露：nginx 根为 `/home/judge/src/web`，无 alias 指向父目录，这三项在 web 根之外，HTTP 访问不到。但属开发期产物（代理指令、内部文档、含运维细节的工作报告），不应留在生产机。

## 所做改动

- `install.sh`：`sync_project()` 的 tar 增加锚定顶层的排除项 `--exclude='./AGENTS.md' --exclude='./docs' --exclude='./report'`，附一行说明注释。仓库内仅顶层存在这三项（已 find 确认无嵌套同名目录），锚定 `./` 避免误伤子目录。`src/` 与 install/deploy/uninstall 脚本保留；README.md 按约定未排除。
- `docs/deployment.md`：同步说明补充 tar 排除项（含开发期产物不部署）。
- 运行实例：`pkexec rm -rf /home/judge/AGENTS.md /home/judge/docs /home/judge/report`（用户明确确认；仓库仍保留源文件）；并把更新后的 `install.sh` rsync 同步到 `/home/judge/install.sh`，使未来重装/卸载循环用新逻辑。

## 验证方式与结果

- `bash -n install.sh` 通过。
- tar 干跑：排除项过滤后 tar 列表中**无** `./AGENTS.md|docs|report`；`install.sh/deploy.sh/README.md/src/install/db.sql` 仍在 → 排除精准、运行文件保留。
- 实例清理后 `ls` 确认三项均"没有那个文件或目录"；`/home/judge/src/web`、`src/install/db.sql`、`install.sh` 完好。
- 实例 `install.sh` grep 确认新排除项位于 154-156 行。

## 遗留问题 / 后续建议

- README.md 仍会部署（无害的项目说明，用户未要求排除）；如需一并排除可再加 `--exclude='./README.md'`。
- 卸载脚本的资源清单为安装时生成，手工删除这三项不影响卸载（`rm -rf` 容忍缺失）。