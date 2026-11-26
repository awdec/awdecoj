const ALLOWED_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

const ALLOWED_MARKDOWN_TAGS = new Set([
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
  "code",
  "em",
  "strong",
  "del",
  "s",
  "a",
  "img",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "hr",
  "br",
  "span",
  "div",
  "input",
  "sup",
  "sub",
]);

const URL_PROPERTY_KEYS = new Set([
  "href",
  "src",
  "xlinkHref",
  "xlink:href",
  "action",
  "formAction",
  "formaction",
  "poster",
  "cite",
]);

const FORBIDDEN_POST_KATEX_TAGS = new Set(["script", "iframe", "object", "embed", "form", "base"]);

const SAFE_CLASS_PREFIXES = [
  "language-",
  "math-inline",
  "math-display",
  "contains-task-list",
  "task-list-item",
];

interface HastNode {
  type?: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function stripControlAndBidiChars(input: string, allowNewlines: boolean): string {
  const normalized = allowNewlines ? input.replace(/\r\n?/g, "\n") : input;
  let out = "";
  for (const ch of normalized) {
    const code = ch.codePointAt(0) ?? 0;
    const isBidi =
      code === 0x200e ||
      code === 0x200f ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069);
    if (isBidi) {
      continue;
    }
    if (ch === "\n" || ch === "\t") {
      out += allowNewlines ? ch : " ";
      continue;
    }
    if ((code >= 0x00 && code <= 0x1f) || code === 0x7f) {
      continue;
    }
    out += ch;
  }
  return out;
}

function safeFromCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) {
    return "";
  }
  return String.fromCodePoint(code);
}

function decodeBasicNumericEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex: string) =>
      safeFromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#([0-9]+);?/g, (_, dec: string) => safeFromCodePoint(Number.parseInt(dec, 10)));
}

/**
 * Whitelist URL sanitizer for Markdown links/images.
 * Allows http:, https:, mailto:, and relative paths; rejects javascript:, data:, vbscript:, etc.
 */
export function sanitizeUrl(rawUrl: string): string {
  const cleaned = stripControlAndBidiChars(rawUrl, false).trim();
  if (!cleaned || cleaned.startsWith("//")) {
    return "";
  }

  const decodedForCheck = stripControlAndBidiChars(decodeBasicNumericEntities(cleaned), false);
  const compact = decodedForCheck.replace(/\s+/g, "");
  if (!compact || compact.startsWith("//")) {
    return "";
  }

  const colon = compact.indexOf(":");
  if (colon === -1) {
    return cleaned;
  }
  const slash = compact.indexOf("/");
  const question = compact.indexOf("?");
  const hash = compact.indexOf("#");
  if (
    (slash !== -1 && colon > slash) ||
    (question !== -1 && colon > question) ||
    (hash !== -1 && colon > hash)
  ) {
    return cleaned;
  }

  const scheme = compact.slice(0, colon + 1).toLowerCase();
  if (ALLOWED_URL_PROTOCOLS.has(scheme)) {
    return cleaned;
  }
  return "";
}

/**
 * Sanitizes plain-text user fields (display name, bio, invitation note, tag name).
 */
export function sanitizePlainText(raw: string, options: { allowNewlines?: boolean } = {}): string {
  const allowNewlines = options.allowNewlines ?? false;
  let cleaned = stripControlAndBidiChars(raw, allowNewlines);
  cleaned = cleaned.replace(/<script\b[^>]*>[\s\S]*?(?:<\/script\s*>|$)/gi, "");
  cleaned = cleaned.replace(/<style\b[^>]*>[\s\S]*?(?:<\/style\s*>|$)/gi, "");
  cleaned = cleaned.replace(/<\/?[a-zA-Z!?/][^>]*>/g, "");
  cleaned = cleaned.replace(
    /<\/?(?:script|style|iframe|object|embed|svg|math|img|a|div|span|form|input|link|meta|base)\b[^>\n]*$/gi,
    "",
  );
  cleaned = cleaned.replace(/\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  cleaned = cleaned.replace(
    /(?:j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t|v\s*b\s*s\s*c\s*r\s*i\s*p\s*t)\s*:/gi,
    "",
  );
  cleaned = cleaned.replace(
    /\bdata\s*:\s*(?:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:[;,][a-z0-9=+-]*)?|[,;])/gi,
    "",
  );
  if (!allowNewlines) {
    cleaned = cleaned.replace(/\s+/g, " ");
  }
  return cleaned.trim();
}

function filterSafeClassNames(rawClass: unknown): string[] | undefined {
  const list = Array.isArray(rawClass)
    ? rawClass.filter((item): item is string => typeof item === "string")
    : typeof rawClass === "string"
      ? rawClass.split(/\s+/)
      : [];
  const kept = list.filter((cls) => SAFE_CLASS_PREFIXES.some((prefix) => cls.startsWith(prefix)));
  return kept.length > 0 ? kept : undefined;
}

function sanitizeMarkdownElement(node: HastNode): boolean {
  const tag = node.tagName?.toLowerCase() ?? "";
  if (!ALLOWED_MARKDOWN_TAGS.has(tag)) {
    return false;
  }

  const rawProps = isRecord(node.properties) ? node.properties : {};
  const nextProps: Record<string, unknown> = {};

  const safeClasses = filterSafeClassNames(rawProps.className);
  if (safeClasses) {
    nextProps.className = safeClasses;
  }
  if (typeof rawProps.title === "string") {
    nextProps.title = sanitizePlainText(rawProps.title);
  }
  if (typeof rawProps.id === "string" && rawProps.id.startsWith("user-content-")) {
    nextProps.id = rawProps.id;
  }
  if (typeof rawProps.dir === "string" && (rawProps.dir === "ltr" || rawProps.dir === "rtl")) {
    nextProps.dir = rawProps.dir;
  }

  if (tag === "a") {
    if (typeof rawProps.href === "string") {
      const safeHref = sanitizeUrl(rawProps.href);
      if (safeHref) {
        nextProps.href = safeHref;
      }
    }
    if (rawProps.target === "_blank") {
      nextProps.target = "_blank";
      nextProps.rel = ["noopener", "noreferrer"];
    }
  } else if (tag === "img") {
    const safeSrc = typeof rawProps.src === "string" ? sanitizeUrl(rawProps.src) : "";
    if (!safeSrc) {
      return false;
    }
    nextProps.src = safeSrc;
    if (typeof rawProps.alt === "string") {
      nextProps.alt = sanitizePlainText(rawProps.alt);
    }
  } else if (tag === "th" || tag === "td") {
    if (typeof rawProps.align === "string") {
      nextProps.align = rawProps.align;
    }
    if (typeof rawProps.colSpan === "number") {
      nextProps.colSpan = rawProps.colSpan;
    }
    if (typeof rawProps.rowSpan === "number") {
      nextProps.rowSpan = rawProps.rowSpan;
    }
  } else if (tag === "ol") {
    if (typeof rawProps.start === "number") {
      nextProps.start = rawProps.start;
    }
  } else if (tag === "input") {
    if (rawProps.type !== "checkbox") {
      return false;
    }
    nextProps.type = "checkbox";
    nextProps.disabled = true;
    nextProps.checked = Boolean(rawProps.checked);
  }

  node.properties = nextProps;
  return true;
}

function sanitizeHastChildren(children: HastNode[] | undefined): HastNode[] | undefined {
  if (!Array.isArray(children)) {
    return children;
  }
  const kept: HastNode[] = [];
  for (const child of children) {
    if (!child || typeof child !== "object") {
      continue;
    }
    if (child.type === "raw" || child.type === "comment") {
      continue;
    }
    if (child.type === "element") {
      if (!sanitizeMarkdownElement(child)) {
        continue;
      }
    }
    if (Array.isArray(child.children)) {
      child.children = sanitizeHastChildren(child.children);
    }
    kept.push(child);
  }
  return kept;
}

/**
 * Rehype plugin that strips raw HTML nodes, non-whitelisted tags, event attributes,
 * and unsafe URL protocols before KaTeX rendering.
 */
export function rehypeSanitizeProblemMarkdown(): (tree: unknown) => void {
  return (tree: unknown) => {
    if (!isRecord(tree)) {
      return;
    }
    const root = tree as HastNode;
    if (Array.isArray(root.children)) {
      root.children = sanitizeHastChildren(root.children);
    }
  };
}

function verifyChildrenNoUnsafe(children: HastNode[] | undefined): HastNode[] | undefined {
  if (!Array.isArray(children)) {
    return children;
  }
  const kept: HastNode[] = [];
  for (const child of children) {
    if (!child || typeof child !== "object") {
      continue;
    }
    if (child.type === "raw" || child.type === "comment") {
      continue;
    }
    if (child.type === "element") {
      const tag = child.tagName?.toLowerCase() ?? "";
      if (FORBIDDEN_POST_KATEX_TAGS.has(tag)) {
        continue;
      }
      if (isRecord(child.properties)) {
        for (const key of Object.keys(child.properties)) {
          if (/^on/i.test(key) || key === "srcDoc" || key === "srcdoc") {
            delete child.properties[key];
            continue;
          }
          if (URL_PROPERTY_KEYS.has(key)) {
            const val = child.properties[key];
            if (typeof val !== "string" || sanitizeUrl(val) === "") {
              delete child.properties[key];
            }
          }
        }
      }
    }
    if (Array.isArray(child.children)) {
      child.children = verifyChildrenNoUnsafe(child.children);
    }
    kept.push(child);
  }
  return kept;
}

/**
 * Post-KaTeX defense-in-depth pass ensuring no script, event attribute, or dangerous URL
 * exists in the final HAST tree.
 */
export function rehypeVerifyNoUnsafe(): (tree: unknown) => void {
  return (tree: unknown) => {
    if (!isRecord(tree)) {
      return;
    }
    const root = tree as HastNode;
    if (Array.isArray(root.children)) {
      root.children = verifyChildrenNoUnsafe(root.children);
    }
  };
}
