import type { Language } from "@/features/submissions/types";

type ClangModule = typeof import("@wasm-fmt/clang-format/web");
type RuffModule = typeof import("@wasm-fmt/ruff_fmt/web");

export class FormatterLoadError extends Error {
  constructor() {
    super("Formatter load failed");
    this.name = "FormatterLoadError";
  }
}

async function loadFormatter<T>(loader: () => Promise<T>): Promise<T> {
  try {
    return await loader();
  } catch {
    throw new FormatterLoadError();
  }
}

function cachedLoader<T>(loader: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    if (!pending) {
      pending = loader().catch((error: unknown) => {
        // A transient WASM fetch/initialization failure should be retryable.
        pending = null;
        throw error;
      });
    }
    return pending;
  };
}

const loadClang = cachedLoader(async (): Promise<ClangModule> => {
  const [module, wasm] = await Promise.all([
    import("@wasm-fmt/clang-format/web"),
    import("@wasm-fmt/clang-format/wasm?url"),
  ]);
  await module.default(wasm.default);
  return module;
});

const loadRuff = cachedLoader(async (): Promise<RuffModule> => {
  const [module, wasm] = await Promise.all([
    import("@wasm-fmt/ruff_fmt/web"),
    import("@wasm-fmt/ruff_fmt/wasm?url"),
  ]);
  await module.default(wasm.default);
  return module;
});

/**
 * Start fetching and compiling the WASM formatter for `language` ahead of an
 * explicit format request. The multi-MiB binary dominates first-format latency
 * on low-bandwidth deployments, so warming it while the user is typing hides
 * that cost. Failures are swallowed: `cachedLoader` resets, and the explicit
 * format call will retry and surface a proper error message.
 */
export function preloadFormatter(language: Language): void {
  const loader = language === "python3" ? loadRuff : loadClang;
  loader().catch(() => undefined);
}

/**
 * Format in the browser only. The WASM modules are dynamically imported by the
 * caller's lazy formatter chunk and are never sent to the API or judge worker.
 */
export async function formatSource(source: string, language: Language): Promise<string> {
  if (!source.trim()) return source;

  if (language === "python3") {
    const module = await loadFormatter(loadRuff);
    const formatted = module.format(source, "main.py", {
      indent_style: "space",
      indent_width: 4,
      line_width: 100,
      line_ending: "lf",
    });
    return formatted.trim() ? formatted : source;
  }

  const module = await loadFormatter(loadClang);
  const formatted = module.format(
    source,
    "main.cpp",
    JSON.stringify({
      BasedOnStyle: "LLVM",
      IndentWidth: 4,
      ColumnLimit: 100,
      DerivePointerAlignment: false,
      PointerAlignment: "Left",
    }),
  );
  return formatted.trim() ? formatted : source;
}

export function formatterErrorMessage(error: unknown): string {
  if (error instanceof FormatterLoadError) {
    return "格式化器加载失败，请检查网络连接后重试；原文已保留。";
  }
  // Formatter parser errors can contain fragments of the user's source. Keep the
  // UI actionable without reflecting those fragments into logs or other panels.
  return "格式化失败，请检查代码语法后重试；原文已保留。";
}
