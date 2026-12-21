import { CheckCircle2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { DifficultyBadge } from "./difficulty-badge";
import type { ProblemDetail } from "./types";

interface ProblemHeadingProps {
  problem: Pick<ProblemDetail, "title" | "code" | "difficulty" | "tags">;
  solved: boolean;
}

export function ProblemHeading({ problem, solved }: ProblemHeadingProps) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-balance wrap-anywhere sm:text-3xl">
          {problem.title}
        </h1>
        {solved && (
          <Badge variant="success">
            <CheckCircle2 aria-hidden="true" />
            已通过
          </Badge>
        )}
      </div>
      <div role="group" aria-label="题目信息" className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className="font-mono text-[10px]">
          {problem.code}
        </Badge>
        <DifficultyBadge difficulty={problem.difficulty} />
        {problem.tags.map((tag) => (
          <Badge key={tag} variant="secondary" className="text-[10px] font-normal">
            {tag}
          </Badge>
        ))}
      </div>
    </div>
  );
}
