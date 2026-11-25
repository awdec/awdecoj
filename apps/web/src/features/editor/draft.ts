export const LANGUAGE = "cpp20" as const;
export type Language = typeof LANGUAGE;

export interface Draft {
  source: string;
  updatedAt: number;
}

export function draftKey(problemId: number, language: Language = LANGUAGE): string {
  return `modern-oj:draft:${problemId}:${language}`;
}

export function loadDraft(
  problemId: number,
  storage: Pick<Storage, "getItem"> = window.localStorage,
): Draft | null {
  try {
    const raw = storage.getItem(draftKey(problemId));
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
  } catch {
    return null;
  }
}

export function saveDraft(
  problemId: number,
  source: string,
  storage: Pick<Storage, "setItem"> = window.localStorage,
  now: number = Date.now(),
): Draft | null {
  const draft: Draft = { source, updatedAt: now };
  try {
    storage.setItem(draftKey(problemId), JSON.stringify(draft));
    return draft;
  } catch {
    return null;
  }
}

export function clearDraft(
  problemId: number,
  storage: Pick<Storage, "removeItem"> = window.localStorage,
): void {
  try {
    storage.removeItem(draftKey(problemId));
  } catch {
    // Clearing a draft is best-effort.
  }
}
