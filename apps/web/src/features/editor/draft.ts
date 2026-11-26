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

export interface DraftSummary {
  slug: string;
  language: Language;
  updatedAt: number;
  sourceLength: number;
}

const DRAFT_PREFIX = "modern-oj:draft:v3:";
const DRAFT_LANGUAGES: readonly Language[] = ["cpp20", "python3"];

// Lists every draft this user saved in this browser. Drafts deliberately live only in localStorage,
// so keys are scanned rather than indexed; malformed or foreign entries are skipped, never thrown.
export function listDrafts(
  userId: string,
  storage: Pick<Storage, "length" | "key" | "getItem">,
): DraftSummary[] {
  const prefix = `${DRAFT_PREFIX}${userId}:`;
  const drafts: DraftSummary[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const [slug, language, ...extra] = key.slice(prefix.length).split(":");
    if (!slug || extra.length > 0) continue;
    if (!DRAFT_LANGUAGES.includes(language as Language)) continue;
    let draft: Draft | null = null;
    try {
      draft = parseDraftJSON(storage.getItem(key));
    } catch {
      // Corrupted JSON in one key must not hide the user's other drafts.
    }
    if (!draft || draft.source.trim() === "") continue;
    drafts.push({
      slug,
      language: language as Language,
      updatedAt: draft.updatedAt,
      sourceLength: draft.source.length,
    });
  }
  // Most recently edited first so "continue where you left off" is the top entry.
  return drafts.sort((a, b) => b.updatedAt - a.updatedAt);
}
