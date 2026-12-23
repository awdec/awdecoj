import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { indentWithTab, isolateHistory } from "@codemirror/commands";
import { HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { Compartment, EditorSelection, EditorState, Prec, type Extension } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap } from "@codemirror/view";
import { basicSetup } from "codemirror";

import { useTheme } from "@/components/theme-provider";
import type { Language } from "@/features/submissions/types";
import { competitionCompletionExtension } from "./completions";
import { formatChange, mapFormattedOffset } from "./format-selection";
import type { CodeTemplate } from "./templates";

// 覆盖 basicSetup 默认浅色高亮中的低对比色（如注释 #940、特殊字符串 #e40），全部满足 AA 对比度。
const lightHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: "#6d28d9", fontWeight: "600" },
  { tag: [tags.controlKeyword, tags.operatorKeyword], color: "#6d28d9", fontWeight: "600" },
  { tag: [tags.string, tags.special(tags.string), tags.regexp, tags.escape], color: "#0f766e" },
  { tag: [tags.number, tags.bool, tags.atom], color: "#92400e" },
  { tag: tags.comment, color: "#596579", fontStyle: "italic" },
  { tag: [tags.typeName, tags.className, tags.namespace], color: "#0369a1" },
  {
    tag: [
      tags.definition(tags.variableName),
      tags.function(tags.variableName),
      tags.propertyName,
      tags.definition(tags.propertyName),
    ],
    color: "#1d4ed8",
  },
  { tag: [tags.meta, tags.processingInstruction], color: "#9a3412" },
  { tag: tags.macroName, color: "#9a3412" },
  { tag: tags.self, color: "#0e7490" },
  { tag: tags.invalid, color: "#dc2626" },
]);
const lightHighlightExtension = syntaxHighlighting(lightHighlightStyle);

const editorTheme = EditorView.theme({
  "&.cm-editor": {
    height: "100%",
    backgroundColor: "var(--editor-bg)",
    color: "var(--foreground)",
    fontSize: "var(--editor-font-size, 14px)",
  },
  ".cm-scroller": {
    fontFamily: "var(--font-mono)",
    lineHeight: "1.65",
  },
  ".cm-content": {
    padding: "14px 0",
    caretColor: "var(--primary)",
  },
  ".cm-line": {
    padding: "0 16px",
  },
  ".cm-activeLine": {
    backgroundColor: "color-mix(in oklch, var(--primary) 7%, transparent)",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-panels": {
    backgroundColor: "var(--editor-bg)",
    color: "var(--card-foreground)",
  },
});

async function loadLanguageExtension(language: Language): Promise<Extension> {
  if (language === "python3") {
    const mod = await import("./python-language");
    return mod.pythonLanguageSupport();
  }
  const mod = await import("@codemirror/lang-cpp");
  return mod.cpp();
}

export type FormatStatus = "idle" | "formatting" | "success" | "error";

export interface CodeEditorHandle {
  formatAndSave: () => Promise<boolean>;
  /** Prefetch the current language's WASM formatter without formatting. */
  warmFormatter: () => void;
  focus: () => void;
}

export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  fontSize: number;
  language?: Language;
  templates?: readonly CodeTemplate[];
  ariaLabel?: string;
  onSubmitShortcut?: () => void;
  onSaveShortcut?: (source: string) => void;
  onFormatStatusChange?: (status: FormatStatus, message?: string) => void;
  onReadyChange?: (ready: boolean) => void;
  languageLoader?: (language: Language) => Promise<Extension>;
}

const defaultLanguageLoader = (language: Language) => loadLanguageExtension(language);

const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function CodeEditor(
  {
    value,
    onChange,
    fontSize,
    language = "cpp20",
    templates,
    ariaLabel,
    onSubmitShortcut,
    onSaveShortcut,
    onFormatStatusChange,
    onReadyChange,
    languageLoader = defaultLanguageLoader,
  },
  ref,
) {
  const { theme } = useTheme();
  const [languageLoadError, setLanguageLoadError] = useState(false);
  const [languageRetry, setLanguageRetry] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSubmitShortcutRef = useRef(onSubmitShortcut);
  const onSaveShortcutRef = useRef(onSaveShortcut);
  const onFormatStatusChangeRef = useRef(onFormatStatusChange);
  const onReadyChangeRef = useRef(onReadyChange);
  const languageRef = useRef(language);
  const formattingRef = useRef(false);
  const formatGenerationRef = useRef(0);
  const formatQueuedRef = useRef<{ language: Language; generation: number } | null>(null);
  const activeFormatRef = useRef<{
    source: string;
    language: Language;
    generation: number;
  } | null>(null);
  const formatAndSaveRef = useRef<(() => Promise<boolean>) | null>(null);
  // Languages whose formatter warm-up has been requested. `formatterWantedRef`
  // records that the user showed intent to edit, so a later language switch
  // warms the new formatter too.
  const warmedLanguagesRef = useRef(new Set<Language>());
  const formatterWantedRef = useRef(false);
  const themeCompartmentRef = useRef(new Compartment());
  const languageCompartmentRef = useRef(new Compartment());
  const completionCompartmentRef = useRef(new Compartment());
  const ariaCompartmentRef = useRef(new Compartment());
  const initialValueRef = useRef(value);
  const initialThemeRef = useRef(theme);
  const initialAriaLabelRef = useRef(ariaLabel);
  const initialLanguageRef = useRef(language);
  const initialTemplatesRef = useRef(templates);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onSubmitShortcutRef.current = onSubmitShortcut;
  }, [onSubmitShortcut]);

  useEffect(() => {
    onSaveShortcutRef.current = onSaveShortcut;
  }, [onSaveShortcut]);

  useEffect(() => {
    onFormatStatusChangeRef.current = onFormatStatusChange;
  }, [onFormatStatusChange]);

  useEffect(() => {
    onReadyChangeRef.current = onReadyChange;
  }, [onReadyChange]);

  const warmFormatter = useCallback(() => {
    formatterWantedRef.current = true;
    const target = languageRef.current;
    if (warmedLanguagesRef.current.has(target)) return;
    warmedLanguagesRef.current.add(target);
    void import("./formatter")
      .then((formatter) => formatter.preloadFormatter(target))
      .catch(() => {
        // Allow a later focus to retry; the explicit format reports errors.
        warmedLanguagesRef.current.delete(target);
      });
  }, []);

  useEffect(() => {
    if (languageRef.current === language) return;
    languageRef.current = language;
    formatGenerationRef.current += 1;
    // A queued shortcut belongs to the language in which it was pressed. Do
    // not let an older language's queue format the newly selected document.
    formatQueuedRef.current = null;
    if (formatterWantedRef.current) warmFormatter();
  }, [language, warmFormatter]);

  const formatAndSave = useCallback(async (): Promise<boolean> => {
    const view = viewRef.current;
    if (!view) return false;

    if (formattingRef.current) {
      const latestSource = view.state.doc.toString();
      const latestLanguage = languageRef.current;
      const generation = formatGenerationRef.current;
      // A repeated shortcut is an explicit save request, not a no-op. Persist
      // the latest text now, then serialize one more format after the active call.
      onSaveShortcutRef.current?.(latestSource);
      const active = activeFormatRef.current;
      if (
        !active ||
        active.source !== latestSource ||
        active.language !== latestLanguage ||
        active.generation !== generation
      ) {
        formatQueuedRef.current = { language: latestLanguage, generation };
      }
      return true;
    }

    const readQueuedFormat = (): { language: Language; generation: number } | null =>
      formatQueuedRef.current;
    const hasCurrentQueuedFormat = (): boolean => {
      const queued = readQueuedFormat();
      return (
        queued !== null &&
        queued.language === languageRef.current &&
        queued.generation === formatGenerationRef.current
      );
    };
    const original = view.state.doc.toString();
    const requestLanguage = languageRef.current;
    const requestGeneration = formatGenerationRef.current;
    formattingRef.current = true;
    formatQueuedRef.current = null;
    activeFormatRef.current = {
      source: original,
      language: requestLanguage,
      generation: requestGeneration,
    };
    onFormatStatusChangeRef.current?.("formatting");
    let formatter: typeof import("./formatter") | null = null;

    try {
      // Keep both the formatter JS and its multi-MiB WASM binary out of the
      // initial editor load. They are fetched only after an explicit action.
      formatter = await import("./formatter");
      const formatted = await formatter.formatSource(original, requestLanguage);
      if (viewRef.current !== view) return false;
      if (
        languageRef.current !== requestLanguage ||
        formatGenerationRef.current !== requestGeneration
      ) {
        if (!hasCurrentQueuedFormat()) {
          onFormatStatusChangeRef.current?.("error", "语言已切换，请重新格式化；原文已保留。");
        }
        return false;
      }
      if (view.state.doc.toString() !== original) {
        if (!hasCurrentQueuedFormat()) {
          onFormatStatusChangeRef.current?.(
            "error",
            "格式化期间代码已修改，请重新格式化；新修改未被覆盖。",
          );
        }
        return false;
      }

      const change = formatChange(original, formatted);
      if (change) {
        // Replacing the whole document would collapse every selection to the
        // replaced range's edge (the document start). Map each range through
        // the formatting instead so the caret stays at the same code position.
        const { ranges, mainIndex } = view.state.selection;
        const map = (offset: number, assoc: -1 | 1) =>
          mapFormattedOffset(original, formatted, offset, assoc);
        view.dispatch({
          changes: change,
          selection: EditorSelection.create(
            ranges.map((range) => {
              if (range.empty) return EditorSelection.cursor(map(range.head, -1));
              // Shrink-wrap non-empty selections around the same tokens so
              // inserted whitespace at either edge is not pulled in.
              const from = map(range.from, 1);
              const to = Math.max(from, map(range.to, -1));
              return range.head < range.anchor
                ? EditorSelection.range(to, from)
                : EditorSelection.range(from, to);
            }),
            mainIndex,
          ),
          scrollIntoView: true,
          userEvent: "input.format",
          // Keep formatting as its own undo step instead of merging it with
          // the keystrokes typed right before Ctrl/Cmd+S.
          annotations: isolateHistory.of("full"),
        });
      }
      onSaveShortcutRef.current?.(formatted);
      onFormatStatusChangeRef.current?.("success", "格式化完成");
      return true;
    } catch (error) {
      // Saving a local draft is safe even when parsing fails. Do it only if the
      // editor still contains the exact source and language that was requested;
      // newer edits must never be overwritten by an older formatter operation.
      if (
        viewRef.current === view &&
        languageRef.current === requestLanguage &&
        formatGenerationRef.current === requestGeneration &&
        view.state.doc.toString() === original
      ) {
        onSaveShortcutRef.current?.(original);
      }
      if (!hasCurrentQueuedFormat()) {
        onFormatStatusChangeRef.current?.(
          "error",
          formatter
            ? formatter.formatterErrorMessage(error)
            : "格式化器加载失败，请稍后重试；原文已保留。",
        );
      }
      return false;
    } finally {
      const queued = readQueuedFormat();
      const shouldRunQueued =
        queued !== null &&
        viewRef.current === view &&
        queued.language === languageRef.current &&
        queued.generation === formatGenerationRef.current;
      formattingRef.current = false;
      activeFormatRef.current = null;
      formatQueuedRef.current = null;
      if (shouldRunQueued) void formatAndSaveRef.current?.();
    }
  }, []);

  useEffect(() => {
    formatAndSaveRef.current = formatAndSave;
  }, [formatAndSave]);

  const focus = useCallback(() => {
    viewRef.current?.focus();
  }, []);

  useImperativeHandle(ref, () => ({ formatAndSave, warmFormatter, focus }), [
    formatAndSave,
    warmFormatter,
    focus,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const state = EditorState.create({
      doc: initialValueRef.current,
      extensions: [
        basicSetup,
        completionCompartmentRef.current.of(
          competitionCompletionExtension(initialLanguageRef.current, initialTemplatesRef.current),
        ),
        languageCompartmentRef.current.of([]),
        EditorState.tabSize.of(4),
        indentUnit.of("    "),
        themeCompartmentRef.current.of(
          initialThemeRef.current === "dark" ? oneDark : lightHighlightExtension,
        ),
        editorTheme,
        Prec.high(
          keymap.of([
            {
              key: "Mod-s",
              run: () => {
                // 未提供保存回调的调用方（如标程验题）不应在 Ctrl+S 时静默格式化源码；
                // 仍返回 true 拦截浏览器默认的网页另存弹窗。
                if (onSaveShortcutRef.current) {
                  void formatAndSave();
                }
                return true;
              },
            },
            indentWithTab,
            {
              key: "Mod-Enter",
              run: () => {
                const submit = onSubmitShortcutRef.current;
                // Admin/simple editors without a submit action keep CodeMirror's
                // default Mod-Enter blank-line behavior.
                if (!submit) return false;
                submit();
                return true;
              },
            },
          ]),
        ),
        EditorView.domEventHandlers({
          focus: () => {
            // Only editors with Ctrl/Cmd+S formatting benefit from the warm-up;
            // read-only or admin editors should not pull multi-MiB WASM.
            if (onSaveShortcutRef.current) warmFormatter();
            return false;
          },
        }),
        ariaCompartmentRef.current.of(
          EditorView.contentAttributes.of({
            "aria-label": initialAriaLabelRef.current ?? "代码编辑器",
            "aria-keyshortcuts": "Control+S Meta+S Control+Enter Meta+Enter",
            spellcheck: "false",
            autocapitalize: "off",
            autocomplete: "off",
          }),
        ),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: container });
    viewRef.current = view;
    onReadyChangeRef.current?.(true);

    return () => {
      onReadyChangeRef.current?.(false);
      view.destroy();
      viewRef.current = null;
    };
  }, [formatAndSave, warmFormatter]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: completionCompartmentRef.current.reconfigure(
        competitionCompletionExtension(language, templates),
      ),
    });
  }, [language, templates]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    let cancelled = false;
    setLanguageLoadError(false);
    // 先清掉旧语言的语法树，避免加载窗口内用旧解析器错误着色新语言。
    view.dispatch({ effects: languageCompartmentRef.current.reconfigure([]) });
    void languageLoader(language)
      .then((extension) => {
        if (cancelled || viewRef.current !== view) {
          return;
        }
        view.dispatch({
          effects: languageCompartmentRef.current.reconfigure(extension),
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLanguageLoadError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [language, languageRetry, languageLoader]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: ariaCompartmentRef.current.reconfigure(
        EditorView.contentAttributes.of({
          "aria-label": ariaLabel ?? "代码编辑器",
          "aria-keyshortcuts": "Control+S Meta+S Control+Enter Meta+Enter",
          spellcheck: "false",
          autocapitalize: "off",
          autocomplete: "off",
        }),
      ),
    });
  }, [ariaLabel]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: themeCompartmentRef.current.reconfigure(
        theme === "dark" ? oneDark : lightHighlightExtension,
      ),
    });
  }, [theme]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-editor">
      <div
        ref={containerRef}
        className="h-full w-full overflow-hidden"
        style={{ "--editor-font-size": `${fontSize}px` } as CSSProperties}
      />
      {languageLoadError ? (
        <div
          role="alert"
          className="absolute right-3 top-3 z-20 flex items-center gap-3 rounded-lg border border-warning/35 bg-popover/95 px-3 py-1.5 text-xs text-popover-foreground shadow-md"
        >
          <span>语法高亮加载失败，仍可正常编辑与格式化</span>
          <button
            type="button"
            onClick={() => setLanguageRetry((count) => count + 1)}
            className="shrink-0 font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="sr-only">重试语法高亮</span>
            <span aria-hidden="true">重试</span>
          </button>
        </div>
      ) : null}
    </div>
  );
});

export default CodeEditor;
