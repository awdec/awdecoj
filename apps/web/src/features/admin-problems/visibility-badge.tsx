import { Badge } from "@/components/ui/badge";
import type { ProblemVisibility } from "./types";

const visibilityMeta: Record<
  ProblemVisibility,
  { label: string; variant: "default" | "secondary" | "outline" | "success" | "warning" }
> = {
  DRAFT: { label: "草稿 DRAFT", variant: "warning" },
  PUBLIC: { label: "已发布 PUBLIC", variant: "success" },
  CONTEST_ONLY: { label: "仅比赛 CONTEST_ONLY", variant: "default" },
  ARCHIVED: { label: "已归档 ARCHIVED", variant: "secondary" },
};

export function VisibilityBadge({ visibility }: { visibility: ProblemVisibility }) {
  const meta = visibilityMeta[visibility];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}
