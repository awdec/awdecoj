import type { components } from "@/lib/api-contract.gen";

export type Verdict = components["schemas"]["Verdict"];
export type SubmissionStatus = components["schemas"]["SubmissionStatus"];
export type Language = components["schemas"]["Language"];
export type JudgeMode = components["schemas"]["JudgeMode"];
export type SubmissionProblem = components["schemas"]["SubmissionProblem"];
export type SubmissionTestResult = components["schemas"]["SubmissionTestResult"];
export type Submission = components["schemas"]["Submission"];
export type SubmissionListItem = components["schemas"]["SubmissionListItem"];
export type SubmissionListResponse = components["schemas"]["SubmissionListResponse"];
export type CreateSubmissionRequest = components["schemas"]["CreateSubmissionRequest"];
export type CreateSubmissionResponse = components["schemas"]["CreateSubmissionResponse"];
export type SampleRunRequest = components["schemas"]["SampleRunRequest"];
export type SampleRunStatus = components["schemas"]["SampleRunStatus"];
export type SampleRunCaseResult = components["schemas"]["SampleRunCaseResult"];
export type SampleRunResponse = components["schemas"]["SampleRunResponse"];

export const languageLabels: Record<Language, string> = {
  cpp20: "C++20",
  python3: "Python 3",
};

export const submissionStatusLabels: Record<SubmissionStatus, string> = {
  PENDING: "排队中",
  COMPILING: "编译中",
  RUNNING: "运行中",
  JUDGING: "判题中",
  FINISHED: "已完成",
  CANCELLED: "已取消",
};

export const judgeModeLabels: Record<JudgeMode, string> = {
  icpc: "ICPC",
  ioi: "IOI",
};

export const judgeModeDescriptions: Record<JudgeMode, string> = {
  icpc: "按顺序评测至首个未通过测试点即停止，只显示答题状态，不记录通过点数和分数。",
  ioi: "评测全部测试点，按测试点均分给分（单点满分均摊），反馈本次得分与逐点结果。",
};
