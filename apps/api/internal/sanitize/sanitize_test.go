package sanitize

import (
	"strings"
	"testing"
)

func TestPlainTextSanitization(t *testing.T) {
	cases := []struct {
		name          string
		input         string
		allowNewlines bool
		want          string
	}{
		{
			name:  "strips script and img onerror",
			input: `Alice <script>alert(1)</script><img src=x onerror="alert(2)">`,
			want:  "Alice",
		},
		{
			name:  "strips unclosed html tag and event attribute",
			input: `Bob onerror=alert(1) <img src=x onload=alert(2)`,
			want:  "Bob",
		},
		{
			name:  "strips dangerous protocols with obfuscation",
			input: `hi j a v a s c r i p t:alert(1) vbscript:msgbox(1) data:text/html,<script>1</script>`,
			want:  "hi alert(1) msgbox(1)",
		},
		{
			name:  "preserves legitimate inequalities and prose data label",
			input: `test data: a < b and 1 <= n`,
			want:  `test data: a < b and 1 <= n`,
		},
		{
			name:          "preserves newlines when allowed and strips bidi controls",
			input:         "line1\r\n\u202Eline2\x00",
			allowNewlines: true,
			want:          "line1\nline2",
		},
		{
			name:          "collapses newlines when single-line",
			input:         "line1\nline2\t!",
			allowNewlines: false,
			want:          "line1 line2 !",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := PlainText(tc.input, tc.allowNewlines)
			if got != tc.want {
				t.Fatalf("PlainText(%q, %v) = %q, want %q", tc.input, tc.allowNewlines, got, tc.want)
			}
			lower := strings.ToLower(got)
			for _, forbidden := range []string{"<script", "onerror=", "onload=", "javascript:", "vbscript:", "data:text/html"} {
				if strings.Contains(lower, forbidden) {
					t.Fatalf("PlainText output %q still contains %q", got, forbidden)
				}
			}
		})
	}
}

func TestTagSanitization(t *testing.T) {
	if got := Tag(" <script>alert(1)</script> 动态规划 > "); got != "动态规划" {
		t.Fatalf("Tag = %q, want 动态规划", got)
	}
	if got := Tag("javascript:alert(1)"); strings.Contains(strings.ToLower(got), "javascript:") {
		t.Fatalf("Tag kept javascript protocol: %q", got)
	}
}

func TestMarkdownSanitization(t *testing.T) {
	src := strings.Join([]string{
		"## 题目描述",
		"",
		"给定 $a < b$ 和 $1 \\le n \\le 10^5$。",
		"",
		`<script>window.__xss=1</script>`,
		`<img src=x onerror="alert(1)">`,
		`<div onclick="alert(2)">danger</div>`,
		`[bad1](javascript:alert(1)) [bad2](data:text/html,<script>1</script>) [bad3](vbscript:msgbox(1))`,
		`<javascript:alert(3)>`,
		`[safe](https://example.com/guide)`,
		"",
		"```cpp",
		"#include <iostream>",
		"int main() { return 0; }",
		"```",
	}, "\n")

	got := Markdown(src)
	lower := strings.ToLower(got)
	for _, forbidden := range []string{"<script", "onerror=", "onclick=", "javascript:", "vbscript:", "data:text/html"} {
		if strings.Contains(lower, forbidden) {
			t.Fatalf("Markdown output still contains %q:\n%s", forbidden, got)
		}
	}
	for _, expected := range []string{
		"给定 $a < b$",
		"[safe](https://example.com/guide)",
		"#include <iostream>",
	} {
		if !strings.Contains(got, expected) {
			t.Fatalf("Markdown output lost legitimate content %q:\n%s", expected, got)
		}
	}
}

func TestIsSafeURL(t *testing.T) {
	safe := []string{"https://example.com", "http://127.0.0.1/a", "mailto:user@example.com", "/problems/a-plus-b", "#section"}
	for _, u := range safe {
		if !IsSafeURL(u) {
			t.Errorf("IsSafeURL(%q) = false, want true", u)
		}
	}
	unsafe := []string{
		"",
		"javascript:alert(1)",
		"  JaVa\tScRiPt:alert(1)",
		"data:text/html,<script>alert(1)</script>",
		"vbscript:msgbox(1)",
		"//evil.example/foo",
	}
	for _, u := range unsafe {
		if IsSafeURL(u) {
			t.Errorf("IsSafeURL(%q) = true, want false", u)
		}
	}
}
