import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { languageLabels, type Language } from "@/features/submissions/types";
import {
  createTemplate,
  deleteTemplate,
  updateTemplate,
  MAX_TEMPLATE_NAME_LENGTH,
  MAX_TEMPLATE_PROMPT_LENGTH,
  type CodeTemplate,
  type TemplateInput,
} from "./templates";

export interface TemplateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  language: Language;
  currentSource: string;
  templates: readonly CodeTemplate[];
  onTemplatesChange: (templates: CodeTemplate[]) => void;
  onRestoreFocus: () => void;
}

const emptyForm = (language: Language): TemplateInput => ({
  name: "",
  prompt: "",
  language,
  source: "",
});

export function TemplateDialog({
  open,
  onOpenChange,
  userId,
  language,
  currentSource,
  templates,
  onTemplatesChange,
  onRestoreFocus,
}: TemplateDialogProps) {
  const [form, setForm] = useState<TemplateInput>(() => emptyForm(language));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visibleTemplates = templates.filter((template) => template.language === form.language);

  function resetForm(nextLanguage: Language = language) {
    setForm(emptyForm(nextLanguage));
    setEditingId(null);
    setDeleteCandidate(null);
    setError(null);
  }

  function handleSave() {
    const savedLanguage = form.language;
    const result = editingId
      ? updateTemplate(userId, editingId, form)
      : createTemplate(userId, form);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onTemplatesChange(result.templates);
    // Keep the saved language selected so a cross-language template does not
    // appear to vanish immediately after a successful save.
    resetForm(savedLanguage);
  }

  function handleEdit(template: CodeTemplate) {
    setForm({
      name: template.name,
      prompt: template.prompt,
      language: template.language,
      source: template.source,
    });
    setEditingId(template.id);
    setDeleteCandidate(null);
    setError(null);
  }

  function handleDelete(id: string) {
    const result = deleteTemplate(userId, id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onTemplatesChange(result.templates);
    if (editingId === id) resetForm();
    else setDeleteCandidate(null);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>代码模板</DialogTitle>
          <DialogDescription>
            保存名字、提示词和代码后，在编辑器输入提示词，从补全菜单选择模板名称即可插入；插入会替换已输入的提示词。模板按当前账号隔离，仅保存在此浏览器中，不会上传服务器。
          </DialogDescription>
        </DialogHeader>

        <section className="space-y-2" aria-label="已保存模板">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-foreground">
              {languageLabels[form.language]} 自定义模板
            </h3>
            <span className="text-[11px] text-muted-foreground">{visibleTemplates.length} 个</span>
          </div>
          {visibleTemplates.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/80 px-3 py-4 text-center text-xs text-muted-foreground">
              当前语言还没有自定义模板，可在下方新增。
            </p>
          ) : (
            <ul className="max-h-56 space-y-2 overflow-y-auto pr-1" aria-label="自定义模板列表">
              {visibleTemplates.map((template) => (
                <li
                  key={template.id}
                  className="rounded-lg border border-border/70 bg-muted/10 p-3"
                  data-template-id={template.id}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{template.name}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {languageLabels[template.language]} · 更新于{" "}
                        {new Date(template.updatedAt).toLocaleString("zh-CN")}
                      </p>
                      {template.prompt ? (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          提示词：
                          <code className="font-mono text-foreground">{template.prompt}</code>
                        </p>
                      ) : (
                        <p className="mt-1 text-[11px] text-warning">
                          尚未设置提示词，请点击编辑补充后使用。
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`编辑模板 ${template.name}`}
                        onClick={() => handleEdit(template)}
                      >
                        <Pencil aria-hidden="true" />
                        编辑
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        aria-label={`删除模板 ${template.name}`}
                        onClick={() => setDeleteCandidate(template.id)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                  {deleteCandidate === template.id ? (
                    <div
                      className="mt-3 flex flex-wrap items-center gap-2 rounded-md bg-destructive/5 px-2 py-2 text-xs"
                      role="group"
                      aria-label={`确认删除 ${template.name}`}
                    >
                      <span className="mr-auto text-destructive">确认删除该模板？</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => handleDelete(template.id)}
                      >
                        确认删除
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setDeleteCandidate(null)}
                      >
                        取消
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <form
          className="space-y-3 border-t border-border/60 pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            handleSave();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold">{editingId ? "编辑模板" : "新增模板"}</h3>
            {editingId ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => resetForm()}>
                取消编辑
              </Button>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_1fr_10rem]">
            <div className="space-y-1.5">
              <Label htmlFor="template-name">名称</Label>
              <Input
                id="template-name"
                value={form.name}
                maxLength={MAX_TEMPLATE_NAME_LENGTH}
                placeholder="例如：并查集模板"
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="template-prompt">提示词</Label>
              <Input
                id="template-prompt"
                value={form.prompt}
                maxLength={MAX_TEMPLATE_PROMPT_LENGTH}
                placeholder="例如：dsu、fastio、ios::"
                onChange={(event) => setForm({ ...form, prompt: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="template-language">语言</Label>
              <select
                id="template-language"
                value={form.language}
                onChange={(event) => setForm({ ...form, language: event.target.value as Language })}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="cpp20">C++20</option>
                <option value="python3">Python 3</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="template-source">模板代码</Label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setForm({ ...form, language, source: currentSource })}
              >
                使用当前代码
              </Button>
            </div>
            <textarea
              id="template-source"
              value={form.source}
              rows={8}
              spellCheck={false}
              placeholder="粘贴或编写要保存的代码（支持 Tab 缩进）"
              onChange={(event) => setForm({ ...form, source: event.target.value })}
              onKeyDown={(event) => {
                if (event.key !== "Tab" || event.shiftKey) return;
                event.preventDefault();
                const target = event.currentTarget;
                const start = target.selectionStart;
                const end = target.selectionEnd;
                const nextSource = form.source.slice(0, start) + "    " + form.source.slice(end);
                setForm({ ...form, source: nextSource });
                requestAnimationFrame(() => {
                  target.focus();
                  target.setSelectionRange(start + 4, start + 4);
                });
              }}
              className="w-full resize-y rounded-lg border border-input bg-editor px-3 py-2.5 font-mono text-xs leading-relaxed shadow-sm focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
            />
          </div>
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              关闭
            </Button>
            <Button type="submit">
              <Plus aria-hidden="true" />
              {editingId ? "保存修改" : "保存模板"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
