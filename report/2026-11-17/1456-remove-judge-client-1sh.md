# 移除 judge_client 开发临时脚本 1.sh

## 任务目标

清理 `src/core/judge_client/1.sh`。该脚本在 old-vs-lite 差异分析（见 `1442-old-vs-lite-diff.md`）中被识别为遗留开发临时脚本，用户确认后从仓库删除并提交。

## 所做改动

- 删除 `src/core/judge_client/1.sh`（12 行，git 跟踪文件，随 `17657e3 前端一体化` 入库）。
- 提交：`0ab0014 移除 judge_client 开发临时脚本 1.sh`。

删除理由：

- 脚本流程为 make → 拷贝 judge_client 到 /tmp/hustoj-judge-client → `sudo docker build` → `pkill -9 judged` → 重启，属 Docker 判题开发快捷方式，与仓库"默认本机判题、不使用 Docker"约定不符。
- `pkill -9` 强杀判题进程不妥（应走 systemd/SIGTERM）。
- 全仓库无任何文档或脚本引用，删除无副作用。

## 验证方式与结果

- 删除前用 `git ls-files` / `git log` 确认文件已被跟踪且入库于 17657e3；Grep 全仓库确认无引用。
- `git rm` + 提交后 `git status` 确认工作区无该文件残留，仅剩既有未跟踪报告文件（未纳入本次提交）。

## 遗留问题 / 后续建议

- 无。未跟踪的三份报告文件保持原状，是否入库由用户决定。