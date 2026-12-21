import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowLeft, ExternalLink, Globe, Save } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  archiveAdminProblem,
  getAdminProblem,
  publishAdminProblem,
  updateAdminProblem,
} from "@/features/admin-problems/api";
import { SolutionVerifier } from "@/features/admin-problems/solution-verifier";
import { StatementEditor } from "@/features/admin-problems/statement-editor";
import { TagSelector } from "@/features/admin-problems/tag-selector";
import { TestSetManager } from "@/features/admin-problems/testset-manager";
import type { AdminProblemDetail } from "@/features/admin-problems/types";
import { VisibilityBadge } from "@/features/admin-problems/visibility-badge";
import { useAuth } from "@/features/auth/use-auth";
import type { Difficulty } from "@/features/problems/types";

export const Route = createFileRoute("/admin/problems/$id")({
  component: AdminProblemDetailPage,
});

function AdminProblemDetailPage() {
  const { id } = Route.useParams();
  const numericId = Number.parseInt(id, 10);
  const { canManageProblems } = useAuth();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["admin-problem", numericId],
    queryFn: ({ signal }) => getAdminProblem(numericId, signal),
    enabled: canManageProblems && Number.isInteger(numericId) && numericId > 0,
  });

  if (!canManageProblems) {
    return <div className="py-12 text-center text-destructive">权限不足</div>;
  }

  if (!Number.isInteger(numericId) || numericId <= 0) {
    return <div className="py-12 text-center text-destructive">无效的题目 ID</div>;
  }

  if (detailQuery.isLoading) {
    return <div className="py-12 text-center text-muted-foreground">加载工作台…</div>;
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="py-12 text-center text-destructive">
        {detailQuery.error instanceof Error ? detailQuery.error.message : "无法加载题目"}
      </div>
    );
  }

  async function refreshAll() {
    await queryClient.invalidateQueries({ queryKey: ["admin-problem", numericId] });
    await queryClient.invalidateQueries({ queryKey: ["admin-problems"] });
    await queryClient.invalidateQueries({ queryKey: ["problems"] });
  }

  return (
    <AdminProblemWorkbench
      key={`${detailQuery.data.id}:${detailQuery.data.activeVersionId ?? "v0"}`}
      problem={detailQuery.data}
      notice={notice}
      onNotice={setNotice}
      onRefresh={refreshAll}
    />
  );
}

function AdminProblemWorkbench({
  problem,
  notice,
  onNotice,
  onRefresh,
}: {
  problem: AdminProblemDetail;
  notice: string | null;
  onNotice: (next: string | null) => void;
  onRefresh: () => Promise<void>;
}) {
  const [title, setTitle] = useState(problem.title);
  const [difficulty, setDifficulty] = useState<Difficulty>(problem.difficulty);
  const [tags, setTags] = useState<string[]>(problem.tags);
  const [timeLimitMs, setTimeLimitMs] = useState(problem.timeLimitMs);
  const [memoryLimitMb, setMemoryLimitMb] = useState(problem.memoryLimitMb);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [statementMd, setStatementMd] = useState(problem.statementMd);

  const saveMutation = useMutation({
    mutationFn: () =>
      updateAdminProblem(problem.id, {
        title: title.trim(),
        difficulty,
        tags,
        statementMd,
        timeLimitMs,
        memoryLimitMb,
      }),
    onSuccess: async (updated) => {
      onNotice(`已保存新版本（共 ${updated.versions.length} 个版本）`);
      await onRefresh();
    },
  });

  const publishMutation = useMutation({
    mutationFn: (visibility: "PUBLIC" | "CONTEST_ONLY") =>
      publishAdminProblem(problem.id, { visibility }),
    onSuccess: async (updated) => {
      onNotice(`题目状态已更新为 ${updated.visibility}`);
      await onRefresh();
    },
  });

  const archiveMutation = useMutation({
    mutationFn: () => archiveAdminProblem(problem.id),
    onSuccess: async () => {
      onNotice("题目已归档并从公开题库下线");
      await onRefresh();
    },
  });

  const actionError =
    (saveMutation.error instanceof Error ? saveMutation.error.message : null) ??
    (publishMutation.error instanceof Error ? publishMutation.error.message : null) ??
    (archiveMutation.error instanceof Error ? archiveMutation.error.message : null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
          <Link to="/admin/problems">
            <ArrowLeft className="size-4" />
            返回出题列表
          </Link>
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {problem.visibility === "PUBLIC" ? (
            <Button variant="outline" size="sm" asChild>
              <Link to="/problems/$slug" params={{ slug: problem.slug }}>
                <ExternalLink className="size-3.5" />
                查看公开题面
              </Link>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={
              uploadingImage || publishMutation.isPending || problem.visibility === "CONTEST_ONLY"
            }
            onClick={() => {
              onNotice(null);
              publishMutation.mutate("CONTEST_ONLY");
            }}
          >
            设为仅比赛
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={
              uploadingImage || publishMutation.isPending || problem.visibility === "PUBLIC"
            }
            onClick={() => {
              onNotice(null);
              publishMutation.mutate("PUBLIC");
            }}
          >
            <Globe className="size-3.5" />
            公开发布
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={
              uploadingImage || archiveMutation.isPending || problem.visibility === "ARCHIVED"
            }
            onClick={() => {
              onNotice(null);
              archiveMutation.mutate();
            }}
          >
            <Archive className="size-3.5" />
            归档下线
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="outline" className="font-mono">
          {problem.code}
        </Badge>
        <h1 className="text-2xl font-semibold">{problem.title}</h1>
        <VisibilityBadge visibility={problem.visibility} />
        <span className="font-mono text-xs text-muted-foreground">/{problem.slug}</span>
      </div>

      {actionError ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {actionError}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs text-success">
          {notice}
        </p>
      ) : null}

      <Tabs defaultValue="statement" className="space-y-4">
        <TabsList className="grid w-full max-w-xl grid-cols-3">
          <TabsTrigger value="statement">题面与版本</TabsTrigger>
          <TabsTrigger value="testsets">测试集与样例</TabsTrigger>
          <TabsTrigger value="verify">标程验题</TabsTrigger>
        </TabsList>

        <TabsContent value="statement" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">题目编辑与版本保存</CardTitle>
              <CardDescription>每次保存都会生成不可变题目版本并更新激活版本。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="edit-title">题目标题</Label>
                  <Input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-difficulty">难度</Label>
                  <select
                    id="edit-difficulty"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="easy">简单（easy）</option>
                    <option value="medium">中等（medium）</option>
                    <option value="hard">困难（hard）</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-time">时限 (ms)</Label>
                    <Input
                      id="edit-time"
                      type="number"
                      min={100}
                      max={10000}
                      value={timeLimitMs}
                      onChange={(e) => setTimeLimitMs(Number(e.target.value))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-memory">内存 (MiB)</Label>
                    <Input
                      id="edit-memory"
                      type="number"
                      min={16}
                      max={1024}
                      value={memoryLimitMb}
                      onChange={(e) => setMemoryLimitMb(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>

              <TagSelector selected={tags} onChange={setTags} />

              <StatementEditor
                onUploadingChange={setUploadingImage}
                value={statementMd}
                onChange={setStatementMd}
              />

              <div className="flex justify-end">
                <Button
                  type="button"
                  disabled={uploadingImage || saveMutation.isPending}
                  onClick={() => {
                    onNotice(null);
                    saveMutation.mutate();
                  }}
                >
                  <Save className="size-4" />
                  {saveMutation.isPending ? "保存中…" : "保存为新版本"}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">题目版本历史（{problem.versions.length}）</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {problem.versions.map((ver) => (
                <div
                  key={ver.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 p-3 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold">v{ver.versionNum}</span>
                    {ver.id === problem.activeVersionId ? (
                      <Badge variant="default">当前激活</Badge>
                    ) : null}
                    <span className="text-muted-foreground">
                      {ver.timeLimitMs} ms / {ver.memoryLimitMb} MiB
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={uploadingImage}
                    onClick={() => {
                      setStatementMd(ver.statementMd);
                      setTimeLimitMs(ver.timeLimitMs);
                      setMemoryLimitMb(ver.memoryLimitMb);
                      onNotice(`已载入 v${ver.versionNum} 内容到编辑器，点击保存可生成新版本`);
                    }}
                  >
                    载入到编辑器
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="testsets">
          <TestSetManager
            problemId={problem.id}
            activeTestsetId={problem.activeTestsetId}
            testSets={problem.testSets}
            samples={problem.samples}
            onUpdated={onRefresh}
          />
        </TabsContent>

        <TabsContent value="verify">
          <SolutionVerifier
            problemId={problem.id}
            activeTestsetId={problem.activeTestsetId}
            testSets={problem.testSets}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
