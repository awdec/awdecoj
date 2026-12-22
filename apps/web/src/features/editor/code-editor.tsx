import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
} from "react";
import { indentWithTab } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { Compartment, EditorState, Prec, type Extension } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap } from "@codemirror/view";
import { basicSetup } from "codemirror";

import { useTheme } from "@/components/theme-provider";
import type { Language } from "@/features/submissions/types";
import { competitionCompletionExtension } from "./completions";

const editorTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "transparent",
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
  ".cm-gutters": {
    backgroundColor: "transparent",
    borderRight: "1px solid var(--border)",
    color: "var(--muted-foreground)",
  },
  ".cm-activeLine": {
    backgroundColor: "color-mix(in oklch, var(--primary) 6%, transparent)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
  },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
    backgroundColor: "color-mix(in oklch, var(--primary) 22%, transparent)",
  },
  "&.cm-focused": {
    outline: "none",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--popover)",
    border: "1px solid var(--border)",
    color: "var(--popover-foreground)",
  },
  ".cm-panels": {
    backgroundColor: "var(--card)",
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
  insertText: (text: string) => boolean;
  focus: () => void;
}

export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  fontSize: number;
  language?: Language;
  ariaLabel?: string;
  onSubmitShortcut?: () => void;
  onSaveShortcut?: (source: string) => void;
  onFormatStatusChange?: (status: FormatStatus, message?: string) => void;
  onReadyChange?: (ready: boolean) => void;
}

const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(function CodeEditor(
  {
    value,
    onChange,
    fontSize,
    language = "cpp20",
    ariaLabel,
    onSubmitShortcut,
    onSaveShortcut,
    onFormatStatusChange,
    onReadyChange,
  },
  ref,
) {
  const { theme } = useTheme();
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
  const themeCompartmentRef = useRef(new Compartment());
  const languageCompartmentRef = useRef(new Compartment());
  const completionCompartmentRef = useRef(new Compartment());
  const ariaCompartmentRef = useRef(new Compartment());
  const initialValueRef = useRef(value);
  const initialThemeRef = useRef(theme);
  const initialAriaLabelRef = useRef(ariaLabel);
  const initialLanguageRef = useRef(language);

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

  useEffect(() => {
    if (languageRef.current === language) return;
    languageRef.current = language;
    formatGenerationRef.current += 1;
    // A queued shortcut belongs to the language in which it was pressed. Do
    // not let an older language's queue format the newly selected document.
    formatQueuedRef.current = null;
  }, [language]);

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

      if (formatted !== original) {
        view.dispatch({
          changes: { from: 0, to: original.length, insert: formatted },
          scrollIntoView: true,
          userEvent: "input.format",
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

  const insertText = useCallback((text: string): boolean => {
    const view = viewRef.current;
    if (!view) return false;
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: text },
      selection: { anchor: from + text.length },
      scrollIntoView: true,
      userEvent: "input.type",
    });
    return true;
  }, []);

  const focus = useCallback(() => {
    viewRef.current?.focus();
  }, []);

  useImperativeHandle(ref, () => ({ formatAndSave, insertText, focus }), [
    formatAndSave,
    insertText,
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
          competitionCompletionExtension(initialLanguageRef.current),
        ),
        languageCompartmentRef.current.of([]),
        EditorState.tabSize.of(4),
        indentUnit.of("    "),
        themeCompartmentRef.current.of(initialThemeRef.current === "dark" ? oneDark : []),
        editorTheme,
        Prec.high(
          keymap.of([
            {
              key: "Mod-s",
              run: () => {
                void formatAndSave();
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
  }, [formatAndSave]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }
    view.dispatch({
      effects: completionCompartmentRef.current.reconfigure(
        competitionCompletionExtension(language),
      ),
    });

    let cancelled = false;
    void loadLanguageExtension(language).then((extension) => {
      if (cancelled || !viewRef.current) {
        return;
      }
      viewRef.current.dispatch({
        effects: languageCompartmentRef.current.reconfigure(extension),
      });
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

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
      effects: themeCompartmentRef.current.reconfigure(theme === "dark" ? oneDark : []),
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
    <div
      ref={containerRef}
      className="h-full w-full overflow-hidden"
      style={{ "--editor-font-size": `${fontSize}px` } as CSSProperties}
    />
  );
});

export default CodeEditor;
