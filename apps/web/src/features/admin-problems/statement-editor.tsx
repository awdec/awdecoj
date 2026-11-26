import { ProblemStatement } from "@/features/problems/problem-statement";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMediaQuery } from "@/lib/use-media-query";

export interface StatementEditorProps {
  value: string;
  onChange: (next: string) => void;
}

export function StatementEditor({ value, onChange }: StatementEditorProps) {
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const editorPane = (
    <div className="flex flex-col space-y-2">
      <Label htmlFor="statement-md">题面 Markdown（支持 GFM 与 $KaTeX$ 公式）</Label>
      <textarea
        id="statement-md"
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
    <div className="flex flex-col space-y-2">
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
      <div className="grid grid-cols-2 gap-4">
        {editorPane}
        {previewPane}
      </div>
    );
  }

  return (
    <Tabs defaultValue="edit" className="space-y-3">
      <TabsList>
        <TabsTrigger value="edit">编辑 Markdown</TabsTrigger>
        <TabsTrigger value="preview">实时预览</TabsTrigger>
      </TabsList>
      <TabsContent value="edit">{editorPane}</TabsContent>
      <TabsContent value="preview">{previewPane}</TabsContent>
    </Tabs>
  );
}
