import { Suspense, lazy, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FlaskConical, LoaderCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { getStarterCode } from "@/features/problems/starter";
import { VerdictBadge } from "@/features/submissions/verdict-badge";
import type { Language } from "@/features/submissions/types";
import { getAdminProblemVerification, verifyAdminProblemSolution } from "./api";
import type { AdminTestSet, SolutionVerificationResponse } from "./types";

const CodeEditor = lazy(() => import("@/features/editor/code-editor"));

export interface SolutionVerifierProps {
  problemId: number;
  activeTestsetId: string | null;
  testSets: AdminTestSet[];
}

export function SolutionVerifier({ problemId, activeTestsetId, testSets }: SolutionVerifierProps) {
  const readySets = testSets.filter((ts) => ts.status === "READY" && ts.caseCount > 0);
  const [selectedTestSetId, setSelectedTestSetId] = useState<string>("");
  const targetTestSetId = readySets.some((ts) => ts.id === selectedTestSetId)
    ? selectedTestSetId
    : activeTestsetId && readySets.some((ts) => ts.id === activeTestsetId)
      ? activeTestsetId
      : (readySets[0]?.id ?? "");

  const [language, setLanguage] = useState<Language>("cpp20");
  const [sourceCode, setSourceCode] = useState(() => getStarterCode("cpp20"));
  const [submittedResult, setSubmittedResult] = useState<SolutionVerificationResponse | null>(null);

  const verifyMutation = useMutation({
    mutationFn: () =>
      verifyAdminProblemSolution(problemId, {
        testsetId: targetTestSetId || null,
        language,
        sourceCode,
      }),
    onSuccess: (res) => {
      setSubmittedResult(res);
    },
  });

  const verificationId =
    submittedResult && submittedResult.status !== "FINISHED" ? submittedResult.id : null;

  const pollQuery = useQuery({
    queryKey: ["admin-problem-verification", problemId, verificationId],
    queryFn: ({ signal }) => getAdminProblemVerification(problemId, verificationId!, signal),
    enabled: verificationId !== null,
    refetchInterval: (query) => (query.state.data?.status === "FINISHED" ? false : 700),
  });

  const activeResult =
    pollQuery.data && submittedResult && pollQuery.data.id === submittedResult.id
      ? pollQuery.data
      : submittedResult;
  const isRunning =
    verifyMutation.isPending || (activeResult !== null && activeResult.status !== "FINISHED");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <FlaskConical className="size-4 text-primary" aria-hidden="true" />
          标程沙箱验题（go-judge）
        </CardTitle>
        <CardDescription>
          将标程发送至独立 Judge Worker 在 go-judge
          沙箱中执行目标测试集，返回真实通过率与耗时/内存水位。
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="verify-testset">目标测试集</Label>
            <select
              id="verify-testset"
              value={targetTestSetId}
              onChange={(e) => setSelectedTestSetId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {readySets.length === 0 ? (
                <option value="">暂无 READY 测试集</option>
              ) : (
                readySets.map((ts) => (
                  <option key={ts.id} value={ts.id}>
                    v{ts.versionNum}（{ts.caseCount} 点）
                    {ts.id === activeTestsetId ? " · 当前激活" : ""}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="verify-language">语言</Label>
            <select
              id="verify-language"
              value={language}
              onChange={(e) => {
                const next = e.target.value as Language;
                setLanguage(next);
                setSourceCode(getStarterCode(next));
              }}
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="cpp20">C++20</option>
              <option value="python3">Python 3</option>
            </select>
          </div>
        </div>

        <div className="h-[320px] overflow-hidden rounded-lg border border-border/70 bg-editor">
          <Suspense fallback={<Skeleton className="h-full w-full" />}>
            <CodeEditor
              value={sourceCode}
              onChange={setSourceCode}
              fontSize={14}
              language={language}
              ariaLabel="标程代码编辑器"
            />
          </Suspense>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            验题记录不会进入普通用户的提交历史与 AC 统计。
          </p>
          <Button
            type="button"
            disabled={readySets.length === 0 || !sourceCode.trim() || isRunning}
            onClick={() => verifyMutation.mutate()}
          >
            {isRunning ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {isRunning ? "沙箱验题中…" : "一键运行标程验题"}
          </Button>
        </div>

        {verifyMutation.error instanceof Error ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {verifyMutation.error.message}
          </p>
        ) : null}

        {activeResult ? (
          <div className="space-y-4 rounded-lg border border-border/70 bg-muted/15 p-4">
            <div className="flex flex-wrap items-center gap-3">
              {activeResult.verdict ? (
                <VerdictBadge verdict={activeResult.verdict} />
              ) : (
                <Badge variant="outline">{activeResult.status}</Badge>
              )}
              <span className="font-mono text-xs">
                通过 {activeResult.passedCount}/{activeResult.totalCount}
              </span>
              {activeResult.maxTimeMs !== null ? (
                <span className="font-mono text-xs text-muted-foreground">
                  峰值耗时 {activeResult.maxTimeMs} ms
                </span>
              ) : null}
              {activeResult.maxMemoryKb !== null ? (
                <span className="font-mono text-xs text-muted-foreground">
                  峰值内存 {activeResult.maxMemoryKb} KiB
                </span>
              ) : null}
              {activeResult.judgeEnvVersion ? (
                <span className="font-mono text-[11px] text-muted-foreground">
                  {activeResult.judgeEnvVersion}
                </span>
              ) : null}
            </div>

            {activeResult.compileLog ? (
              <pre className="max-h-48 overflow-auto rounded-md border border-border/60 bg-background p-3 font-mono text-xs whitespace-pre-wrap">
                {activeResult.compileLog}
              </pre>
            ) : null}

            {activeResult.cases.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-border/60 text-muted-foreground">
                      <th className="py-1.5 pr-3">测试点</th>
                      <th className="py-1.5 pr-3">类型</th>
                      <th className="py-1.5 pr-3">结论</th>
                      <th className="py-1.5 pr-3">耗时</th>
                      <th className="py-1.5">内存</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeResult.cases.map((c) => (
                      <tr key={c.ordinal} className="border-b border-border/40">
                        <td className="py-1.5 pr-3 font-mono">#{c.ordinal}</td>
                        <td className="py-1.5 pr-3">{c.isSample ? "样例" : "隐藏"}</td>
                        <td className="py-1.5 pr-3 font-mono">{c.verdict}</td>
                        <td className="py-1.5 pr-3 font-mono">{c.timeMs} ms</td>
                        <td className="py-1.5 font-mono">{c.memoryKb} KiB</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
