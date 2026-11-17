# 卸载 → 重装循环测试报告

## 任务目标

验证用户期望的闭环：受管卸载后重新执行安装不受影响。测试路径：`uninstall-full.sh -y` → 清理完整性检查 → `deploy.sh -y` 全新重装 → 判题冒烟。

## 卸载阶段（uninstall-full.sh）

清单机制正常工作（读取了此前修复重建的 deployment.env 与包清单），按记录逐项清除：

| 资源 | 结果 |
| --- | --- |
| hustoj-judged 服务、/etc/cron.d/hustoj、Nginx hustoj 站点 | ✓ 移除，nginx -t 通过并重载 |
| /usr/bin/judged、judge_client、sim.sh 等二进制、/var/log/hustoj、部署凭据 | ✓ 删除 |
| jol 数据库、hustoj@localhost 用户 | ✓ 删除（SHOW DATABASES 仅剩系统库） |
| similarity-tester（清单中唯一新增包） | ✓ apt purge，未 autoremove |
| /home/judge、judge 系统用户 | ✓ 删除，UID 1536 释放 |
| /var/lib/hustoj-install-state | ✓ 删除 |
| 预装 LEMP 栈（nginx/mariadb/php8.1-fpm/memcached） | ✓ 保留且 active |

卸载后 80 端口无监听（站点已移除，nginx 无启用站点），属预期。

## 重装阶段（deploy.sh）

- 全新初始化成功：judge 用户（UID 1536）、jol 库、hustoj 用户、admin 账号、核心编译、服务注册全部完成。
- **comm locale 修复得到端到端验证**：install.sh 完整跑完，正常输出安装摘要与部署完成提示（首次部署时此步中止）。
- 新部署清单自动生成且正确：四个 CREATED 标志均为 1，包清单仅 similarity-tester。
- 五个服务 active，Web 首页 200。
- admin 密码重新生成（旧凭据文件已随卸载删除）；新凭据在 /root/zstuoj-deploy-credentials.txt，摘要亦输出到部署日志。

## 重装后冒烟

重建测试夹具（题目 1001/1002、数据权限 751/640、SPJ 程序）→ 注册 testuser → 登录 → 提交 C++ A+B → **result=4（AC）**。判题链路完全恢复。

## 结论

**用户期望达成：受管卸载 → 全新重装闭环无障碍。** 卸载按清单精确清除本次部署创建的资源，不误删预装环境；重装从零重建全部资源并正常工作。

## 遗留观察

- **iptables 规则累积确认**：卸载不清理 uid 1536 DROP 规则（卸载后残留 2 条），重装 judged 启动再追加 1 条（现 3 条）。功能无影响（UID 重建后相同），但长期运行会持续累积，建议后续在卸载脚本中清理并让 judged 启动时先去重。
- Nginx 默认站点不恢复、PHP 全局配置不回滚（文档已说明，重装幂等，无实际影响）。
- 保守卸载路径 `uninstall.sh`（含 --purge）本轮未测试。
- 测试夹具与 testuser 保留供复验。