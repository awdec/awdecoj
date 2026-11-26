import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { createAdminTag, listAdminTags } from "./api";

export interface TagSelectorProps {
  selected: string[];
  onChange: (next: string[]) => void;
}

export function TagSelector({ selected, onChange }: TagSelectorProps) {
  const queryClient = useQueryClient();
  const [newTag, setNewTag] = useState("");

  const tagsQuery = useQuery({
    queryKey: ["admin-tags"],
    queryFn: ({ signal }) => listAdminTags(signal),
  });

  const createTagMutation = useMutation({
    mutationFn: (name: string) => createAdminTag(name),
    onSuccess: (created) => {
      setNewTag("");
      if (!selected.includes(created.name)) {
        onChange([...selected, created.name]);
      }
      void queryClient.invalidateQueries({ queryKey: ["admin-tags"] });
    },
  });

  const available = Array.from(
    new Set([...(tagsQuery.data?.items.map((item) => item.name) ?? []), ...selected]),
  );

  function toggleTag(name: string) {
    if (selected.includes(name)) {
      onChange(selected.filter((t) => t !== name));
    } else {
      onChange([...selected, name]);
    }
  }

  return (
    <div className="space-y-3">
      <Label>题目标签（点击选择或新增）</Label>
      <div className="flex flex-wrap gap-2">
        {available.length === 0 ? (
          <span className="text-xs text-muted-foreground">暂无标签，可在下方新增</span>
        ) : (
          available.map((tag) => {
            const active = selected.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                aria-pressed={active}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors",
                  active
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border/70 bg-background/60 text-muted-foreground hover:text-foreground",
                )}
              >
                {tag}
              </button>
            );
          })
        )}
      </div>

      <div className="flex max-w-sm items-center gap-2">
        <Input
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          placeholder="新增标签名"
          aria-label="新增标签名"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!newTag.trim() || createTagMutation.isPending}
          onClick={() => createTagMutation.mutate(newTag.trim())}
        >
          <Plus className="size-3.5" />
          添加标签
        </Button>
      </div>
      {createTagMutation.error instanceof Error ? (
        <p className="text-xs text-destructive">{createTagMutation.error.message}</p>
      ) : null}
    </div>
  );
}
