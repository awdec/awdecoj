import type { components } from "@/lib/api-contract.gen";

export type Verdict = components["schemas"]["Verdict"];
export type SubmissionStatus = components["schemas"]["SubmissionStatus"];
export type Language = components["schemas"]["Language"];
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
