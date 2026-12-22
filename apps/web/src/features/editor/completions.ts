import {
  completeAnyWord,
  type Completion,
  type CompletionContext,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { EditorState, type Extension } from "@codemirror/state";

import type { Language } from "@/features/submissions/types";
import type { CodeTemplate } from "./templates";

export interface CompetitionCompletionDefinition {
  readonly label: string;
  readonly detail: string;
  readonly type: string;
}

function completion(
  label: string,
  detail: string,
  type = "function",
): CompetitionCompletionDefinition {
  return { label, detail, type };
}

function many(
  detail: string,
  type: string,
  ...labels: readonly string[]
): readonly CompetitionCompletionDefinition[] {
  return labels.map((label) => completion(label, detail, type));
}

// Ordinary completions insert identifiers or one-line statements. Large code
// blocks belong to user templates, whose prompt is matched separately below.
export const CPP_COMPLETIONS: readonly CompetitionCompletionDefinition[] = [
  ...many(
    "容器、栈与队列的常用成员操作",
    "method",
    "push_back",
    "emplace_back",
    "pop_back",
    "push",
    "emplace",
    "pop",
    "top",
    "front",
    "back",
  ),
  ...many(
    "容器容量、迭代器与查找操作",
    "method",
    "size",
    "empty",
    "begin",
    "end",
    "cbegin",
    "cend",
    "rbegin",
    "rend",
    "clear",
    "resize",
    "reserve",
    "insert",
    "erase",
    "find",
    "count",
  ),
  ...many(
    "C++ 常用容器与类型",
    "type",
    "vector",
    "string",
    "pair",
    "tuple",
    "queue",
    "priority_queue",
    "stack",
    "deque",
    "map",
    "unordered_map",
    "set",
    "unordered_set",
    "bitset",
    "array",
  ),
  ...many(
    "STL 算法与数值算法",
    "function",
    "sort",
    "stable_sort",
    "lower_bound",
    "upper_bound",
    "binary_search",
    "accumulate",
    "reduce",
    "gcd",
    "lcm",
    "iota",
    "fill",
    "fill_n",
    "copy",
    "reverse",
    "unique",
    "max",
    "min",
    "max_element",
    "min_element",
    "next_permutation",
    "prev_permutation",
    "find_if",
    "count_if",
    "all_of",
    "any_of",
    "none_of",
  ),
  ...many(
    "常用工具函数与数值操作",
    "function",
    "make_pair",
    "make_tuple",
    "tie",
    "get",
    "abs",
    "fabs",
    "sqrt",
    "pow",
    "log2",
    "ceil",
    "floor",
    "round",
    "swap",
    "move",
    "forward",
    "distance",
    "next",
    "prev",
  ),
  ...many(
    "标准输入输出与常用名字",
    "variable",
    "cin",
    "cout",
    "cerr",
    "clog",
    "endl",
    "ws",
    "nullptr",
    "true",
    "false",
  ),
  ...many(
    "C++ 关键字",
    "keyword",
    "int",
    "long",
    "const",
    "auto",
    "bool",
    "char",
    "double",
    "float",
    "void",
    "struct",
    "class",
    "public",
    "private",
    "return",
    "if",
    "else",
    "for",
    "while",
    "break",
    "continue",
    "switch",
    "case",
    "default",
    "using",
    "namespace",
    "template",
    "typename",
    "constexpr",
    "static",
    "new",
    "delete",
  ),
  ...many(
    "带 std:: 限定的常用容器与 IO",
    "namespace",
    "std::cin",
    "std::cout",
    "std::cerr",
    "std::endl",
    "std::vector",
    "std::string",
    "std::pair",
    "std::tuple",
    "std::queue",
    "std::priority_queue",
    "std::stack",
    "std::deque",
    "std::map",
    "std::unordered_map",
    "std::set",
    "std::unordered_set",
  ),
  ...many(
    "带 std:: 限定的常用算法",
    "function",
    "std::sort",
    "std::stable_sort",
    "std::lower_bound",
    "std::upper_bound",
    "std::binary_search",
    "std::accumulate",
    "std::gcd",
    "std::lcm",
    "std::iota",
    "std::fill",
    "std::reverse",
    "std::unique",
    "std::max",
    "std::min",
    "std::swap",
    "std::move",
    "std::make_pair",
    "std::make_tuple",
    "std::numeric_limits",
  ),
  ...many(
    "竞赛常用常量与随机数工具",
    "constant",
    "INT_MAX",
    "INT_MIN",
    "LLONG_MAX",
    "LLONG_MIN",
    "LONG_LONG_MAX",
    "LONG_LONG_MIN",
    "mt19937",
    "random_device",
  ),
  completion("ios::sync_with_stdio(false);", "关闭 C++ 与 C 标准 IO 的同步", "keyword"),
  completion("std::ios::sync_with_stdio(false);", "带 std:: 的快速 IO 设置", "keyword"),
  completion("cin.tie(nullptr);", "解绑 cin 与 cout，减少输入输出刷新", "keyword"),
  completion("cout.tie(nullptr);", "解绑 cout 的关联流", "keyword"),
  completion("std::cin.tie(nullptr);", "带 std:: 的 cin 解绑设置", "keyword"),
  completion("using namespace std;", "引入标准命名空间（按项目规范使用）", "keyword"),
  completion("#include <bits/stdc++.h>", "竞赛常用的全量标准库头文件", "keyword"),
];

export const PYTHON_COMPLETIONS: readonly CompetitionCompletionDefinition[] = [
  ...many(
    "序列与字符串常用方法",
    "method",
    "append",
    "extend",
    "insert",
    "pop",
    "remove",
    "clear",
    "index",
    "count",
    "sort",
    "reverse",
    "copy",
    "split",
    "rsplit",
    "join",
    "strip",
    "lstrip",
    "rstrip",
    "replace",
    "startswith",
    "endswith",
    "find",
    "format",
  ),
  ...many(
    "字典与集合常用方法",
    "method",
    "items",
    "keys",
    "values",
    "get",
    "update",
    "setdefault",
    "popitem",
    "add",
    "discard",
    "union",
    "intersection",
    "difference",
    "issubset",
    "issuperset",
  ),
  ...many(
    "Python 内置函数与类型",
    "function",
    "range",
    "len",
    "print",
    "input",
    "enumerate",
    "zip",
    "sorted",
    "reversed",
    "sum",
    "min",
    "max",
    "abs",
    "all",
    "any",
    "map",
    "filter",
    "list",
    "dict",
    "set",
    "tuple",
    "str",
    "int",
    "float",
    "bool",
    "pow",
    "divmod",
    "isinstance",
    "type",
    "ord",
    "chr",
    "hex",
    "bin",
    "round",
  ),
  ...many(
    "Python 关键字",
    "keyword",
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
  ),
  ...many(
    "算法竞赛常用模块",
    "namespace",
    "sys",
    "math",
    "collections",
    "heapq",
    "bisect",
    "itertools",
    "functools",
    "random",
  ),
  ...many(
    "算法竞赛常用限定调用",
    "function",
    "sys.stdin.buffer.read",
    "sys.stdin.buffer.readline",
    "sys.stdout.write",
    "sys.setrecursionlimit",
    "math.gcd",
    "math.lcm",
    "math.isqrt",
    "math.inf",
    "collections.deque",
    "collections.defaultdict",
    "collections.Counter",
    "heapq.heappush",
    "heapq.heappop",
    "heapq.heapify",
    "heapq.heappushpop",
    "bisect.bisect_left",
    "bisect.bisect_right",
    "itertools.accumulate",
    "itertools.permutations",
    "itertools.combinations",
    "functools.lru_cache",
  ),
  completion("sys.stdin.buffer.read().split()", "一次性读入并按空白切分", "function"),
  completion("sys.setrecursionlimit(1_000_000)", "提高递归深度限制", "function"),
  completion("from collections import deque", "导入双端队列", "keyword"),
  completion("from collections import defaultdict, Counter", "导入常用计数组合", "keyword"),
  completion("from heapq import heappush, heappop", "导入堆操作", "keyword"),
  completion("from bisect import bisect_left, bisect_right", "导入二分查找", "keyword"),
  completion("from math import gcd, lcm", "导入最大公约数与最小公倍数", "keyword"),
  completion("from itertools import accumulate", "导入前缀和工具", "keyword"),
];

const completionCache = new Map<Language, readonly Completion[]>();

export function getCompetitionCompletions(language: Language): readonly Completion[] {
  const cached = completionCache.get(language);
  if (cached) return cached;
  const definitions = language === "python3" ? PYTHON_COMPLETIONS : CPP_COMPLETIONS;
  const seen = new Set<string>();
  const completions = definitions.flatMap((item) => {
    if (seen.has(item.label)) return [];
    seen.add(item.label);
    return [
      {
        label: item.label,
        displayLabel: item.label,
        detail: item.detail,
        type: item.type,
        section: "算法竞赛",
        apply: item.label,
        boost: 50,
      } satisfies Completion,
    ];
  });
  completionCache.set(language, completions);
  return completions;
}

export function getCustomTemplateCompletions(
  templates: readonly CodeTemplate[],
  language: Language,
): readonly Completion[] {
  const seen = new Set<string>();
  const completions: Completion[] = [];
  for (const template of templates) {
    if (template.language !== language || !template.prompt || seen.has(template.prompt)) {
      continue;
    }
    seen.add(template.prompt);
    completions.push({
      // label is the typed prompt; displayLabel is what the user chooses by name.
      label: template.prompt,
      displayLabel: template.name,
      detail: `提示词：${template.prompt}`,
      type: "text",
      section: "我的模板",
      apply: template.source,
      boost: 90,
    });
  }
  return completions;
}

// Includes ordinary words, Unicode prompts, C++ scoped names and Python dotted
// names. A trailing :: or . is retained so `ios::` can match a full statement.
const COMPLETION_PREFIX_PATTERN =
  /#?[\p{L}\p{N}_][\p{L}\p{N}_-]*(?:(?:::|\.)[\p{L}\p{N}_][\p{L}\p{N}_-]*)*(?:::|\.)?$/u;

function hasNonWhitespaceBeforeCursor(context: CompletionContext): boolean {
  const line = context.state.doc.lineAt(context.pos);
  const beforeCursor = line.text.slice(0, context.pos - line.from);
  return /\S$/.test(beforeCursor);
}

const NO_TEMPLATES: readonly CodeTemplate[] = [];
const sourceCache = new Map<Language, CompletionSource>();
const templateSourceCache = new WeakMap<readonly CodeTemplate[], Map<Language, CompletionSource>>();

export function getCompetitionCompletionSource(
  language: Language,
  templates?: readonly CodeTemplate[],
): CompletionSource {
  const normalizedTemplates = templates ?? NO_TEMPLATES;
  const cache =
    normalizedTemplates === NO_TEMPLATES
      ? sourceCache
      : (templateSourceCache.get(normalizedTemplates) ?? new Map<Language, CompletionSource>());
  const cached = cache.get(language);
  if (cached) return cached;

  const source: CompletionSource = (context) => {
    const match = context.matchBefore(COMPLETION_PREFIX_PATTERN);
    if (!match && (!context.explicit || hasNonWhitespaceBeforeCursor(context))) return null;
    const typed = match?.text ?? "";
    const options = [
      ...getCustomTemplateCompletions(normalizedTemplates, language),
      ...getCompetitionCompletions(language),
    ];
    let from = match?.from ?? context.pos;
    let activeTyped = typed;
    let matched = typed ? options.filter((option) => option.label.startsWith(typed)) : options;

    // Prefer a qualified match such as ios:: or std::vector. If there is none,
    // complete the member suffix in values.push while preserving values.
    if (typed && matched.length === 0 && match) {
      const scope = typed.lastIndexOf("::");
      const dot = typed.lastIndexOf(".");
      const separator = Math.max(scope, dot);
      if (separator >= 0) {
        const suffixFrom = separator + (separator === scope ? 2 : 1);
        const suffix = typed.slice(suffixFrom);
        const suffixMatches = suffix
          ? options.filter((option) => option.label.startsWith(suffix))
          : [];
        if (suffixMatches.length > 0) {
          from = match.from + suffixFrom;
          activeTyped = suffix;
          matched = suffixMatches;
        }
      }
    }

    if (matched.length === 0) return null;
    return {
      from,
      options: matched,
      // Keep CodeMirror's cache alive for the current prefix. Any further edit
      // re-queries the source, so newly matching options are not missed.
      validFor: (text) => text === activeTyped,
    };
  };
  cache.set(language, source);
  if (normalizedTemplates !== NO_TEMPLATES) {
    templateSourceCache.set(normalizedTemplates, cache);
  }
  return source;
}

export const prefixDocumentWordCompletionSource: CompletionSource = async (context) => {
  const result = await completeAnyWord(context);
  if (!result) return null;
  if (result.from === context.pos && hasNonWhitespaceBeforeCursor(context)) return null;
  const to = result.to ?? context.pos;
  const typed = context.state.sliceDoc(result.from, to);
  const options = result.options.filter((option) => option.label.startsWith(typed));
  if (options.length === 0) return null;
  return {
    ...result,
    options,
    filter: true,
    validFor: (text) => text === typed,
  };
};

export function competitionCompletionExtension(
  language: Language,
  templates?: readonly CodeTemplate[],
): Extension {
  return EditorState.languageData.of(() => [
    { autocomplete: getCompetitionCompletionSource(language, templates) },
    // Keep document-word completion, but apply the same prefix-only rule.
    { autocomplete: prefixDocumentWordCompletionSource },
  ]);
}
