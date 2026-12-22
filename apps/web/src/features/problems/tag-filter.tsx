import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogClose,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { classifyTag, TAG_CATEGORY_LABELS, type TagCategory } from "./tag-category";

// 未选中芯片按分类着色（来源=黄、年份=蓝、算法=绿）；选中态统一为实心主色，
// 避免年份芯片的浅蓝底与选中高亮混淆。
const CATEGORY_CHIP_CLASSES: Record<TagCategory, string> = {
  source: "border-warning/40 bg-warning/10 text-warning hover:bg-warning/20",
  year: "border-primary/40 bg-primary/10 text-primary hover:bg-primary/20",
  algorithm: "border-success/40 bg-success/10 text-success hover:bg-success/20",
};

interface TagFilterProps {
  tags: string[];
  counts: Record<string, number>;
  value: string[];
  onChange: (tags: string[]) => void;
}

export function TagFilter({ tags, counts, value, onChange }: TagFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const container = viewport.current;
    const chips = row.current;
    if (!container || !chips || typeof ResizeObserver === "undefined") return;
    // 保留标签的测量宽度，同时让放不下的按钮退出键盘焦点顺序。
    function fit() {
      if (!container || !chips) return;
      const right = container.getBoundingClientRect().right;
      const buttons = Array.from(chips.children);
      const overflow = buttons.findIndex((button) => button.getBoundingClientRect().right > right);
      buttons.forEach((button, i) => {
        button.classList.toggle("invisible", overflow !== -1 && i >= overflow);
      });
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    observer.observe(chips);
    return () => observer.disconnect();
  }, [tags, counts, value]);

  const keyword = search.trim().toLowerCase();
  const matches = tags.filter((tag) => tag.toLowerCase().includes(keyword));

  function chip(tag: string) {
    const active = value.includes(tag);
    const count = counts[tag];
    const category = classifyTag(tag);
    const categoryLabel = TAG_CATEGORY_LABELS[category];
    return (
      <button
        key={tag}
        type="button"
        aria-label={tag}
        aria-description={
          count == null ? `${categoryLabel}标签` : `${count} 道题 · ${categoryLabel}标签`
        }
        aria-pressed={active}
        onClick={() => onChange(active ? value.filter((item) => item !== tag) : [...value, tag])}
        className={cn(
          "inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none",
          active
            ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
            : CATEGORY_CHIP_CLASSES[category],
        )}
      >
        <span className="truncate" title={`${tag}（${categoryLabel}标签）`}>
          {tag}
        </span>
        {count != null && (
          <small className="font-mono text-[10px] tabular-nums opacity-80">{count}</small>
        )}
      </button>
    );
  }

  return (
    <div role="group" aria-label="按标签筛选" className="flex items-center gap-1.5">
      <span className="mr-1 hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex">
        <SlidersHorizontal className="size-3" aria-hidden="true" />
        标签
      </span>

      <div ref={viewport} className="min-w-0 flex-1 overflow-clip">
        <div ref={row} className="flex w-max gap-1.5">
          {tags.map((tag) => chip(tag))}
        </div>
      </div>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setSearch("");
        }}
      >
        <DialogTrigger asChild>
          <button
            type="button"
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
          >
            更多标签 <ChevronDown className="size-3.5" aria-hidden="true" />
          </button>
        </DialogTrigger>
        <DialogContent className="max-h-[85dvh] max-w-xl grid-rows-[auto_auto_minmax(0,1fr)_auto]">
          <div className="space-y-2">
            <DialogTitle>全部标签</DialogTitle>
            <DialogDescription>
              可多选，题目须同时包含所有已选标签。再次点击可取消。
            </DialogDescription>
          </div>
          <Input
            type="search"
            aria-label="搜索标签"
            placeholder="搜索标签…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="flex min-h-0 flex-wrap content-start gap-2 overflow-y-auto">
            {matches.map((tag) => chip(tag))}
            {keyword && !matches.length && (
              <p role="status" className="w-full py-6 text-center text-sm text-muted-foreground">
                没有匹配的标签
              </p>
            )}
          </div>
          <div className="flex items-center gap-3 border-t pt-3 text-xs">
            <span className="text-muted-foreground">已选 {value.length} 个标签</span>
            <button
              type="button"
              disabled={!value.length}
              className="text-primary disabled:opacity-40"
              onClick={() => onChange([])}
            >
              清空选择
            </button>
            <DialogClose className="ml-auto rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground">
              完成
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
