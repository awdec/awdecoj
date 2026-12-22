import {
  completeAnyWord,
  snippetCompletion,
  type Completion,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { EditorState, type Extension } from "@codemirror/state";

import type { Language } from "@/features/submissions/types";

export interface CompetitionSnippet {
  readonly label: string;
  readonly displayLabel: string;
  readonly detail: string;
  readonly template: string;
}

// Use CodeMirror's #{} snippet fields rather than JavaScript template placeholders. The
// definitions are data only: selecting one never evaluates the inserted source.
export const CPP_COMPETITION_SNIPPETS: readonly CompetitionSnippet[] = [
  {
    label: "main",
    displayLabel: "main · C++ 竞赛主框架",
    detail: "bits/stdc++、快速 IO 和主函数",
    template: String.raw`#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    #{}
    return 0;
}`,
  },
  {
    label: "fastio",
    displayLabel: "fastio · 关闭同步并解绑 cin",
    detail: "C++ 竞赛常用快速输入输出",
    template: String.raw`ios::sync_with_stdio(false);
cin.tie(nullptr);`,
  },
  {
    label: "for",
    displayLabel: "for · 计数循环",
    detail: "for (int i = 0; i < n; ++i)",
    template: String.raw`for (int #{i} = 0; #{i} < #{n}; ++#{i}) {
    #{}
}`,
  },
  {
    label: "foreach",
    displayLabel: "foreach · 范围 for",
    detail: "遍历容器中的元素",
    template: String.raw`for (const auto &#{value} : #{values}) {
    #{}
}`,
  },
  {
    label: "vector",
    displayLabel: "vector · 动态数组",
    detail: "声明指定长度的 vector",
    template: String.raw`vector<#{int}> #{values}(#{n});`,
  },
  {
    label: "sort",
    displayLabel: "sort · 排序",
    detail: "sort(values.begin(), values.end())",
    template: String.raw`sort(#{values}.begin(), #{values}.end());`,
  },
  {
    label: "lower_bound",
    displayLabel: "lower_bound · 第一个不小于目标值的位置",
    detail: "有序容器二分查找",
    template: String.raw`lower_bound(#{values}.begin(), #{values}.end(), #{target})`,
  },
  {
    label: "upper_bound",
    displayLabel: "upper_bound · 第一个大于目标值的位置",
    detail: "有序容器二分查找",
    template: String.raw`upper_bound(#{values}.begin(), #{values}.end(), #{target})`,
  },
  {
    label: "binary",
    displayLabel: "binary · 整数二分答案",
    detail: "左闭右开区间的通用二分框架",
    template: String.raw`int #{low} = #{left}, #{high} = #{right};
while (#{low} < #{high}) {
    int #{mid} = #{low} + (#{high} - #{low}) / 2;
    if (#{check}(#{mid})) {
        #{high} = #{mid};
    } else {
        #{low} = #{mid} + 1;
    }
}`,
  },
  {
    label: "gcd",
    displayLabel: "gcd / lcm · 最大公约数与最小公倍数",
    detail: "C++17 <numeric> 算法",
    template: String.raw`int #{g} = gcd(#{a}, #{b});
int #{l} = lcm(#{a}, #{b});`,
  },
  {
    label: "modpow",
    displayLabel: "modpow · 快速幂取模",
    detail: "O(log n) 计算 a^b mod m",
    template: String.raw`long long modpow(long long #{a}, long long #{b}, long long #{mod}) {
    long long #{result} = 1;
    while (#{b} > 0) {
        if (#{b} & 1) #{result} = #{result} * #{a} % #{mod};
        #{a} = #{a} * #{a} % #{mod};
        #{b} >>= 1;
    }
    return #{result};
}`,
  },
  {
    label: "prefix",
    displayLabel: "prefix · 一维前缀和",
    detail: "O(1) 查询区间和",
    template: String.raw`vector<long long> #{prefix}(#{n} + 1, 0);
for (int #{i} = 0; #{i} < #{n}; ++#{i}) {
    #{prefix}[#{i} + 1] = #{prefix}[#{i}] + #{a}[#{i}];
}`,
  },
  {
    label: "dsu",
    displayLabel: "dsu · 并查集",
    detail: "路径压缩的合并查找集合",
    template: String.raw`struct DSU {
    vector<int> #{parent};
    explicit DSU(int #{n}) : #{parent}(#{n}) {
        iota(#{parent}.begin(), #{parent}.end(), 0);
    }
    int find(int #{x}) {
        return #{parent}[#{x}] == #{x} ? #{x} : #{parent}[#{x}] = find(#{parent}[#{x}]);
    }
    void unite(int #{a}, int #{b}) {
        #{parent}[find(#{a})] = find(#{b});
    }
};`,
  },
  {
    label: "fenwick",
    displayLabel: "fenwick · 树状数组",
    detail: "单点修改、区间求和",
    template: String.raw`struct Fenwick {
    int #{n};
    vector<long long> #{tree};
    explicit Fenwick(int #{n}) : #{n}(#{n}), #{tree}(#{n} + 1, 0) {}
    void add(int #{index}, long long #{delta}) {
        for (; #{index} <= #{n}; #{index} += #{index} & -#{index}) #{tree}[#{index}] += #{delta};
    }
    long long sum(int #{index}) const {
        long long #{result} = 0;
        for (; #{index} > 0; #{index} -= #{index} & -#{index}) #{result} += #{tree}[#{index}];
        return #{result};
    }
};`,
  },
  {
    label: "bfs",
    displayLabel: "bfs · 图广度优先搜索",
    detail: "queue + 距离数组，求无权图最短路",
    template: String.raw`vector<int> #{dist}(#{n}, -1);
queue<int> #{q};
#{dist}[#{start}] = 0;
#{q}.push(#{start});
while (!#{q}.empty()) {
    int #{u} = #{q}.front(); #{q}.pop();
    for (int #{v} : #{graph}[#{u}]) {
        if (#{dist}[#{v}] != -1) continue;
        #{dist}[#{v}] = #{dist}[#{u}] + 1;
        #{q}.push(#{v});
    }
}`,
  },
  {
    label: "dfs",
    displayLabel: "dfs · 图深度优先搜索",
    detail: "递归遍历并记录访问状态",
    template: String.raw`void dfs(int #{u}, const vector<vector<int>> &#{graph}, vector<bool> &#{visited}) {
    #{visited}[#{u}] = true;
    for (int #{v} : #{graph}[#{u}]) {
        if (!#{visited}[#{v}]) dfs(#{v}, #{graph}, #{visited});
    }
}`,
  },
  {
    label: "dijkstra",
    displayLabel: "dijkstra · 堆优化最短路",
    detail: "非负权图单源最短路",
    template: String.raw`const long long #{INF} = numeric_limits<long long>::max();
vector<long long> #{dist}(#{n}, #{INF});
priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> #{pq};
#{dist}[#{start}] = 0;
#{pq}.push({0, #{start}});
while (!#{pq}.empty()) {
    auto [#{d}, #{u}] = #{pq}.top(); #{pq}.pop();
    if (#{d} != #{dist}[#{u}]) continue;
    for (auto [#{v}, #{w}] : #{graph}[#{u}]) {
        if (#{dist}[#{v}] > #{d} + #{w}) {
            #{dist}[#{v}] = #{d} + #{w};
            #{pq}.push({#{dist}[#{v}], #{v}});
        }
    }
}`,
  },
  {
    label: "topo",
    displayLabel: "topo · Kahn 拓扑排序",
    detail: "入度队列判断有向无环图",
    template: String.raw`vector<int> #{indegree}(#{n}, 0), #{order};
queue<int> #{q};
for (int #{u} = 0; #{u} < #{n}; ++#{u}) {
    for (int #{v} : #{graph}[#{u}]) ++#{indegree}[#{v}];
}
for (int #{u} = 0; #{u} < #{n}; ++#{u}) {
    if (#{indegree}[#{u}] == 0) #{q}.push(#{u});
}
while (!#{q}.empty()) {
    int #{u} = #{q}.front(); #{q}.pop();
    #{order}.push_back(#{u});
    for (int #{v} : #{graph}[#{u}]) {
        if (--#{indegree}[#{v}] == 0) #{q}.push(#{v});
    }
}`,
  },
  {
    label: "knapsack",
    displayLabel: "knapsack · 01 背包",
    detail: "一维空间倒序转移",
    template: String.raw`vector<long long> #{dp}(#{capacity} + 1, 0);
for (int #{i} = 0; #{i} < #{n}; ++#{i}) {
    for (int #{j} = #{capacity}; #{j} >= #{weight}[#{i}]; --#{j}) {
        #{dp}[#{j}] = max(#{dp}[#{j}], #{dp}[#{j} - #{weight}[#{i}]] + #{value}[#{i}]);
    }
}`,
  },
];

export const PYTHON_COMPETITION_SNIPPETS: readonly CompetitionSnippet[] = [
  {
    label: "main",
    displayLabel: "main · Python 竞赛主框架",
    detail: "sys.stdin.buffer 与 main 入口",
    template: String.raw`import sys


def main() -> None:
    data = sys.stdin.buffer.read().split()
    #{}


if __name__ == "__main__":
    main()`,
  },
  {
    label: "input",
    displayLabel: "input · 一次性读入全部数据",
    detail: "sys.stdin.buffer.read().split()",
    template: String.raw`data = sys.stdin.buffer.read().split()
#{it} = iter(data)
#{n} = int(next(#{it}))`,
  },
  {
    label: "for",
    displayLabel: "for · range 循环",
    detail: "for i in range(n)",
    template: String.raw`for #{i} in range(#{n}):
    #{}`,
  },
  {
    label: "def",
    displayLabel: "def · 函数定义",
    detail: "带返回值的函数",
    template: String.raw`def #{name}(#{args}) -> #{int}:
    #{}
    return #{result}`,
  },
  {
    label: "sort",
    displayLabel: "sort · 排序",
    detail: "sorted 与 key 函数",
    template: String.raw`#{values}.sort()
#{ordered} = sorted(#{values}, key=lambda #{x}: #{x})`,
  },
  {
    label: "bisect_left",
    displayLabel: "bisect_left · 二分查找左边界",
    detail: "bisect 模块",
    template: String.raw`from bisect import bisect_left, bisect_right

#{pos} = bisect_left(#{values}, #{target})`,
  },
  {
    label: "gcd",
    displayLabel: "gcd · 最大公约数",
    detail: "math.gcd",
    template: String.raw`from math import gcd

#{g} = gcd(#{a}, #{b})`,
  },
  {
    label: "modpow",
    displayLabel: "modpow · 快速幂取模",
    detail: "内置三参数 pow",
    template: String.raw`#{result} = pow(#{a}, #{b}, #{mod})`,
  },
  {
    label: "prefix",
    displayLabel: "prefix · 前缀和",
    detail: "itertools.accumulate",
    template: String.raw`from itertools import accumulate

#{prefix} = [0, *accumulate(#{values})]`,
  },
  {
    label: "dsu",
    displayLabel: "dsu · 并查集",
    detail: "路径压缩的合并查找集合",
    template: String.raw`class DSU:
    def __init__(self, #{n}: int) -> None:
        self.#{parent} = list(range(#{n}))

    def find(self, #{x}: int) -> int:
        if self.#{parent}[#{x}] != #{x}:
            self.#{parent}[#{x}] = self.find(self.#{parent}[#{x}])
        return self.#{parent}[#{x}]

    def union(self, #{a}: int, #{b}: int) -> None:
        self.#{parent}[self.find(#{a})] = self.find(#{b})`,
  },
  {
    label: "bfs",
    displayLabel: "bfs · 图广度优先搜索",
    detail: "deque 求无权图最短路",
    template: String.raw`from collections import deque

#{dist} = [-1] * #{n}
#{dist}[#{start}] = 0
#{q} = deque([#{start}])
while #{q}:
    #{u} = #{q}.popleft()
    for #{v} in #{graph}[#{u}]:
        if #{dist}[#{v}] == -1:
            #{dist}[#{v}] = #{dist}[#{u}] + 1
            #{q}.append(#{v})`,
  },
  {
    label: "dfs",
    displayLabel: "dfs · 图深度优先搜索",
    detail: "递归遍历，必要时提高递归限制",
    template: String.raw`import sys
sys.setrecursionlimit(1_000_000)


def dfs(#{u}: int) -> None:
    #{visited}[#{u}] = True
    for #{v} in #{graph}[#{u}]:
        if not #{visited}[#{v}]:
            dfs(#{v})`,
  },
  {
    label: "dijkstra",
    displayLabel: "dijkstra · 堆优化最短路",
    detail: "heapq 求非负权图单源最短路",
    template: String.raw`import heapq

#{INF} = 10**30
#{dist} = [#{INF}] * #{n}
#{dist}[#{start}] = 0
#{pq} = [(0, #{start})]
while #{pq}:
    #{d}, #{u} = heapq.heappop(#{pq})
    if #{d} != #{dist}[#{u}]:
        continue
    for #{v}, #{w} in #{graph}[#{u}]:
        if #{dist}[#{v}] > #{d} + #{w}:
            #{dist}[#{v}] = #{d} + #{w}
            heapq.heappush(#{pq}, (#{dist}[#{v}], #{v}))`,
  },
  {
    label: "heap",
    displayLabel: "heap · 堆操作",
    detail: "heapq 最小堆",
    template: String.raw`import heapq

#{heap} = []
heapq.heappush(#{heap}, #{value})
#{smallest} = heapq.heappop(#{heap})`,
  },
  {
    label: "knapsack",
    displayLabel: "knapsack · 01 背包",
    detail: "一维空间倒序转移",
    template: String.raw`#{dp} = [0] * (#{capacity} + 1)
for #{i} in range(#{n}):
    for #{j} in range(#{capacity}, #{weight}[#{i}] - 1, -1):
        #{dp}[#{j}] = max(#{dp}[#{j}], #{dp}[#{j} - #{weight}[#{i}]] + #{value}[#{i}])`,
  },
];

const snippetCache = new Map<Language, readonly CompetitionSnippet[]>();
const completionCache = new Map<Language, readonly Completion[]>();
const sourceCache = new Map<Language, CompletionSource>();

export function getCompetitionSnippets(language: Language): readonly CompetitionSnippet[] {
  const cached = snippetCache.get(language);
  if (cached) return cached;
  const snippets = language === "python3" ? PYTHON_COMPETITION_SNIPPETS : CPP_COMPETITION_SNIPPETS;
  snippetCache.set(language, snippets);
  return snippets;
}

export function getCompetitionCompletions(language: Language): readonly Completion[] {
  const cached = completionCache.get(language);
  if (cached) return cached;
  const completions = getCompetitionSnippets(language).map((item) =>
    snippetCompletion(item.template, {
      label: item.label,
      displayLabel: item.displayLabel,
      detail: item.detail,
      type: "function",
      section: "算法竞赛",
      // Curated snippets should win over an identical word collected from the document.
      boost: 50,
    }),
  );
  completionCache.set(language, completions);
  return completions;
}

export function getCompetitionCompletionSource(language: Language): CompletionSource {
  const cached = sourceCache.get(language);
  if (cached) return cached;
  const source: CompletionSource = (context) => {
    const match = context.matchBefore(/(?:#)?[A-Za-z_][A-Za-z0-9_]*$/);
    if (!match && !context.explicit) return null;
    const typed = match?.text ?? "";
    // Avoid covering the editor with a popup for every first keystroke; Ctrl+Space
    // remains available at any position, including an empty document.
    if (!context.explicit && typed.length < 2) return null;
    return {
      from: match?.from ?? context.pos,
      options: getCompetitionCompletions(language),
      filter: true,
    };
  };
  sourceCache.set(language, source);
  return source;
}

export function competitionCompletionExtension(language: Language): Extension {
  return EditorState.languageData.of(() => [
    { autocomplete: getCompetitionCompletionSource(language) },
    // Keep the usual document-word completion alongside the curated snippets.
    { autocomplete: completeAnyWord },
  ]);
}
