import { type Extension, Prec, RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  keymap,
} from "@codemirror/view";

const PYTHON_KEYWORDS = new Set([
  "False",
  "None",
  "True",
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "try",
  "while",
  "with",
  "yield",
]);

const PYTHON_BUILTINS = new Set([
  "abs",
  "all",
  "any",
  "bool",
  "bytes",
  "chr",
  "dict",
  "divmod",
  "enumerate",
  "filter",
  "float",
  "hex",
  "input",
  "int",
  "len",
  "list",
  "map",
  "max",
  "min",
  "oct",
  "ord",
  "pow",
  "print",
  "range",
  "reversed",
  "round",
  "set",
  "sorted",
  "str",
  "sum",
  "tuple",
  "zip",
]);

const markComment = Decoration.mark({ class: "cm-py-comment" });
const markString = Decoration.mark({ class: "cm-py-string" });
const markKeyword = Decoration.mark({ class: "cm-py-keyword" });
const markBuiltin = Decoration.mark({ class: "cm-py-builtin" });
const markNumber = Decoration.mark({ class: "cm-py-number" });
const markDecorator = Decoration.mark({ class: "cm-py-decorator" });

const TOKEN_PATTERN =
  /(#[^\n]*)|((?:[fFrRbBuU]{0,2})(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'))|(@[A-Za-z_]\w*)|(\b(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?\d+)?)\b)|(\b[A-Za-z_]\w*\b)/g;

function buildPythonDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const { from, to } of view.visibleRanges) {
    const slice = view.state.doc.sliceString(from, to);
    TOKEN_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null = TOKEN_PATTERN.exec(slice);
    while (match !== null) {
      const start = from + match.index;
      const end = start + match[0].length;
      if (match[1]) {
        builder.add(start, end, markComment);
      } else if (match[2]) {
        builder.add(start, end, markString);
      } else if (match[3]) {
        builder.add(start, end, markDecorator);
      } else if (match[4]) {
        builder.add(start, end, markNumber);
      } else if (match[5]) {
        if (PYTHON_KEYWORDS.has(match[5])) {
          builder.add(start, end, markKeyword);
        } else if (PYTHON_BUILTINS.has(match[5])) {
          builder.add(start, end, markBuiltin);
        }
      }
      match = TOKEN_PATTERN.exec(slice);
    }
  }
  return builder.finish();
}

const pythonHighlightPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildPythonDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildPythonDecorations(update.view);
      }
    }
  },
  { decorations: (instance) => instance.decorations },
);

const pythonHighlightTheme = EditorView.baseTheme({
  ".cm-py-comment": { color: "#57606a", fontStyle: "italic" },
  ".cm-py-string": { color: "#16733f" },
  ".cm-py-keyword": { color: "#cf222e", fontWeight: "600" },
  ".cm-py-builtin": { color: "#0550ae" },
  ".cm-py-number": { color: "#8a5a00" },
  ".cm-py-decorator": { color: "#8250df" },
  "&dark .cm-py-comment": { color: "#7f848e", fontStyle: "italic" },
  "&dark .cm-py-string": { color: "#98c379" },
  "&dark .cm-py-keyword": { color: "#c678dd", fontWeight: "600" },
  "&dark .cm-py-builtin": { color: "#61afef" },
  "&dark .cm-py-number": { color: "#d19a66" },
  "&dark .cm-py-decorator": { color: "#e5c07b" },
});

const pythonIndentKeymap = Prec.high(
  keymap.of([
    {
      key: "Enter",
      run(view) {
        const { state } = view;
        if (state.selection.ranges.length !== 1 || !state.selection.main.empty) {
          return false;
        }
        const pos = state.selection.main.head;
        const line = state.doc.lineAt(pos);
        const beforeCursor = line.text.slice(0, pos - line.from);
        const leadingMatch = /^(\s*)/.exec(beforeCursor);
        const baseIndent = leadingMatch ? leadingMatch[1] : "";
        const withoutComment = beforeCursor.replace(/#.*$/, "").trimEnd();
        const nextIndent = withoutComment.endsWith(":") ? `${baseIndent}    ` : baseIndent;
        const insert = `\n${nextIndent}`;
        view.dispatch({
          changes: { from: pos, to: pos, insert },
          selection: { anchor: pos + insert.length },
          scrollIntoView: true,
        });
        return true;
      },
    },
  ]),
);

export function pythonLanguageSupport(): Extension {
  return [pythonHighlightPlugin, pythonHighlightTheme, pythonIndentKeymap];
}
