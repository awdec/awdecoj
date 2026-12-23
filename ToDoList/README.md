# 当前开发任务

截至 2026-12-23，开发以 [V1.0.7](../docs/RELEASE_V1_0_7.md) 为基线。日常开发与测试仅使用 [Dev](../docs/runbooks/local-environments.md)。

| 状态 | 下一步 | 验收依据 |
| --- | --- | --- |
| 下一阶段 | [V1.1 个人训练](2026-12-23/v1_1_personal_training.md) · ACM、OI、IOI 判题模式，做题计时与个人主页。 | V1.1.0 完成三项基础能力，V1.1.x 细化体验。计分与反馈规则待确认。 |
| 已完成待发布 | [MYOJ-FAVICON-0644](2026-12-23/myoj_favicon_todo.md) · Web 镜像构建已固定 `favicon.svg` 0644 并补构建期自检与单测。 | [隔离新容器验收通过](../report/2026-12-23/v1_1_0_profile_phase1_and_favicon_report.md)（0644、200、`image/svg+xml`、内容一致）；云端下次授权发布时随新镜像生效。 |
| 等待域名和 ICP 备案 | [云端正式切换计划](2026-12-23/lighthouse_judge_sandbox_and_deploy_plan.md) · 证书就绪并获发布授权后，切换到 80/443，撤销临时 8443 放行。 | 按[部署报告第 6 节](../report/2026-12-23/lighthouse_judge_sandbox_and_deploy_report.md)核对 WEB_CHECK_OK 和防火墙。 |
| 暂停 | 多人 ICPC 比赛与封榜榜单，版本待定。恢复开发时再查[衔接清单第 5 节](modern_oj_v0_3_to_v1_0_plan.md)，核对赛题可见性、提交归属、队列优先级和重判观察者。 | 等待明确启动决定。 |

涉及架构时查阅[长期路线第 13 节](modern_oj_roadmap_v1.md)与 [ADR](../docs/adr/)。当前证据见[验收与部署记录](../report/README.md)。旧规格和历史验收仅供追溯，见[归档索引](../archive/README.md)。
