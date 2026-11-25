-- +goose Up

INSERT INTO problems (code, slug, title, difficulty, tags, statement_md, time_limit_ms, memory_limit_mb)
VALUES ('P1001', 'a-plus-b', 'A + B Problem', 'easy', ARRAY['入门', '数学']::text[], $md$
## 题目描述

给定两个整数 $a$ 和 $b$，输出它们的和。

## 输入格式

一行两个整数 $a,b$，以空格分隔。

## 输出格式

输出一个整数，表示 $a+b$ 的值。

## 数据范围

$-10^9 \le a,b \le 10^9$，且 $a+b$ 在 64 位有符号整数范围内。
$md$, 1000, 256);

INSERT INTO problems (code, slug, title, difficulty, tags, statement_md, time_limit_ms, memory_limit_mb)
VALUES ('P1002', 'array-sum', '数组求和', 'easy', ARRAY['入门', '数组']::text[], $md$
## 题目描述

给定一个长度为 $n$ 的整数数组，求所有元素之和。

## 输入格式

第一行一个整数 $n$。

第二行 $n$ 个整数 $a_1,a_2,\dots,a_n$，以空格分隔。

## 输出格式

输出一个整数，表示数组元素之和。

## 数据范围

$1 \le n \le 2 \times 10^5$，$|a_i| \le 10^9$。答案在 64 位有符号整数范围内。
$md$, 1000, 256);

INSERT INTO problems (code, slug, title, difficulty, tags, statement_md, time_limit_ms, memory_limit_mb)
VALUES ('P1003', 'gcd', '最大公约数', 'easy', ARRAY['数学', '数论']::text[], $md$
## 题目描述

给定两个整数 $a$ 和 $b$，求它们的最大公约数。

约定 $\gcd(a,b)=\gcd(|a|,|b|)$，并且 $\gcd(0,0)=0$。

## 输入格式

一行两个整数 $a,b$。

## 输出格式

输出一个非负整数，表示最大公约数。

## 数据范围

$-10^9 \le a,b \le 10^9$。
$md$, 1000, 256);

INSERT INTO problems (code, slug, title, difficulty, tags, statement_md, time_limit_ms, memory_limit_mb)
VALUES ('P1004', 'palindrome', '回文判断', 'easy', ARRAY['字符串', '双指针']::text[], $md$
## 题目描述

给定一个只包含小写英文字母的字符串，判断它是否是回文串。

回文串是指正着读和倒着读都相同的字符串。

## 输入格式

一行一个字符串 $s$，不含空格。

## 输出格式

如果是回文串输出 **YES**，否则输出 **NO**。

## 数据范围

$1 \le |s| \le 10^5$。
$md$, 1000, 256);

INSERT INTO problems (code, slug, title, difficulty, tags, statement_md, time_limit_ms, memory_limit_mb)
VALUES ('P1005', 'range-sum', '区间前缀和', 'medium', ARRAY['前缀和', '数组']::text[], $md$
## 题目描述

给定一个长度为 $n$ 的整数数组和 $q$ 次询问。每次询问给出区间 $[l,r]$，求区间内所有元素之和。

## 输入格式

第一行两个整数 $n,q$。

第二行 $n$ 个整数 $a_1,a_2,\dots,a_n$。

接下来 $q$ 行，每行两个整数 $l,r$，表示一次询问。

## 输出格式

对每次询问输出一行一个整数，表示 $\sum_{i=l}^{r} a_i$。

## 数据范围

$1 \le n,q \le 2 \times 10^5$，$1 \le l \le r \le n$，$|a_i| \le 10^9$。答案在 64 位有符号整数范围内。
$md$, 1000, 256);

INSERT INTO problems (code, slug, title, difficulty, tags, statement_md, time_limit_ms, memory_limit_mb)
VALUES ('P1006', 'sort-unique', '排序去重', 'medium', ARRAY['排序', '数组']::text[], $md$
## 题目描述

给定 $n$ 个整数，请将它们从小到大排序，并去除重复元素。

## 输入格式

第一行一个整数 $n$。

第二行 $n$ 个整数 $a_1,a_2,\dots,a_n$。

## 输出格式

第一行输出一个整数 $m$，表示去重后的元素个数。

第二行输出 $m$ 个整数，表示去重并升序排列后的结果，以空格分隔。

## 数据范围

$1 \le n \le 2 \times 10^5$，$|a_i| \le 10^9$。
$md$, 1000, 256);

INSERT INTO problems (code, slug, title, difficulty, tags, statement_md, time_limit_ms, memory_limit_mb)
VALUES ('P1007', 'lis-length', '最长递增子序列长度', 'hard', ARRAY['动态规划', '二分', '序列']::text[], $md$
## 题目描述

给定一个长度为 $n$ 的整数序列，求最长严格递增子序列的长度。

子序列不要求连续，但必须保持原有顺序。

## 输入格式

第一行一个整数 $n$。

第二行 $n$ 个整数 $a_1,a_2,\dots,a_n$。

## 输出格式

输出一个整数，表示最长严格递增子序列的长度。

## 数据范围

$1 \le n \le 2 \times 10^5$，$|a_i| \le 10^9$。
$md$, 2000, 256);

INSERT INTO problems (code, slug, title, difficulty, tags, statement_md, time_limit_ms, memory_limit_mb)
VALUES ('P1008', 'grid-shortest-path', '网格最短路径', 'hard', ARRAY['BFS', '图论', '网格']::text[], $md$
## 题目描述

给定一个 $n \times m$ 的网格，每个格子是空地（**.**）或障碍（**#**）。

从左上角 $(1,1)$ 出发，每次可以向上、下、左、右移动一格，不能进入障碍格，也不能走出网格。求到达右下角 $(n,m)$ 的最少步数。

## 输入格式

第一行两个整数 $n,m$。

接下来 $n$ 行，每行一个长度为 $m$ 的字符串，表示网格。

## 输出格式

输出一个整数，表示最少步数。如果无法到达，输出 **-1**。

## 数据范围

$1 \le n,m \le 1000$。保证起点和终点都不是障碍。
$md$, 2000, 256);

INSERT INTO test_cases (problem_id, ordinal, input_text, expected_output_text, is_sample)
VALUES
((SELECT id FROM problems WHERE slug = 'a-plus-b'), 1, $md$1 2
$md$, $md$3
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'a-plus-b'), 2, $md$0 0
$md$, $md$0
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'a-plus-b'), 3, $md$-5 8
$md$, $md$3
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'a-plus-b'), 4, $md$1000000000 1000000000
$md$, $md$2000000000
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'a-plus-b'), 5, $md$-1000000000 -1000000000
$md$, $md$-2000000000
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'a-plus-b'), 6, $md$123456789 987654321
$md$, $md$1111111110
$md$, FALSE);

INSERT INTO test_cases (problem_id, ordinal, input_text, expected_output_text, is_sample)
VALUES
((SELECT id FROM problems WHERE slug = 'array-sum'), 1, $md$5
1 2 3 4 5
$md$, $md$15
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'array-sum'), 2, $md$3
-1 0 1
$md$, $md$0
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'array-sum'), 3, $md$1
0
$md$, $md$0
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'array-sum'), 4, $md$3
-5 -7 -9
$md$, $md$-21
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'array-sum'), 5, $md$4
1000000000 1000000000 1000000000 1000000000
$md$, $md$4000000000
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'array-sum'), 6, $md$10
1 2 3 4 5 6 7 8 9 10
$md$, $md$55
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'array-sum'), 7, '200000' || E'\n' || (SELECT string_agg('1', ' ' ORDER BY i) FROM generate_series(1, 200000) AS i) || E'\n', '200000' || E'\n', FALSE);

INSERT INTO test_cases (problem_id, ordinal, input_text, expected_output_text, is_sample)
VALUES
((SELECT id FROM problems WHERE slug = 'gcd'), 1, $md$12 18
$md$, $md$6
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'gcd'), 2, $md$0 7
$md$, $md$7
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'gcd'), 3, $md$0 0
$md$, $md$0
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'gcd'), 4, $md$-12 18
$md$, $md$6
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'gcd'), 5, $md$1000000000 1
$md$, $md$1
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'gcd'), 6, $md$17 5
$md$, $md$1
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'gcd'), 7, $md$270 192
$md$, $md$6
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'gcd'), 8, $md$1000000000 999999999
$md$, $md$1
$md$, FALSE);

INSERT INTO test_cases (problem_id, ordinal, input_text, expected_output_text, is_sample)
VALUES
((SELECT id FROM problems WHERE slug = 'palindrome'), 1, $md$level
$md$, $md$YES
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'palindrome'), 2, $md$modern
$md$, $md$NO
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'palindrome'), 3, $md$a
$md$, $md$YES
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'palindrome'), 4, $md$aa
$md$, $md$YES
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'palindrome'), 5, $md$ab
$md$, $md$NO
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'palindrome'), 6, $md$racecar
$md$, $md$YES
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'palindrome'), 7, $md$abcba
$md$, $md$YES
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'palindrome'), 8, $md$abca
$md$, $md$NO
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'palindrome'), 9, repeat('a', 100000) || E'\n', 'YES' || E'\n', FALSE);

INSERT INTO test_cases (problem_id, ordinal, input_text, expected_output_text, is_sample)
VALUES
((SELECT id FROM problems WHERE slug = 'range-sum'), 1, $md$5 3
1 2 3 4 5
1 3
2 5
4 4
$md$, $md$6
14
4
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'range-sum'), 2, $md$1 1
7
1 1
$md$, $md$7
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'range-sum'), 3, $md$3 2
-1 -2 -3
1 3
2 2
$md$, $md$-6
-2
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'range-sum'), 4, $md$4 3
5 5 5 5
1 4
2 3
4 4
$md$, $md$20
10
5
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'range-sum'), 5, $md$6 1
1 -2 3 -4 5 -6
2 5
$md$, $md$2
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'range-sum'), 6, '200000 200000' || E'\n' || (SELECT string_agg('1', ' ' ORDER BY i) FROM generate_series(1, 200000) AS i) || E'\n' || (SELECT string_agg('1 200000', E'\n' ORDER BY i) FROM generate_series(1, 200000) AS i) || E'\n', (SELECT string_agg('200000', E'\n' ORDER BY i) FROM generate_series(1, 200000) AS i) || E'\n', FALSE);

INSERT INTO test_cases (problem_id, ordinal, input_text, expected_output_text, is_sample)
VALUES
((SELECT id FROM problems WHERE slug = 'sort-unique'), 1, $md$6
3 1 3 2 1 4
$md$, $md$4
1 2 3 4
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'sort-unique'), 2, $md$1
5
$md$, $md$1
5
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'sort-unique'), 3, $md$4
2 2 2 2
$md$, $md$1
2
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'sort-unique'), 4, $md$5
-1 -2 -1 0 -2
$md$, $md$3
-2 -1 0
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'sort-unique'), 5, $md$5
5 4 3 2 1
$md$, $md$5
1 2 3 4 5
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'sort-unique'), 6, '200000' || E'\n' || (SELECT string_agg(((i % 1000)::text), ' ' ORDER BY i) FROM generate_series(1, 200000) AS i) || E'\n', '1000' || E'\n' || (SELECT string_agg(i::text, ' ' ORDER BY i) FROM generate_series(0, 999) AS i) || E'\n', FALSE);

INSERT INTO test_cases (problem_id, ordinal, input_text, expected_output_text, is_sample)
VALUES
((SELECT id FROM problems WHERE slug = 'lis-length'), 1, $md$8
10 9 2 5 3 7 101 18
$md$, $md$4
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'lis-length'), 2, $md$1
7
$md$, $md$1
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'lis-length'), 3, $md$5
1 2 3 4 5
$md$, $md$5
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'lis-length'), 4, $md$5
5 4 3 2 1
$md$, $md$1
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'lis-length'), 5, $md$5
2 2 2 2 2
$md$, $md$1
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'lis-length'), 6, $md$6
1 3 2 4 3 5
$md$, $md$4
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'lis-length'), 7, '200000' || E'\n' || (SELECT string_agg(i::text, ' ' ORDER BY i) FROM generate_series(1, 200000) AS i) || E'\n', '200000' || E'\n', FALSE);

INSERT INTO test_cases (problem_id, ordinal, input_text, expected_output_text, is_sample)
VALUES
((SELECT id FROM problems WHERE slug = 'grid-shortest-path'), 1, $md$5 5
.....
.###.
.#.#.
.#...
.....
$md$, $md$8
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'grid-shortest-path'), 2, $md$2 2
.#
#.
$md$, $md$-1
$md$, TRUE),
((SELECT id FROM problems WHERE slug = 'grid-shortest-path'), 3, $md$1 1
.
$md$, $md$0
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'grid-shortest-path'), 4, $md$3 3
...
...
...
$md$, $md$4
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'grid-shortest-path'), 5, $md$3 3
...
###
...
$md$, $md$-1
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'grid-shortest-path'), 6, $md$4 5
.....
.###.
...#.
.....
$md$, $md$8
$md$, FALSE),
((SELECT id FROM problems WHERE slug = 'grid-shortest-path'), 7, '1000 1000' || E'\n' || (SELECT string_agg(repeat('.', 1000), E'\n') FROM generate_series(1, 1000)) || E'\n', '1998' || E'\n', FALSE);

-- +goose Down
TRUNCATE submissions, test_cases, problems RESTART IDENTITY CASCADE;
