import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { difficultyLabels, type Difficulty } from "./types";

const difficultyStyles: Record<Difficulty, string> = {
  easy: "border-transparent bg-success/12 text-success",
  medium: "border-transparent bg-warning/12 text-warning",
  hard: "border-transparent bg-destructive/12 text-destructive",
};

const dotStyles: Record<Difficulty, string> = {
  easy: "bg-success",
  medium: "bg-warning",
  hard: "bg-destructive",
};

export function DifficultyBadge({
  difficulty,
  className,
}: {
  difficulty: Difficulty;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn("gap-1.5 border", difficultyStyles[difficulty], className)}
    >
      <span className={cn("size-1.5 rounded-full", dotStyles[difficulty])} aria-hidden="true" />
      {difficultyLabels[difficulty]}
    </Badge>
  );
}
