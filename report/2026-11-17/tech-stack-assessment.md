# 技术栈评估：继续维护还是重构

## 任务目标

评估本项目（HUSTOJ-lite）技术栈在 2026 年环境下的定位：属于老旧待淘汰项目，还是仍兼容现代环境的可维护项目；给出"重构 vs 继续维护"的建议。本次为纯咨询分析，未改动任何代码。

## 评估依据（实际核查）

- `docs/technology-architecture.md`：PHP 单体 + C/C++ 判题核心 + MariaDB，Nginx/PHP-FPM/systemd 部署。
- `src/web/include/pdo.php`：主数据库访问层已是 PDO；但 `memcache.php`、`login-moodle.php`、`login-discuz.php`、`contest_solutions.php`、`contest-check.php` 中仍残留 `mysql_*` 旧 API（多为可选集成/历史代码）。
- `src/web/template/syzoj/`：jQuery 3.6.1、Bootstrap 4.5.0、ACE Editor、KaTeX/MathJax——非最新但非上古版本。
- `src/core/judge_client/`：单文件 C++（judge_client.cc），ptrace 系统调用白名单覆盖 x86/64、arm、aarch64、mips、loongarch64；makefile 无 `-std=` 指定（默认 gnu++17 随 g++ 版本）。
- 部署面向 Ubuntu 22.04/24.04，systemd + cron；近期已完成多轮安全加固并在实例上闭环验证（见当日其他报告）。

## 结论

1. **定位**：架构传统（服务端渲染 PHP 单体 + 裸机 ptrace 沙箱），但属于"老架构、活项目"——运行环境、硬件架构支持、安全实践均与现代兼容，不是废弃软件。
2. **建议**：继续维护，不建议整体重构。判题核心是项目最有价值的资产（多架构白名单 + 沙箱经验积累），重写安全风险与成本最高；高校 OJ 功能需求稳定，单体运维简单。
3. **渐进现代化路径**（可选）：清理 `mysql_*` 残留死代码、补关键路径测试、如需现代 UI 可在保留判题核心与数据库的前提下逐步给 Web 层加 API + 新前端。
4. **何时考虑换型**：若未来需要分布式判题、容器级隔离或大规模并发比赛，应评估 Hydro/DMOJ/go-judge 等现成方案，而非自研重写。

## 验证方式与结果

只读核查（Read/Grep/ls），未运行构建或部署命令，无系统改动。

## 遗留问题 / 后续建议

- `include/` 中 `mysql_*` 残留文件建议后续确认是否为死代码后清理（涉及 `contest-check.php` 需先确认是否仍被引用）。
- 判题 makefile 可考虑显式固定 `-std=c++17`，避免随编译器默认标准漂移。