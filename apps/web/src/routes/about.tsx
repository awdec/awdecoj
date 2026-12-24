import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Code2,
  Cpu,
  History,
  LayoutDashboard,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wrench,
} from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

import authorAvatarUrl from "@/assets/author-avatar.jpg";
import logoUrl from "@/assets/modern-m.svg";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/use-auth";
import { APP_AUTHOR, APP_VERSION } from "@/lib/app-info";
import { ENTRY_EASE, getEntryInitial, getStaggerDelay } from "@/lib/motion-preferences";

export const Route = createFileRoute("/about")({
  component: AboutPage,
});

const FEATURES = [
  {
    icon: LayoutDashboard,
    title: "训练总览与题库",
    description:
      "首页聚合全站判题脉搏、每日打卡、推荐题单与近期提交；题库支持来源/年份/算法三类标签交集筛选、三态解题状态。",
  },
  {
    icon: Code2,
    title: "沉浸式做题工作台",
    description:
      "桌面端固定分栏布局，题面独立滚动；内置 Markdown / KaTeX 渲染与私有插图、CodeMirror 6 竞赛补全、WASM 按需格式化、自定义模板与本地草稿。",
  },
  {
    icon: Cpu,
    title: "真实沙箱判题",
    description:
      "C++20 与 Python 3 代码经独立 go-judge 沙箱真实编译运行，支持 ICPC 与 IOI 双赛制评测、在线样例自测、SSE 实时推送。",
  },
  {
    icon: UserRound,
    title: "提交追踪与个人主页",
    description:
      "提交记录查看，个人主页提供 20 款预设头像、365 天提交热力图、语言分布、各难度通过卡片与默认赛制切换。",
  },
  {
    icon: Wrench,
    title: "出题与重判管理",
    description:
      "题目与测试集不可变版本、ZIP 安全解包与标程一键验题、单条/整题批量重判、历次评测对比抽屉、分级队列监控与邀请码自适应分页。",
  },
  {
    icon: ShieldCheck,
    title: "安全与工程底座",
    description:
      "API 进程绝不执行用户代码；配备 Argon2id 口令哈希、可吊销会话、CSRF 与限流防护、角色分级日配额、数据库三角色最小权限与联合备份恢复演练。",
  },
] as const;

const TECH_GROUPS = [
  {
    label: "前端",
    items: [
      "React 19",
      "TypeScript strict",
      "Vite 8",
      "TanStack Router / Query",
      "Tailwind CSS 4",
      "Motion",
      "CodeMirror 6",
      "KaTeX",
    ],
  },
  {
    label: "后端与判题",
    items: [
      "Go 1.27",
      "chi",
      "PostgreSQL 18",
      "pgx / sqlc / goose",
      "Redis 7 Streams",
      "S3 / MinIO 对象存储",
      "criyle/go-judge",
    ],
  },
  {
    label: "质量与验证",
    items: ["Vitest", "Playwright", "go test -race", "OpenAPI 契约校验", "沙箱红队回归"],
  },
] as const;

function AboutPage() {
  const { user } = useAuth();
  const reduceMotion = useReducedMotion();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <motion.div
        initial={getEntryInitial(reduceMotion, { opacity: 0, y: 12 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: ENTRY_EASE }}
      >
        <Card className="overflow-hidden">
          <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="flex items-start gap-4">
              <img
                src={logoUrl}
                alt="Modern OJ"
                className="size-14 shrink-0 rounded-2xl sm:size-16"
              />
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                    关于 Modern OJ
                  </h1>
                  <Badge variant="secondary" className="font-mono">
                    v{APP_VERSION}
                  </Badge>
                </div>
                <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                  Modern OJ 由 {APP_AUTHOR}{" "}
                  设计与维护，聚焦于「真实安全的沙箱判题」「克制流畅的做题工作台」。项目持续围绕个人算法训练体验迭代。
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <Button asChild variant="outline" size="sm">
                <Link to="/changelog">
                  <History className="size-3.5" aria-hidden="true" />
                  更新日志
                </Link>
              </Button>
              {!user ? (
                <Button asChild size="sm">
                  <Link to="/login">
                    前往登录
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <motion.div
        initial={getEntryInitial(reduceMotion, { opacity: 0, y: 12 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: reduceMotion ? 0 : 0.06, ease: ENTRY_EASE }}
      >
        <Card>
          <CardHeader className="p-6 pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-primary" aria-hidden="true" />
              作者与维护者
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 p-6 pt-1 sm:flex-row sm:items-center">
            <img
              src={authorAvatarUrl}
              alt={APP_AUTHOR}
              className="size-16 shrink-0 rounded-2xl border border-border/70 object-cover shadow-sm"
            />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-semibold">{APP_AUTHOR}</span>
                <Badge variant="outline">项目作者</Badge>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                第 50 届 ICPC 区域赛金奖，第 50 届 ICPC-东亚区总决赛银奖，第 10 届 CCPC
                全国赛金奖，第十六届蓝桥杯国家特等奖，第二十届百度之星金奖，第六届传智杯全国第二名。
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                2024 年 - 2026 年浙江理工大学 ACM 集训队“学生教练”，负责协助集训队的日常训练工作。
              </p>
              <p className="text-sm leading-relaxed text-muted-foreground">ZSTUOJ 现任维护者。</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                ICPC/CCPC 历年赛站数据分析项目「XCPCAtlas」作者&amp;维护者。
              </p>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      <section className="space-y-4" aria-labelledby="about-features-heading">
        <div className="flex items-center gap-2">
          <h2 id="about-features-heading" className="text-lg font-semibold tracking-tight">
            网站功能
          </h2>
          <span className="h-px flex-1 bg-border/60" aria-hidden="true" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <motion.div
                key={feature.title}
                initial={getEntryInitial(reduceMotion, { opacity: 0, y: 14 })}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.28,
                  delay: getStaggerDelay(reduceMotion, index, 0.045, 0.08),
                  ease: ENTRY_EASE,
                }}
              >
                <Card className="h-full">
                  <CardContent className="space-y-3 p-5">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <Icon className="size-4.5" aria-hidden="true" />
                    </span>
                    <h3 className="text-base font-semibold tracking-tight">{feature.title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {feature.description}
                    </p>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </div>
      </section>

      <motion.div
        initial={getEntryInitial(reduceMotion, { opacity: 0, y: 12 })}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: reduceMotion ? 0 : 0.18, ease: ENTRY_EASE }}
      >
        <Card>
          <CardHeader className="p-6 pb-3">
            <CardTitle className="text-base">技术架构</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-6 pt-1">
            {TECH_GROUPS.map((group) => (
              <div key={group.label} className="flex flex-col gap-2 sm:flex-row sm:items-baseline">
                <span className="w-24 shrink-0 text-xs font-medium text-muted-foreground">
                  {group.label}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {group.items.map((item) => (
                    <Badge key={item} variant="secondary" className="font-mono text-[11px]">
                      {item}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
