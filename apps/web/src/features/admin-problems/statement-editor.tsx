import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiRequestError } from "@/lib/api";
import { uploadStatementImage } from "./api";
import { ProblemStatement } from "@/features/problems/problem-statement";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMediaQuery } from "@/lib/use-media-query";

export interface StatementEditorProps {
  onUploadingChange: (pending: boolean) => void;
  value: string;
  onChange: (next: string) => void;
}

export function StatementEditor({ value, onChange, onUploadingChange }: StatementEditorProps) {
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const textarea = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  useEffect(
    () => () => {
      if (controller.current) {
        controller.current.abort();
        onUploadingChange(false);
      }
    },
    [onUploadingChange],
  );

  async function insertImage(file: File) {
    const editor = textarea.current;
    if (!editor || controller.current) return;
    if (
      !["image/png", "image/jpeg"].includes(file.type) ||
      !file.size ||
      file.size > 5 * 1024 * 1024
    ) {
      setError("请选择不超过 5 MiB 的 PNG 或 JPEG 图片。");
      return;
    }
    const request = new AbortController();
    controller.current = request;
    const position = editor.selectionEnd;
    setError("");
    setUploading(true);
    onUploadingChange(true);
    try {
      const { url } = await uploadStatementImage(file, request.signal);
      if (request.signal.aborted) return;
      const alt =
        file.name
          .replace(/\.[^.]+$/, "")
          .replace(/[^\p{L}\p{N} _-]/gu, "")
          .trim()
          .slice(0, 64) || "题面插图";
      const before = value.slice(0, position);
      const after = value.slice(position);
      const prefix =
        before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
      const suffix = after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
      const block = prefix + "![" + alt + "](" + url + ")" + suffix;
      onChange(before + block + after);
      requestAnimationFrame(() => {
        if (!editor.isConnected) return;
        editor.focus();
        editor.setSelectionRange(position + block.length, position + block.length);
      });
    } catch (err) {
      if (!request.signal.aborted)
        setError(
          err instanceof ApiRequestError && [413, 415, 429, 503].includes(err.status)
            ? err.message
            : "图片上传失败，请稍后重试。",
        );
    } finally {
      if (!request.signal.aborted) {
        controller.current = null;
        setUploading(false);
        onUploadingChange(false);
      }
    }
  }

  const editorPane = (
    <div className="flex min-w-0 flex-col space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor="statement-md">题面 Markdown</Label>
        <input
          type="file"
          hidden
          ref={picker}
          aria-label="选择题面图片"
          accept="image/png,image/jpeg"
          disabled={uploading}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void insertImage(file);
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading}
          onClick={() => picker.current?.click()}
        >
          <ImagePlus aria-hidden="true" />
          {uploading ? "上传中…" : "插入图片"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        支持 GFM、KaTeX 和直接粘贴图片。PNG / JPEG，每张不超过 5 MiB。
      </p>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <textarea
        id="statement-md"
        ref={textarea}
        readOnly={uploading}
        onPaste={(event) => {
          const file = event.clipboardData.files[0];
          if (!file?.type.startsWith("image/")) return;
          event.preventDefault();
          void insertImage(file);
        }}
        aria-label="题面 Markdown"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={16}
        className="min-h-[360px] w-full rounded-lg border border-input bg-background/70 p-3 font-mono text-xs leading-relaxed text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        placeholder="## 题目描述&#10;&#10;给定两个整数 $a, b$，输出 $a + b$。"
      />
    </div>
  );

  const previewPane = (
    <div className="flex min-w-0 flex-col space-y-2">
      <span className="text-sm font-medium">实时渲染预览</span>
      <div
        data-testid="statement-preview"
        className="min-h-[360px] overflow-auto rounded-lg border border-border/70 bg-card/50 p-4"
      >
        {value.trim() ? (
          <ProblemStatement markdown={value} />
        ) : (
          <p className="text-sm text-muted-foreground">输入 Markdown 后在此实时预览效果。</p>
        )}
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <div className="grid min-w-0 grid-cols-2 gap-4">
        {editorPane}
        {previewPane}
      </div>
    );
  }

  return (
    <Tabs defaultValue="edit" className="space-y-3">
      <TabsList>
        <TabsTrigger value="edit">编辑 Markdown</TabsTrigger>
        <TabsTrigger disabled={uploading} value="preview">
          实时预览
        </TabsTrigger>
      </TabsList>
      <TabsContent value="edit">{editorPane}</TabsContent>
      <TabsContent value="preview">{previewPane}</TabsContent>
    </Tabs>
  );
}
