export type ReleaseKind = "milestone" | "minor" | "patch";

export interface ChangelogEntry {
  version: string;
  date: string;
  kind: ReleaseKind;
  title: string;
  summary: string;
  highlights: readonly string[];
  current?: boolean;
}

export const releaseKindLabels: Record<ReleaseKind, string> = {
  milestone: "里程碑",
  minor: "小版本",
  patch: "补丁",
};

// 内容依据仓库 docs/DEMO_V0_1.md、docs/RELEASE_V*.md 与 Git 标签整理，保持倒序展示。
export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    version: "v1.2.1",
    date: "2026-12-25",
    kind: "patch",
    current: true,
    title: "题库筛选刷新保态、独立自定义测试与打卡语录扩充",
    summary: "提升题库筛选与做题自测体验，取消误触风险的快捷提交，并丰富每日打卡语录内容。",
    highlights: [
      "题库 /problems 将搜索词、难度与标签与分页一并写入 URL 参数，刷新页面不重置筛选条件并重新拉取最新结果（兼容数字/布尔参数与非法参数归一化）。",
      "做题页将「自定义输入」拆分为独立的「自定义测试」按钮与弹窗（位于「运行样例」左侧，打开不自动发请求，状态与结果与公开样例互不阻塞），移除公开样例弹窗冗余说明卡片。",
      "取消编辑器 Ctrl/⌘+Enter 快捷提交，恢复编辑器默认换行行为，避免编辑过程中误触提交。",
      "每日打卡语录库由 5 条扩充至 26 条，在保留经典名句基础上新增 21 条二次元游戏角色台词。",
    ],
  },
  {
    version: "v1.2.0",
    date: "2026-12-24",
    kind: "minor",
    title: "每日打卡、管理后台主控页、更新日志/关于页与分页刷新保页",
    summary:
      "完善个人日常训练仪式感、导航结构与公开信息页，并加固 JSON 解析、时区防刷与多端布局体验。",
    highlights: [
      "首页上线每日打卡（迁移 00016，内嵌 Go time/tzdata），支持加密随机签语持久化、连续天数统计、跨时区冲突拦截（409）与同日重放幂等。",
      "新增管理后台主控页（/admin），顶栏用户菜单适配亮暗主题并等宽展开，按角色展示个人中心与管理后台；个人中心与管理后台新增 Motion 入场转场。",
      "新增公开页面 /changelog（更新日志）与 /about（关于，含作者头像与功能介绍）、精简页脚及命令面板入口；移除做题页编辑器下方赛制开关（保留在个人主页）。",
      "提交记录支持按题号精确大小写不敏感筛选；全部 6 个分页视图支持刷新保页、上限校验与越界纠偏，并修复首页 1280×720 / 375px 裁切、顶栏截断及 decodeJSONBody 安全缺陷。",
    ],
  },
  {
    version: "v1.1.0",
    date: "2026-12-24",
    kind: "minor",
    title: "ICPC / IOI 双判题模式、个人主页改版与邀请码自适应分页",
    summary: "引入提交级双赛制评测规则，重塑个人主页视觉与数据布局，并补齐邀请码列表自适应分页。",
    highlights: [
      "新增 ICPC（首错即停、仅反馈答题状态）与 IOI（全量评测、测试点均分满分 100）双判题模式，提交创建时绑定赛制，重判沿用原绑定。",
      "个人主页上线 20 款预设头像、资料编辑弹窗、四项核心指标条、365 天提交热力图、语言分布与各难度通过卡片，并提供仅本人可见的 IOI / ICPC 胶囊开关（不影响统计汇总）。",
      "提交记录列表与详情按绑定赛制展示对应信息；邀请码管理支持按视口高度自适应服务端分页。",
      "修复 favicon 构建权限与旧库迁移表属主交接问题，验证脚本拆分为 IOI 全量与 ICPC 短路两组真实沙箱验收。",
    ],
  },
  {
    version: "v1.0.7",
    date: "2026-12-23",
    kind: "patch",
    title: "品牌图标、编辑器格式化性能优化与题库已通过计数",
    summary: "V1.1 前收官版本，聚焦品牌一致性、高频编辑体验与筛选统计信息。",
    highlights: [
      "统一 Modern M 品牌图标与 favicons，补充腾讯云轻量双机部署与运维工具。",
      "编辑器格式化器改为按聚焦/悬停预热 WASM，静态资源预压缩，并使用最小差异补丁保持光标位置、多选区与单步撤销。",
      "题库筛选摘要新增当前筛选结果已通过题数（单次聚合查询返回，与每行解题状态口径一致）。",
      "修复补全提示词替换、模板与保存队列竞态、移动端懒加载与吸底操作区细节。",
    ],
  },
  {
    version: "v1.0.6",
    date: "2026-12-22",
    kind: "patch",
    title: "三分类标签配色、竞赛编辑器增强与提交记录九列对齐",
    summary: "全面提升题库筛选辨识度、编码效率和提交记录检索体验。",
    highlights: [
      "标签分为来源（黄）、年份（蓝）、算法（绿）三类并保留文字分类提示；清理 51 道 ECNU 当前激活题面中的冗余来源文案。",
      "编辑器新增 C++20 / Python 3 竞赛补全与算法片段、工具栏及 Ctrl/⌘+S WASM 格式化并保存草稿，以及自定义模板管理。",
      "提交记录改为九列对齐表格，新增「提交用户」列、详情页作者标识和忽略大小写的精确用户名搜索。",
      "精简题库重复筛选芯片与多余页码文字，移除做题页键盘提示小字。",
    ],
  },
  {
    version: "v1.0.5",
    date: "2026-12-22",
    kind: "patch",
    title: "题库三态圆圈与内联题号胶囊、分级每日提交配额",
    summary: "解决长题号溢出并简化列表信息密度，同时支持按角色分级控制日配额。",
    highlights: [
      "题库题目 ID 改为标题行内联自适应等宽胶囊（超长省略并保留完整提示），左侧升级为未尝试 / 尝试中 / 已通过单层三态圆圈。",
      "移除做题页左侧题面底部分栏操作提示小字，保持界面清爽。",
      "每日提交配额改为按角色分级：普通用户 200、出题人 500、管理员 2000，多角色取最高上限。",
    ],
  },
  {
    version: "v1.0.4",
    date: "2026-12-22",
    kind: "patch",
    title: "做题页固定分栏工作区",
    summary: "桌面端整页不再滚动，打造更沉浸的左右分栏做题体验。",
    highlights: [
      "工作区占满页头以下区域；左侧题面独立滚动，右侧时空限制与编辑器从分隔条顶部起固定到底部。",
      "标题与时空限制采用单实例响应式网格渲染，极矮视口仅代码区内部滚动，移动端 Tab 布局不变。",
    ],
  },
  {
    version: "v1.0.3",
    date: "2026-12-22",
    kind: "patch",
    title: "做题页编辑器列吸附",
    summary: "优化长题面浏览时的编码可达性。",
    highlights: [
      "桌面端右侧编辑器列吸附在页头下方，长题面滚动时代码与提交区持续可见。",
      "矮视口下代码区高度自适应收缩，确保底部提交按钮完整露出。",
    ],
  },
  {
    version: "v1.0.2",
    date: "2026-12-22",
    kind: "patch",
    title: "私有题面图片上传与鉴权预览",
    summary: "支持出题人直接在题面中插入截图与配图，兼顾隐私鉴权与备份完整性。",
    highlights: [
      "支持 PNG / JPEG 上传（≤ 5 MiB，像素校验），服务端重编码移除元数据后按 SHA-256 存入私有对象存储并记录审计。",
      "读取接口按角色与已发布公开题面引用鉴权，出题编辑器支持按钮插入与剪贴板粘贴截图。",
      "联合备份工具自动纳入题面及历史版本引用的图片对象摘要校验。",
    ],
  },
  {
    version: "v1.0.1",
    date: "2026-12-22",
    kind: "patch",
    title: "双环境隔离、多标签交集筛选与可见性加固",
    summary: "稳固本机开发与稳定环境隔离，并修复多项题库和提交链路边界问题。",
    highlights: [
      "题库支持多标签 AND 交集筛选、标签计数与视口动态分页，取消悬停预取题面。",
      "正式提交和样例运行在写入时复核题目公开可见性，与归档、转比赛专用更新互斥。",
      "隔离本机 Dev / Stable 会话与运行数据，本机迁移与引导落实最小权限数据库角色。",
    ],
  },
  {
    version: "v1.0.0",
    date: "2026-11-26",
    kind: "milestone",
    title: "正式版发布：训练总览、命令面板、安全红队与联合灾备",
    summary: "完成 R0–R4 全量验收，形成完整可交付的现代化在线判题系统。",
    highlights: [
      "上线登录后训练总览首页（判题脉搏、推荐题单、近期提交）与 Ctrl/⌘+K 全局命令面板，严守首屏 JS ≤ 250 KiB gzip 预算。",
      "补齐单用户在途并发与 UTC 日配额限流、前后端 HTML/Markdown 白名单清洗与安全响应头。",
      "拆分 PostgreSQL 三角色最小权限（oj_migrator / oj_app / oj_worker），完成沙箱红队隔离回归与联合备份恢复演练。",
    ],
  },
  {
    version: "v0.5.0",
    date: "2026-11-26",
    kind: "milestone",
    title: "分级判题队列、重判中心与浮点比较器",
    summary: "保障整题重判积压期间实时提交依然低延迟响应。",
    highlights: [
      "基于 Transactional Outbox + Redis Streams 实现 contest > realtime > rejudge 三级优先级队列，Redis 故障自动回退 DB 扫描。",
      "新增单条/整题批量重判、取消任务、历次评测对比抽屉（judge_attempts）及 /admin/rejudge、/admin/system 监控页。",
      "新增 standard 与 float_eps（拦截 NaN / Inf）输出比较器。",
    ],
  },
  {
    version: "v0.4.0",
    date: "2026-11-26",
    kind: "milestone",
    title: "私有对象存储与可视化出题后台",
    summary: "打通题目与测试集版本化管理、安全上传与标程一键验题。",
    highlights: [
      "支持 file:// 与 S3 / MinIO 双驱动私有测试包及 Worker 本地 CAS 缓存，ZIP 解包防范路径穿越、符号链接与压缩炸弹。",
      "建立题目题面与测试集不可变版本，上线 /admin/problems 双栏预览出题工作台与 go-judge 标程验题。",
    ],
  },
  {
    version: "v0.3.0",
    date: "2026-11-26",
    kind: "milestone",
    title: "全站登录门禁、邀请码注册、RBAC 与个人主页",
    summary: "建立完整的账号体系、权限边界与安全审计能力。",
    highlights: [
      "全站 RequireAuth 门禁、邀请码原子核销注册、Argon2id 口令哈希、30 天可吊销会话与 CSRF 防护。",
      "实现 user / problem_setter / admin 角色守卫与 audit_logs 留痕，上线个人主页、改密、吊销其他设备会话与热力图。",
    ],
  },
  {
    version: "v0.2.0",
    date: "2026-11-26",
    kind: "milestone",
    title: "Python 3、在线样例自测与 SSE 实时推送",
    summary: "扩展双语言真实评测能力与低延迟结果反馈。",
    highlights: [
      "接入 Python 3 真实沙箱评测，完善 AC/WA/TLE/MLE/RE/OLE/CE/SE 状态与脱敏单点明细。",
      "支持公开样例/自定义短输入在线自测、SSE 实时结果推送与短轮询降级，并落地 Redis 与双节点生产拓扑。",
    ],
  },
  {
    version: "v0.1",
    date: "2026-11-26",
    kind: "milestone",
    title: "最小真实 C++20 判题闭环",
    summary: "从工程脚手架到打通浏览器提交与 go-judge 沙箱评测的端到端原型。",
    highlights: [
      "完成 React + Go + PostgreSQL 工程脚手架、设计系统、题库浏览、CodeMirror 6 编辑器与本地草稿。",
      "接入独立 Judge Worker 与 go-judge，跑通 C++20 真实编译运行并返回真实 verdict。",
    ],
  },
];
