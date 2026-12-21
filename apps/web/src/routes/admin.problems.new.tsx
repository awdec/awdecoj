import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createAdminProblem } from "@/features/admin-problems/api";
import { StatementEditor } from "@/features/admin-problems/statement-editor";
import { TagSelector } from "@/features/admin-problems/tag-selector";
import { useAuth } from "@/features/auth/use-auth";
import type { Difficulty } from "@/features/problems/types";

export const Route = createFileRoute("/admin/problems/new")({
  component: AdminProblemNewPage,
});

function AdminProblemNewPage() {
  const { canManageProblems } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [code, setCode] = useState("");
  const [slug, setSlug] = useState("");
  const [title, setTitle] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [tags, setTags] = useState<string[]>([]);
  const [timeLimitMs, setTimeLimitMs] = useState(1000);
  const [memoryLimitMb, setMemoryLimitMb] = useState(256);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [statementMd, setStatementMd] = useState(
    "## 题目描述\n\n给定两个整数 $a$ 和 $b$，输出它们的和。\n\n## 输入格式\n\n一行两个整数 $a,b$。\n\n## 输出格式\n\n输出一个整数表示答案。",
  );

  const createMutation = useMutation({
    mutationFn: () =>
      createAdminProblem({
        code: code.trim(),
        slug: slug.trim().toLowerCase(),
        title: title.trim(),
        difficulty,
        tags,
        statementMd,
        timeLimitMs,
        memoryLimitMb,
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ["admin-problems"] });
      void navigate({ to: "/admin/problems/$id", params: { id: String(created.id) } });
    },
  });

  if (!canManageProblems) {
    return <div className="py-12 text-center text-destructive">权限不足</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2 text-muted-foreground">
          <Link to="/admin/problems">
            <ArrowLeft className="size-4" />
            返回出题列表
          </Link>
        </Button>
      </div>

      <div>
        <h1 className="text-2xl font-semibold">新建题目草稿</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          创建后题目处于 DRAFT 状态，不会对普通用户公开；随后可上传 ZIP 测试集并验题发布。
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">基础信息与题面</CardTitle>
          <CardDescription>题号与 slug 创建后唯一标识该题。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-code">题号（Code）</Label>
              <Input
                id="new-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="例如 P1009"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-slug">URL Slug</Label>
              <Input
                id="new-slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="例如 two-sum"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-title">题目标题</Label>
              <Input
                id="new-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如 两数之和"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-difficulty">难度</Label>
              <select
                id="new-difficulty"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="easy">简单（easy）</option>
                <option value="medium">中等（medium）</option>
                <option value="hard">困难（hard）</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-time">时间限制（ms）</Label>
              <Input
                id="new-time"
                type="number"
                min={100}
                max={10000}
                value={timeLimitMs}
                onChange={(e) => setTimeLimitMs(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-memory">内存限制（MiB）</Label>
              <Input
                id="new-memory"
                type="number"
                min={16}
                max={1024}
                value={memoryLimitMb}
                onChange={(e) => setMemoryLimitMb(Number(e.target.value))}
              />
            </div>
          </div>

          <TagSelector selected={tags} onChange={setTags} />

          <StatementEditor
            onUploadingChange={setUploadingImage}
            value={statementMd}
            onChange={setStatementMd}
          />

          {createMutation.error instanceof Error ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {createMutation.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-3">
            <Button variant="outline" asChild>
              <Link to="/admin/problems">取消</Link>
            </Button>
            <Button
              type="button"
              disabled={uploadingImage || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? "创建中…" : "创建草稿并进入工作台"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
