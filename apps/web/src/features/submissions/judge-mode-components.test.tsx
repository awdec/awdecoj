import { type ReactNode } from "react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { formatScore } from "./format-score";
import { JudgeModeBadge } from "./judge-mode-badge";
import { SubmissionResult } from "./submission-result";
import type { Submission } from "./types";

afterEach(cleanup);

function withRouter(ui: ReactNode) {
  const root = createRootRoute({ component: () => ui });
  const index = createRoute({ getParentRoute: () => root, path: "/", component: () => ui });
  const problem = createRoute({
    getParentRoute: () => root,
    path: "/problems/$slug",
    component: () => null,
  });
  const detail = createRoute({
    getParentRoute: () => root,
    path: "/submissions/$id",
    component: () => null,
  });
  const problems = createRoute({
    getParentRoute: () => root,
    path: "/problems",
    component: () => null,
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ["/"] }),
    routeTree: root.addChildren([index, problem, detail, problems]),
  });
  return render(<RouterProvider router={router} />);
}

const baseSubmission: Submission = {
  id: "00000000-0000-0000-0000-000000000099",
  username: "alice",
  problem: { id: 1, code: "P1000", slug: "a-plus-b", title: "A + B" },
  language: "cpp20",
  sourceCode: "int main() {}",
  status: "FINISHED",
  verdict: "WA",
  judgeMode: "icpc",
  passedCount: null,
  score: null,
  totalCount: 6,
  currentCase: 2,
  timeMs: 12,
  memoryKb: 4096,
  compileLog: null,
  judgeEnvVersion: "v1",
  testResults: [],
  createdAt: "2026-12-23T08:00:00Z",
  finishedAt: "2026-12-23T08:00:05Z",
};

const ioiResults: Submission["testResults"] = [
  { ordinal: 1, isSample: true, verdict: "AC", timeMs: 5, memoryKb: 2048 },
  { ordinal: 2, isSample: false, verdict: "WA", timeMs: 6, memoryKb: 2048 },
  { ordinal: 3, isSample: false, verdict: "AC", timeMs: 7, memoryKb: 2048 },
];

describe("judge mode formatting and badge", () => {
  it("formats scores and falls back to dash for missing values", () => {
    expect(formatScore(null)).toBe("—");
    expect(formatScore(undefined)).toBe("—");
    expect(formatScore(Number.NaN)).toBe("—");
    expect(formatScore(100)).toBe("100");
    expect(formatScore(66.666)).toBe("66.67");
    expect(formatScore(0)).toBe("0");
  });

  it("renders ICPC and IOI badges from the bound mode", async () => {
    withRouter(
      <div>
        <JudgeModeBadge mode="icpc" />
        <JudgeModeBadge mode="ioi" />
      </div>,
    );
    expect(await screen.findByText("ICPC")).toBeInTheDocument();
    expect(screen.getByText("IOI")).toBeInTheDocument();
  });
});

describe("SubmissionResult by judge mode", () => {
  it("ICPC hides passed count, score and per-case results even if legacy fields exist", async () => {
    withRouter(
      <SubmissionResult
        detailPage
        submission={{
          ...baseSubmission,
          passedCount: 4,
          score: 66.67,
          testResults: ioiResults,
        }}
      />,
    );
    await screen.findAllByText("ICPC");
    expect(screen.getByText("评测结果")).toBeInTheDocument();
    expect(screen.queryByText("本次得分")).not.toBeInTheDocument();
    expect(screen.queryByText("通过测试点")).not.toBeInTheDocument();
    expect(screen.queryByText("66.67 分")).not.toBeInTheDocument();
    expect(screen.queryByText("4/6")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("测试点明细")).not.toBeInTheDocument();
    expect(screen.getByText(/只显示答题状态，不记录通过点数和分数/)).toBeInTheDocument();
  });

  it("IOI shows score, passed count and per-point score for every case", async () => {
    withRouter(
      <SubmissionResult
        detailPage
        submission={{
          ...baseSubmission,
          judgeMode: "ioi",
          totalCount: 3,
          passedCount: 2,
          score: 66.67,
          testResults: ioiResults,
        }}
      />,
    );
    await screen.findAllByText("IOI");
    expect(screen.getByText("本次得分")).toBeInTheDocument();
    expect(screen.getByText("66.67 分")).toBeInTheDocument();
    expect(screen.getByText("2/3")).toBeInTheDocument();
    const panel = screen.getByLabelText("测试点明细");
    expect(panel).toHaveTextContent("33.33 分");
    expect(panel).toHaveTextContent("#3");
  });
});
