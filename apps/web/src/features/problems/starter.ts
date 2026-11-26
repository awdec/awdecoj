import type { Language } from "@/features/submissions/types";

export const starterCodeByLanguage: Record<Language, string> = {
  cpp20: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    // 在此编写你的 C++20 代码

    return 0;
}
`,
  python3: `import sys


def main() -> None:
    data = sys.stdin.read().split()
    # 在此编写你的 Python 3 代码


if __name__ == "__main__":
    main()
`,
};

export const defaultStarterCode = starterCodeByLanguage.cpp20;

export function getStarterCode(language: Language): string {
  return starterCodeByLanguage[language];
}
