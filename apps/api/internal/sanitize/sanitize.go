// Package sanitize provides whitelist input sanitization for user-supplied text and Markdown.
package sanitize

import (
	"regexp"
	"strings"
	"unicode"
)

var (
	scriptBlockPattern = regexp.MustCompile(`(?is)<script\b[^>]*>.*?(?:</script\s*>|$)`)
	styleBlockPattern  = regexp.MustCompile(`(?is)<style\b[^>]*>.*?(?:</style\s*>|$)`)
	htmlTagPattern     = regexp.MustCompile(`</?[a-zA-Z!?/][^>]*>`)
	// Unclosed tags at the end of input (e.g. "<img src=x onerror=alert(1)") could become
	// active if ever concatenated with later markup.
	unclosedTagPattern   = regexp.MustCompile(`(?i)</?(?:script|style|iframe|object|embed|svg|math|img|a|div|span|form|input|link|meta|base)\b[^>\n]*$`)
	eventAttrPattern     = regexp.MustCompile(`(?i)\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)`)
	jsOrVbsSchemePattern = regexp.MustCompile(`(?i)(?:j[\s\x00-\x1f]*a[\s\x00-\x1f]*v[\s\x00-\x1f]*a[\s\x00-\x1f]*s[\s\x00-\x1f]*c[\s\x00-\x1f]*r[\s\x00-\x1f]*i[\s\x00-\x1f]*p[\s\x00-\x1f]*t|v[\s\x00-\x1f]*b[\s\x00-\x1f]*s[\s\x00-\x1f]*c[\s\x00-\x1f]*r[\s\x00-\x1f]*i[\s\x00-\x1f]*p[\s\x00-\x1f]*t)\s*:`)
	dataURIPattern       = regexp.MustCompile(`(?i)\bdata\s*:\s*(?:[a-z0-9.+-]+/[a-z0-9.+-]+(?:[;,][a-z0-9=+-]*)?|[,;])`)
	markdownLinkPattern  = regexp.MustCompile(`(!?\[[^\]]*\]\()\s*([^)\s]+(?:\s+"[^"]*")?)\s*(\))`)
	markdownAutoLinkPat  = regexp.MustCompile(`<([a-zA-Z][a-zA-Z0-9+.-]*:[^>\s]+)>`)
)

// PlainText strips HTML tags, script/style blocks, inline event handlers, dangerous URI schemes,
// and control/directional-override characters from plain-text user fields.
func PlainText(raw string, allowNewlines bool) string {
	cleaned := stripControlAndBidi(raw, allowNewlines)
	cleaned = scriptBlockPattern.ReplaceAllString(cleaned, "")
	cleaned = styleBlockPattern.ReplaceAllString(cleaned, "")
	cleaned = htmlTagPattern.ReplaceAllString(cleaned, "")
	cleaned = unclosedTagPattern.ReplaceAllString(cleaned, "")
	cleaned = eventAttrPattern.ReplaceAllString(cleaned, "")
	cleaned = stripDangerousProtocols(cleaned)
	if !allowNewlines {
		cleaned = strings.Join(strings.Fields(cleaned), " ")
	}
	return strings.TrimSpace(cleaned)
}

// Tag sanitizes a problem tag name: single-line plain text without angle brackets.
func Tag(raw string) string {
	cleaned := PlainText(raw, false)
	cleaned = strings.NewReplacer("<", "", ">", "").Replace(cleaned)
	return strings.TrimSpace(cleaned)
}

// Markdown sanitizes problem statement Markdown outside fenced code blocks, inline code spans,
// and LaTeX math expressions so legitimate C++ headers (#include <iostream>) and inequalities
// ($a < b$) remain intact while raw HTML, event attributes, and dangerous URL protocols are stripped.
func Markdown(raw string) string {
	normalized := stripControlAndBidi(raw, true)
	var out strings.Builder
	out.Grow(len(normalized))

	lines := strings.Split(normalized, "\n")
	inFence := false
	fenceChar := byte(0)
	fenceLen := 0

	for i, line := range lines {
		if i > 0 {
			out.WriteByte('\n')
		}
		trimmed := strings.TrimLeft(line, " \t")
		if !inFence {
			if ch, n, ok := matchFenceStart(trimmed); ok {
				inFence = true
				fenceChar = ch
				fenceLen = n
				out.WriteString(line)
				continue
			}
			out.WriteString(sanitizeMarkdownLine(line))
			continue
		}

		out.WriteString(line)
		if matchFenceEnd(trimmed, fenceChar, fenceLen) {
			inFence = false
			fenceChar = 0
			fenceLen = 0
		}
	}

	return strings.TrimSpace(out.String())
}

// IsSafeURL reports whether rawURL uses an allowed protocol (http, https, mailto) or is relative.
func IsSafeURL(rawURL string) bool {
	trimmed := strings.TrimSpace(stripControlAndBidi(rawURL, false))
	if trimmed == "" {
		return false
	}
	if strings.HasPrefix(trimmed, "//") {
		return false
	}
	// Strip whitespace/control characters when checking scheme obfuscation like "java\tscript:".
	compact := strings.Map(func(r rune) rune {
		if unicode.IsSpace(r) || unicode.IsControl(r) {
			return -1
		}
		return r
	}, trimmed)

	colon := strings.IndexByte(compact, ':')
	if colon == -1 {
		return true
	}
	slash := strings.IndexByte(compact, '/')
	question := strings.IndexByte(compact, '?')
	hash := strings.IndexByte(compact, '#')
	if (slash != -1 && colon > slash) || (question != -1 && colon > question) || (hash != -1 && colon > hash) {
		return true
	}
	scheme := strings.ToLower(compact[:colon])
	return scheme == "http" || scheme == "https" || scheme == "mailto"
}

func sanitizeMarkdownLine(line string) string {
	// Split line into prose segments vs inline code (`...`) and math ($...$ / $$...$$).
	var out strings.Builder
	var prose strings.Builder
	flushProse := func() {
		if prose.Len() == 0 {
			return
		}
		out.WriteString(sanitizeMarkdownProse(prose.String()))
		prose.Reset()
	}

	n := len(line)
	for i := 0; i < n; {
		if line[i] == '`' {
			ticks := 1
			for i+ticks < n && line[i+ticks] == '`' {
				ticks++
			}
			end := findClosingTicks(line, i+ticks, ticks)
			if end != -1 {
				flushProse()
				out.WriteString(line[i : end+ticks])
				i = end + ticks
				continue
			}
		}
		if line[i] == '$' && (i == 0 || line[i-1] != '\\') {
			delimLen := 1
			if i+1 < n && line[i+1] == '$' {
				delimLen = 2
			}
			end := findClosingMath(line, i+delimLen, delimLen)
			if end != -1 {
				flushProse()
				out.WriteString(stripDangerousProtocols(line[i : end+delimLen]))
				i = end + delimLen
				continue
			}
		}
		prose.WriteByte(line[i])
		i++
	}
	flushProse()
	return out.String()
}

func sanitizeMarkdownProse(segment string) string {
	cleaned := scriptBlockPattern.ReplaceAllString(segment, "")
	cleaned = styleBlockPattern.ReplaceAllString(cleaned, "")
	cleaned = markdownAutoLinkPat.ReplaceAllStringFunc(cleaned, func(match string) string {
		inner := match[1 : len(match)-1]
		if !IsSafeURL(inner) {
			return ""
		}
		return match
	})
	cleaned = markdownLinkPattern.ReplaceAllStringFunc(cleaned, func(match string) string {
		parts := markdownLinkPattern.FindStringSubmatch(match)
		if len(parts) != 4 {
			return match
		}
		target := parts[2]
		urlPart := target
		if idx := strings.IndexAny(target, " \t"); idx != -1 {
			urlPart = target[:idx]
		}
		if !IsSafeURL(urlPart) {
			return parts[1] + "#" + parts[3]
		}
		return match
	})
	cleaned = htmlTagPattern.ReplaceAllString(cleaned, "")
	cleaned = unclosedTagPattern.ReplaceAllString(cleaned, "")
	cleaned = eventAttrPattern.ReplaceAllString(cleaned, "")
	cleaned = stripDangerousProtocols(cleaned)
	return cleaned
}

func stripDangerousProtocols(s string) string {
	s = jsOrVbsSchemePattern.ReplaceAllString(s, "")
	s = dataURIPattern.ReplaceAllString(s, "")
	return s
}

func stripControlAndBidi(s string, allowNewlines bool) string {
	if allowNewlines {
		s = strings.ReplaceAll(s, "\r\n", "\n")
		s = strings.ReplaceAll(s, "\r", "\n")
	}
	return strings.Map(func(r rune) rune {
		if isBidiControl(r) {
			return -1
		}
		if r == '\n' || r == '\t' {
			if allowNewlines {
				return r
			}
			return ' '
		}
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, s)
}

func isBidiControl(r rune) bool {
	return r == '\u200E' || r == '\u200F' ||
		(r >= '\u202A' && r <= '\u202E') ||
		(r >= '\u2066' && r <= '\u2069')
}

func matchFenceStart(trimmed string) (byte, int, bool) {
	if len(trimmed) < 3 {
		return 0, 0, false
	}
	ch := trimmed[0]
	if ch != '`' && ch != '~' {
		return 0, 0, false
	}
	count := 0
	for count < len(trimmed) && trimmed[count] == ch {
		count++
	}
	if count < 3 {
		return 0, 0, false
	}
	if ch == '`' && strings.ContainsRune(trimmed[count:], '`') {
		return 0, 0, false
	}
	return ch, count, true
}

func matchFenceEnd(trimmed string, fenceChar byte, minLen int) bool {
	if len(trimmed) < minLen || trimmed[0] != fenceChar {
		return false
	}
	count := 0
	for count < len(trimmed) && trimmed[count] == fenceChar {
		count++
	}
	return count >= minLen && strings.TrimSpace(trimmed[count:]) == ""
}

func findClosingTicks(line string, start, ticks int) int {
	for i := start; i < len(line); {
		if line[i] == '`' {
			run := 1
			for i+run < len(line) && line[i+run] == '`' {
				run++
			}
			if run == ticks {
				return i
			}
			i += run
			continue
		}
		i++
	}
	return -1
}

func findClosingMath(line string, start, delimLen int) int {
	for i := start; i < len(line); i++ {
		if line[i] == '\\' {
			i++
			continue
		}
		if delimLen == 2 {
			if i+1 < len(line) && line[i] == '$' && line[i+1] == '$' {
				return i
			}
		} else if line[i] == '$' {
			return i
		}
	}
	return -1
}
