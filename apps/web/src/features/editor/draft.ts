import type { Language } from "@/features/submissions/types";

export const LANGUAGE = "cpp20" as const;
export type { Language };

export interface Draft {
  source: string;
  updatedAt: number;
}

export function draftKey(userId: string, slug: string, language: Language = LANGUAGE): string {
  return `modern-oj:draft:v3:${userId}:${slug}:${language}`;
}

function parseDraftJSON(raw: string | null): Draft | null {
  if (!raw) {
    return null;
  }
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const candidate = parsed as Record<string, unknown>;
  if (typeof candidate.source !== "string" || typeof candidate.updatedAt !== "number") {
    return null;
  }
  return { source: candidate.source, updatedAt: candidate.updatedAt };
}

export function loadDraft(
  userId: string,
  slug: string,
  storage?: Pick<Storage, "getItem">,
  language: Language = LANGUAGE,
): Draft | null {
  try {
    const store = storage ?? window.localStorage;
    return parseDraftJSON(store.getItem(draftKey(userId, slug, language)));
  } catch {
    return null;
  }
}

export function saveDraft(
  userId: string,
  slug: string,
  source: string,
  storage?: Pick<Storage, "setItem">,
  now: number = Date.now(),
  language: Language = LANGUAGE,
): Draft | null {
  const draft: Draft = { source, updatedAt: now };
  try {
    (storage ?? window.localStorage).setItem(
      draftKey(userId, slug, language),
      JSON.stringify(draft),
    );
    return draft;
  } catch {
    return null;
  }
}

export function clearDraft(
  userId: string,
  slug: string,
  storage?: Pick<Storage, "removeItem">,
  language: Language = LANGUAGE,
): void {
  try {
    const store = storage ?? window.localStorage;
    store.removeItem(draftKey(userId, slug, language));
  } catch {
    // Clearing a draft is best-effort.
  }
}
