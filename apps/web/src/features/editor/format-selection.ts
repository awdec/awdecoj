/**
 * Helpers that keep the user's place in the document when a formatter rewrites
 * it. Formatters (clang-format / ruff) overwhelmingly change whitespace only, so
 * non-whitespace characters are a stable anchor for mapping cursor offsets.
 */

export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

function isWhitespace(char: string | undefined): boolean {
  return char === " " || char === "\t" || char === "\n" || char === "\r" || char === "\f";
}

/**
 * Smallest single replacement turning `original` into `formatted`, obtained by
 * trimming the common prefix and suffix. Dispatching this instead of a full
 * replacement keeps untouched regions (and their folds/marks) intact.
 */
export function formatChange(original: string, formatted: string): TextChange | null {
  if (original === formatted) return null;
  const maxPrefix = Math.min(original.length, formatted.length);
  let prefix = 0;
  while (prefix < maxPrefix && original.charCodeAt(prefix) === formatted.charCodeAt(prefix)) {
    prefix += 1;
  }
  const maxSuffix = maxPrefix - prefix;
  let suffix = 0;
  while (
    suffix < maxSuffix &&
    original.charCodeAt(original.length - 1 - suffix) ===
      formatted.charCodeAt(formatted.length - 1 - suffix)
  ) {
    suffix += 1;
  }
  return {
    from: prefix,
    to: original.length - suffix,
    insert: formatted.slice(prefix, formatted.length - suffix),
  };
}

/**
 * Map an offset in `original` to the equivalent offset in `formatted`.
 *
 * - Cursor right after a token stays right after that token.
 * - Cursor in whitespace directly before a token stays directly before it,
 *   even if the formatter changed the indentation.
 * - Cursor between two adjacent tokens (e.g. `{|int`) sticks to the left token
 *   by default; `assoc = 1` sticks it to the right token instead, which is what
 *   the start of a selection needs when the formatter inserts whitespace there.
 * - Cursor inside a pure whitespace run (blank line, trailing spaces) keeps its
 *   line/column within the run as far as the formatted run allows.
 */
export function mapFormattedOffset(
  original: string,
  formatted: string,
  offset: number,
  assoc: -1 | 1 = -1,
): number {
  const pos = Math.max(0, Math.min(offset, original.length));

  let anchors = 0;
  for (let i = 0; i < pos; i += 1) {
    if (!isWhitespace(original[i])) anchors += 1;
  }

  // Offset in `formatted` right after its `anchors`-th non-whitespace char.
  let mapped = 0;
  if (anchors > 0) {
    let seen = 0;
    let i = 0;
    for (; i < formatted.length; i += 1) {
      if (!isWhitespace(formatted[i])) {
        seen += 1;
        if (seen === anchors) break;
      }
    }
    if (seen < anchors) return formatted.length;
    mapped = i + 1;
  }

  let runEnd = mapped;
  while (runEnd < formatted.length && isWhitespace(formatted[runEnd])) runEnd += 1;

  const leftIsWhitespace = pos > 0 && isWhitespace(original[pos - 1]);
  const rightIsToken = pos < original.length && !isWhitespace(original[pos]);
  if (!leftIsWhitespace) return assoc === 1 && rightIsToken ? runEnd : mapped;
  if (rightIsToken) return runEnd;

  let runStart = pos;
  while (runStart > 0 && isWhitespace(original[runStart - 1])) runStart -= 1;
  const before = original.slice(runStart, pos);
  const newlines = before.split("\n").length - 1;
  const column = before.length - (before.lastIndexOf("\n") + 1);

  let cursor = mapped;
  for (let crossed = 0; crossed < newlines;) {
    const next = formatted.indexOf("\n", cursor);
    if (next === -1 || next >= runEnd) break;
    cursor = next + 1;
    crossed += 1;
  }
  let lineEnd = cursor;
  while (lineEnd < runEnd && formatted[lineEnd] !== "\n") lineEnd += 1;
  return Math.min(cursor + column, lineEnd);
}
