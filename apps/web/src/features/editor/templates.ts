import type { Language } from "@/features/submissions/types";

export const MAX_TEMPLATE_NAME_LENGTH = 40;
export const MAX_TEMPLATE_PROMPT_LENGTH = 40;
export const MAX_TEMPLATE_SOURCE_BYTES = 64 * 1024;
export const MAX_TEMPLATES_PER_USER = 50;
export const TEMPLATE_PROMPT_PATTERN =
  /^[\p{L}\p{N}_][\p{L}\p{N}_-]*(?:(?:::|\.)[\p{L}\p{N}_][\p{L}\p{N}_-]*)*(?:::|\.)?$/u;

const TEMPLATE_KEY_PREFIX = "modern-oj:code-templates:v1:";

export interface TemplateInput {
  name: string;
  prompt: string;
  language: Language;
  source: string;
}

export interface CodeTemplate extends TemplateInput {
  id: string;
  createdAt: number;
  updatedAt: number;
}

export type TemplateMutationResult =
  | { ok: true; templates: CodeTemplate[]; template: CodeTemplate | null }
  | { ok: false; error: string };

type TemplateStorage = Pick<Storage, "getItem" | "setItem">;

const STORAGE_ERROR = "浏览器存储不可用，模板未保存。请检查隐私设置或存储空间。";

function resolveStorage(storage?: TemplateStorage): TemplateStorage | null {
  try {
    return storage ?? window.localStorage;
  } catch {
    return null;
  }
}

export function templateStorageKey(userId: string): string {
  return `${TEMPLATE_KEY_PREFIX}${userId}`;
}

function isLanguage(value: unknown): value is Language {
  return value === "cpp20" || value === "python3";
}

function sourceBytes(source: string): number {
  return new TextEncoder().encode(source).length;
}

function parseTemplate(value: unknown): CodeTemplate | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.id !== "string" ||
    candidate.id.length === 0 ||
    typeof candidate.name !== "string" ||
    !isLanguage(candidate.language) ||
    typeof candidate.source !== "string" ||
    typeof candidate.createdAt !== "number" ||
    !Number.isFinite(candidate.createdAt) ||
    typeof candidate.updatedAt !== "number" ||
    !Number.isFinite(candidate.updatedAt) ||
    ("prompt" in candidate && typeof candidate.prompt !== "string")
  ) {
    return null;
  }
  const name = candidate.name.trim();
  // v1 entries did not have a prompt. Keep them editable, but do not expose
  // them to completion until the user explicitly chooses a prompt.
  const prompt = typeof candidate.prompt === "string" ? candidate.prompt.trim() : "";
  if (
    name.length === 0 ||
    name.length > MAX_TEMPLATE_NAME_LENGTH ||
    prompt.length > MAX_TEMPLATE_PROMPT_LENGTH ||
    (prompt.length > 0 && !TEMPLATE_PROMPT_PATTERN.test(prompt)) ||
    candidate.source.trim().length === 0 ||
    sourceBytes(candidate.source) > MAX_TEMPLATE_SOURCE_BYTES
  ) {
    return null;
  }
  return {
    id: candidate.id,
    name,
    prompt,
    language: candidate.language,
    source: candidate.source,
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
  };
}

function sortTemplates(templates: CodeTemplate[]): CodeTemplate[] {
  return templates.sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));
}

interface TemplateReadResult {
  templates: CodeTemplate[];
  error: boolean;
}

const READ_ERROR = "模板读取失败，未做任何更改。请检查浏览器存储或数据完整性。";

function readTemplates(userId: string, storage?: Pick<Storage, "getItem">): TemplateReadResult {
  try {
    const raw = (storage ?? window.localStorage).getItem(templateStorageKey(userId));
    if (!raw) return { templates: [], error: false };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { templates: [], error: true };
    const seen = new Set<string>();
    const templates: CodeTemplate[] = [];
    for (const value of parsed) {
      const template = parseTemplate(value);
      if (!template || seen.has(template.id)) continue;
      seen.add(template.id);
      templates.push(template);
    }
    return {
      templates: sortTemplates(templates).slice(0, MAX_TEMPLATES_PER_USER),
      error: false,
    };
  } catch {
    return { templates: [], error: true };
  }
}

export function loadTemplates(userId: string, storage?: Pick<Storage, "getItem">): CodeTemplate[] {
  // Opening the dialog remains best-effort. Mutations use readTemplates directly
  // so a read failure can never be mistaken for an empty list and overwritten.
  return readTemplates(userId, storage).templates;
}

function validateInput(
  input: TemplateInput,
  templates: CodeTemplate[],
  editingId: string | null,
): string | null {
  const name = input.name.trim();
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  if (!name) return "请输入模板名称。";
  if (name.length > MAX_TEMPLATE_NAME_LENGTH) {
    return `模板名称不能超过 ${MAX_TEMPLATE_NAME_LENGTH} 个字符。`;
  }
  if (!prompt) return "请输入模板提示词。";
  if (prompt.length > MAX_TEMPLATE_PROMPT_LENGTH) {
    return `模板提示词不能超过 ${MAX_TEMPLATE_PROMPT_LENGTH} 个字符。`;
  }
  if (!TEMPLATE_PROMPT_PATTERN.test(prompt)) {
    return "提示词需以字母、数字或下划线开头，只能包含字母、数字、下划线、连字符，以及 :: 或 . 分段或结尾。";
  }
  if (!input.source.trim()) return "模板代码不能为空。";
  if (sourceBytes(input.source) > MAX_TEMPLATE_SOURCE_BYTES) {
    return "模板代码不能超过 64 KiB。";
  }
  if (!isLanguage(input.language)) return "请选择支持的编程语言。";
  if (
    templates.some(
      (template) =>
        template.id !== editingId && template.language === input.language && template.name === name,
    )
  ) {
    return "当前语言已存在同名模板。";
  }
  if (
    templates.some(
      (template) =>
        template.id !== editingId &&
        template.language === input.language &&
        template.prompt === prompt,
    )
  ) {
    return "当前语言已存在相同提示词的模板。";
  }
  return null;
}

function writeTemplates(
  userId: string,
  templates: CodeTemplate[],
  storage: TemplateStorage,
): TemplateMutationResult | null {
  try {
    storage.setItem(templateStorageKey(userId), JSON.stringify(templates));
    return null;
  } catch {
    return { ok: false, error: STORAGE_ERROR };
  }
}

function newTemplateId(now: number): string {
  try {
    if (typeof globalThis.crypto?.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    // Fall through to a local-only identifier when a browser restricts crypto.
  }
  return `template-${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createTemplate(
  userId: string,
  input: TemplateInput,
  storage?: TemplateStorage,
  now: number = Date.now(),
  id?: string,
): TemplateMutationResult {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, error: STORAGE_ERROR };
  const read = readTemplates(userId, store);
  if (read.error) return { ok: false, error: READ_ERROR };
  const templates = read.templates;
  const validationError = validateInput(input, templates, null);
  if (validationError) return { ok: false, error: validationError };
  if (templates.length >= MAX_TEMPLATES_PER_USER) {
    return { ok: false, error: `最多保留 ${MAX_TEMPLATES_PER_USER} 个模板，请先删除不用的模板。` };
  }
  const template: CodeTemplate = {
    id: id && id.length > 0 ? id : newTemplateId(now),
    name: input.name.trim(),
    prompt: input.prompt.trim(),
    language: input.language,
    source: input.source,
    createdAt: now,
    updatedAt: now,
  };
  if (templates.some((item) => item.id === template.id)) {
    return { ok: false, error: "模板标识冲突，请重试。" };
  }
  const next = sortTemplates([...templates, template]);
  const failure = writeTemplates(userId, next, store);
  return failure ?? { ok: true, templates: next, template };
}

export function updateTemplate(
  userId: string,
  id: string,
  input: TemplateInput,
  storage?: TemplateStorage,
  now: number = Date.now(),
): TemplateMutationResult {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, error: STORAGE_ERROR };
  const read = readTemplates(userId, store);
  if (read.error) return { ok: false, error: READ_ERROR };
  const templates = read.templates;
  const existing = templates.find((template) => template.id === id);
  if (!existing) return { ok: false, error: "模板不存在或已被删除。" };
  const validationError = validateInput(input, templates, id);
  if (validationError) return { ok: false, error: validationError };
  const template: CodeTemplate = {
    ...existing,
    name: input.name.trim(),
    prompt: input.prompt.trim(),
    language: input.language,
    source: input.source,
    updatedAt: now,
  };
  const next = sortTemplates(templates.map((item) => (item.id === id ? template : item)));
  const failure = writeTemplates(userId, next, store);
  return failure ?? { ok: true, templates: next, template };
}

export function deleteTemplate(
  userId: string,
  id: string,
  storage?: TemplateStorage,
): TemplateMutationResult {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, error: STORAGE_ERROR };
  const read = readTemplates(userId, store);
  if (read.error) return { ok: false, error: READ_ERROR };
  const templates = read.templates;
  if (!templates.some((template) => template.id === id)) {
    return { ok: false, error: "模板不存在或已被删除。" };
  }
  const next = templates.filter((template) => template.id !== id);
  const failure = writeTemplates(userId, next, store);
  return failure ?? { ok: true, templates: next, template: null };
}
