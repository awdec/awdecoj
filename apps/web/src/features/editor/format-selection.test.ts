import { describe, expect, it } from "vitest";

import { formatChange, mapFormattedOffset } from "./format-selection";

function mapMarker(original: string, formatted: string): string {
  const offset = original.indexOf("|");
  const source = original.replace("|", "");
  const mapped = mapFormattedOffset(source, formatted, offset);
  return `${formatted.slice(0, mapped)}|${formatted.slice(mapped)}`;
}

describe("formatChange", () => {
  it("returns null when the formatter made no changes", () => {
    expect(formatChange("int x;\n", "int x;\n")).toBeNull();
  });

  it("only replaces the region between the common prefix and suffix", () => {
    const original = "int main(){\nint x=1;\nreturn 0;\n}\n";
    const formatted = "int main(){\n    int x = 1;\nreturn 0;\n}\n";
    const change = formatChange(original, formatted);
    expect(change).not.toBeNull();
    if (!change) return;
    expect(original.slice(0, change.from)).toBe("int main(){\n");
    expect(original.slice(change.to)).toBe("1;\nreturn 0;\n}\n");
    expect(original.slice(0, change.from) + change.insert + original.slice(change.to)).toBe(
      formatted,
    );
  });

  it("handles overlapping prefix and suffix without duplicating text", () => {
    const original = "aaa";
    const formatted = "aaaa";
    const change = formatChange(original, formatted);
    expect(change).not.toBeNull();
    if (!change) return;
    expect(original.slice(0, change.from) + change.insert + original.slice(change.to)).toBe(
      formatted,
    );
  });
});

describe("mapFormattedOffset", () => {
  const formatted = "int main() {\n    int x = 1;\n    return x;\n}\n";

  it("keeps the cursor right after the same token", () => {
    expect(mapMarker("int main(){int x=1|;return x;}", formatted)).toBe(
      "int main() {\n    int x = 1|;\n    return x;\n}\n",
    );
  });

  it("keeps the cursor in the middle of an identifier", () => {
    expect(mapMarker("int main(){int x=1;ret|urn x;}", formatted)).toBe(
      "int main() {\n    int x = 1;\n    ret|urn x;\n}\n",
    );
  });

  it("keeps the cursor before the next token when indentation changes", () => {
    expect(mapMarker("int main() {\nint x = 1;\n  |return x;\n}\n", formatted)).toBe(
      "int main() {\n    int x = 1;\n    |return x;\n}\n",
    );
  });

  it("sticks to the left token by default and to the right token with assoc 1", () => {
    const source = "int main(){int x=1;return x;}";
    const offset = source.indexOf("int x");
    expect(mapFormattedOffset(source, formatted, offset)).toBe(formatted.indexOf("{") + 1);
    expect(mapFormattedOffset(source, formatted, offset, 1)).toBe(formatted.indexOf("int x"));
    // assoc only matters between two tokens; whitespace-adjacent rules win.
    expect(mapFormattedOffset(source, formatted, source.length, 1)).toBe(
      formatted.indexOf("}") + 1,
    );
  });

  it("keeps the cursor at the document start and end", () => {
    expect(mapMarker("|int main(){int x=1;return x;}", formatted)).toBe(`|${formatted}`);
    expect(mapMarker("int main(){int x=1;return x;}|", formatted)).toBe(
      "int main() {\n    int x = 1;\n    return x;\n}|\n",
    );
  });

  it("keeps a cursor on a preserved blank line", () => {
    const source = "int a;\n\nint b;\n";
    expect(mapMarker("int a;\n|\nint b;\n", source)).toBe("int a;\n|\nint b;\n");
  });

  it("clamps the column inside a whitespace run to the formatted line", () => {
    expect(mapMarker("int a;   |   \nint b;\n", "int a;\nint b;\n")).toBe("int a;|\nint b;\n");
  });

  it("falls back to the document end when the formatter dropped anchors", () => {
    expect(mapFormattedOffset("abc def", "abc", 6)).toBe(3);
  });

  it("clamps out-of-range offsets", () => {
    expect(mapFormattedOffset("a b", "a b", -5)).toBe(0);
    expect(mapFormattedOffset("a b", "a b", 99)).toBe(3);
  });
});
