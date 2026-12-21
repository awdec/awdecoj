import { useEffect, useRef, type CSSProperties } from "react";
import { indentWithTab } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap } from "@codemirror/view";
import { basicSetup } from "codemirror";

import { useTheme } from "@/components/theme-provider";
import type { Language } from "@/features/submissions/types";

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

export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  fontSize: number;
  language?: Language;
  ariaLabel?: string;
  onSubmitShortcut?: () => void;
}

export default function CodeEditor({
  value,
  onChange,
  fontSize,
  language = "cpp20",
  ariaLabel,
  onSubmitShortcut,
}: CodeEditorProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSubmitShortcutRef = useRef(onSubmitShortcut);
  const themeCompartmentRef = useRef(new Compartment());
  const languageCompartmentRef = useRef(new Compartment());
  const ariaCompartmentRef = useRef(new Compartment());
  const initialValueRef = useRef(value);
  const initialThemeRef = useRef(theme);
  const initialAriaLabelRef = useRef(ariaLabel);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onSubmitShortcutRef.current = onSubmitShortcut;
  }, [onSubmitShortcut]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const state = EditorState.create({
      doc: initialValueRef.current,
      extensions: [
        basicSetup,
        languageCompartmentRef.current.of([]),
        EditorState.tabSize.of(4),
        indentUnit.of("    "),
        themeCompartmentRef.current.of(initialThemeRef.current === "dark" ? oneDark : []),
        editorTheme,
        keymap.of([
          indentWithTab,
          {
            key: "Mod-Enter",
            run: () => {
              onSubmitShortcutRef.current?.();
              return true;
            },
          },
        ]),
        ariaCompartmentRef.current.of(
          EditorView.contentAttributes.of({
            "aria-label": initialAriaLabelRef.current ?? "代码编辑器",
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

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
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
}
