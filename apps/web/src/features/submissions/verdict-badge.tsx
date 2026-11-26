import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Verdict } from "./types";

type BadgeVariant = "default" | "secondary" | "outline" | "success" | "warning" | "destructive";

export const verdictMeta: Record<
  Verdict,
  { label: string; description: string; variant: BadgeVariant }
> = {
  AC: { label: "Accepted", description: "通过", variant: "success" },
  WA: { label: "Wrong Answer", description: "答案错误", variant: "destructive" },
  TLE: { label: "Time Limit Exceeded", description: "运行超时", variant: "warning" },
  MLE: { label: "Memory Limit Exceeded", description: "内存超限", variant: "warning" },
  RE: { label: "Runtime Error", description: "运行错误", variant: "destructive" },
  OLE: { label: "Output Limit Exceeded", description: "输出超限", variant: "warning" },
  CE: { label: "Compile Error", description: "编译错误", variant: "warning" },
  SE: { label: "System Error", description: "系统错误", variant: "secondary" },
};

export function VerdictBadge({
  verdict,
  showDescription = true,
  className,
}: {
  verdict: Verdict;
  showDescription?: boolean;
  className?: string;
}) {
  const meta = verdictMeta[verdict];

  return (
    <Badge variant={meta.variant} className={cn("gap-1.5 py-1", className)}>
      <span className="font-mono text-[11px] font-semibold tracking-wide">{verdict}</span>
      {showDescription ? <span className="font-normal">{meta.description}</span> : null}
    </Badge>
  );
}
