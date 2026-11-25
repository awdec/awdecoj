import type { Problem } from "./types";

const baseStarter = `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // TODO: 在此编写你的代码

    return 0;
}
`;

function starter(hint: string): string {
  return baseStarter.replace("// TODO: 在此编写你的代码", `// ${hint}`);
}

export const problems: Problem[] = [
  {
    id: 1,
    code: "P1001",
    slug: "a-plus-b",
    title: "A + B Problem",
    difficulty: "easy",
    tags: ["入门", "数学"],
    timeLimitMs: 1000,
    memoryLimitMb: 256,
    statementMd: `
## 题目描述

给定两个整数 $a$ 和 $b$，输出它们的和。

## 输入格式

一行两个整数 $a,b$，以空格分隔。

## 输出格式

输出一个整数，表示 $a+b$ 的值。

## 数据范围

$-10^9 \\le a,b \\le 10^9$，且 $a+b$ 在 64 位有符号整数范围内。
`,
    samples: [{ input: "1 2\n", output: "3\n" }],
    starterCode: starter("读入两个整数并输出它们的和"),
  },
  {
    id: 2,
    code: "P1002",
    slug: "array-sum",
    title: "数组求和",
    difficulty: "easy",
    tags: ["入门", "数组"],
    timeLimitMs: 1000,
    memoryLimitMb: 256,
    statementMd: `
## 题目描述

给定一个长度为 $n$ 的整数数组，求所有元素之和。

## 输入格式

第一行一个整数 $n$。

第二行 $n$ 个整数 $a_1,a_2,\\dots,a_n$，以空格分隔。

## 输出格式

输出一个整数，表示数组元素之和。

## 数据范围

$1 \\le n \\le 2 \\times 10^5$，$|a_i| \\le 10^9$。答案在 64 位有符号整数范围内。
`,
    samples: [
      { input: "5\n1 2 3 4 5\n", output: "15\n" },
      { input: "3\n-1 0 1\n", output: "0\n" },
    ],
    starterCode: starter("累加 n 个整数，注意使用 long long"),
  },
  {
    id: 3,
    code: "P1003",
    slug: "gcd",
    title: "最大公约数",
    difficulty: "easy",
    tags: ["数学", "数论"],
    timeLimitMs: 1000,
    memoryLimitMb: 256,
    statementMd: `
## 题目描述

给定两个整数 $a$ 和 $b$，求它们的最大公约数。

约定 $\\gcd(a,b)=\\gcd(|a|,|b|)$，并且 $\\gcd(0,0)=0$。

## 输入格式

一行两个整数 $a,b$。

## 输出格式

输出一个非负整数，表示最大公约数。

## 数据范围

$-10^9 \\le a,b \\le 10^9$。
`,
    samples: [
      { input: "12 18\n", output: "6\n" },
      { input: "0 7\n", output: "7\n" },
    ],
    starterCode: starter("实现欧几里得算法，处理 0 与负数"),
  },
  {
    id: 4,
    code: "P1004",
    slug: "palindrome",
    title: "回文判断",
    difficulty: "easy",
    tags: ["字符串", "双指针"],
    timeLimitMs: 1000,
    memoryLimitMb: 256,
    statementMd: `
## 题目描述

给定一个只包含小写英文字母的字符串，判断它是否是回文串。

回文串是指正着读和倒着读都相同的字符串。

## 输入格式

一行一个字符串 $s$，不含空格。

## 输出格式

如果是回文串输出 **YES**，否则输出 **NO**。

## 数据范围

$1 \\le |s| \\le 10^5$。
`,
    samples: [
      { input: "level\n", output: "YES\n" },
      { input: "modern\n", output: "NO\n" },
    ],
    starterCode: starter("比较首尾字符，或反转字符串后判断"),
  },
  {
    id: 5,
    code: "P1005",
    slug: "range-sum",
    title: "区间前缀和",
    difficulty: "medium",
    tags: ["前缀和", "数组"],
    timeLimitMs: 1000,
    memoryLimitMb: 256,
    statementMd: `
## 题目描述

给定一个长度为 $n$ 的整数数组和 $q$ 次询问。每次询问给出区间 $[l,r]$，求区间内所有元素之和。

## 输入格式

第一行两个整数 $n,q$。

第二行 $n$ 个整数 $a_1,a_2,\\dots,a_n$。

接下来 $q$ 行，每行两个整数 $l,r$，表示一次询问。

## 输出格式

对每次询问输出一行一个整数，表示 $\\sum_{i=l}^{r} a_i$。

## 数据范围

$1 \\le n,q \\le 2 \\times 10^5$，$1 \\le l \\le r \\le n$，$|a_i| \\le 10^9$。答案在 64 位有符号整数范围内。
`,
    samples: [
      {
        input: "5 3\n1 2 3 4 5\n1 3\n2 5\n4 4\n",
        output: "6\n14\n4\n",
      },
    ],
    starterCode: starter("预处理前缀和，O(1) 回答每次询问"),
  },
  {
    id: 6,
    code: "P1006",
    slug: "sort-unique",
    title: "排序去重",
    difficulty: "medium",
    tags: ["排序", "数组"],
    timeLimitMs: 1000,
    memoryLimitMb: 256,
    statementMd: `
## 题目描述

给定 $n$ 个整数，请将它们从小到大排序，并去除重复元素。

## 输入格式

第一行一个整数 $n$。

第二行 $n$ 个整数 $a_1,a_2,\\dots,a_n$。

## 输出格式

第一行输出一个整数 $m$，表示去重后的元素个数。

第二行输出 $m$ 个整数，表示去重并升序排列后的结果，以空格分隔。

## 数据范围

$1 \\le n \\le 2 \\times 10^5$，$|a_i| \\le 10^9$。
`,
    samples: [{ input: "6\n3 1 3 2 1 4\n", output: "4\n1 2 3 4\n" }],
    starterCode: starter("排序后使用 unique 去重"),
  },
  {
    id: 7,
    code: "P1007",
    slug: "lis-length",
    title: "最长递增子序列长度",
    difficulty: "hard",
    tags: ["动态规划", "二分", "序列"],
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    statementMd: `
## 题目描述

给定一个长度为 $n$ 的整数序列，求最长严格递增子序列的长度。

子序列不要求连续，但必须保持原有顺序。

## 输入格式

第一行一个整数 $n$。

第二行 $n$ 个整数 $a_1,a_2,\\dots,a_n$。

## 输出格式

输出一个整数，表示最长严格递增子序列的长度。

## 数据范围

$1 \\le n \\le 2 \\times 10^5$，$|a_i| \\le 10^9$。
`,
    samples: [
      {
        input: "8\n10 9 2 5 3 7 101 18\n",
        output: "4\n",
        explanation: "一个最长递增子序列是 2, 3, 7, 101（或 2, 3, 7, 18）。",
      },
    ],
    starterCode: starter("O(n log n) 的贪心 + 二分做法"),
  },
  {
    id: 8,
    code: "P1008",
    slug: "grid-shortest-path",
    title: "网格最短路径",
    difficulty: "hard",
    tags: ["BFS", "图论", "网格"],
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    statementMd: `
## 题目描述

给定一个 $n \\times m$ 的网格，每个格子是空地（**.**）或障碍（**#**）。

从左上角 $(1,1)$ 出发，每次可以向上、下、左、右移动一格，不能进入障碍格，也不能走出网格。求到达右下角 $(n,m)$ 的最少步数。

## 输入格式

第一行两个整数 $n,m$。

接下来 $n$ 行，每行一个长度为 $m$ 的字符串，表示网格。

## 输出格式

输出一个整数，表示最少步数。如果无法到达，输出 **-1**。

## 数据范围

$1 \\le n,m \\le 1000$。保证起点和终点都不是障碍。
`,
    samples: [
      {
        input: "5 5\n.....\n.###.\n.#.#.\n.#...\n.....\n",
        output: "8\n",
      },
      {
        input: "2 2\n.#\n#.\n",
        output: "-1\n",
      },
    ],
    starterCode: starter("使用 BFS 逐层扩展，起点入队"),
  },
];

export function getProblemBySlug(slug: string): Problem | undefined {
  return problems.find((problem) => problem.slug === slug);
}

export function getProblemById(id: number): Problem | undefined {
  return problems.find((problem) => problem.id === id);
}

export function listProblemTags(): string[] {
  const counts = new Map<string, number>();
  for (const problem of problems) {
    for (const tag of problem.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"))
    .map(([tag]) => tag);
}
