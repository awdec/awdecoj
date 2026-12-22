import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { classifyTag, TAG_CATEGORY_LABELS, type TagCategory } from "./tag-category";

// 分类配色：来源=黄色、年份=蓝色、算法=绿色，复用现有 badge 变体与设计令牌。
const CATEGORY_VARIANT: Record<TagCategory, "warning" | "default" | "success"> = {
  source: "warning",
  year: "default",
  algorithm: "success",
};

export function TagBadge({ tag, className }: { tag: string; className?: string }) {
  const category = classifyTag(tag);
  return (
    <Badge
      variant={CATEGORY_VARIANT[category]}
      data-category={category}
      title={`${TAG_CATEGORY_LABELS[category]}标签`}
      className={cn("text-[10px] font-normal", className)}
    >
      {tag}
    </Badge>
  );
}
