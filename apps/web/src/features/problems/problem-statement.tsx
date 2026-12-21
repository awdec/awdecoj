import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import "katex/dist/katex.min.css";

import { rehypeSanitizeProblemMarkdown, rehypeVerifyNoUnsafe, sanitizeUrl } from "@/lib/sanitize";

export function ProblemStatement({
  markdown,
  problemSlug,
}: {
  markdown: string;
  problemSlug?: string;
}) {
  return (
    <div className="problem-prose">
      <ReactMarkdown
        skipHtml
        urlTransform={(value, key) => {
          const safe = sanitizeUrl(value);
          if (
            key === "src" &&
            problemSlug &&
            /^\/api\/v1\/statement-images\/[a-f0-9]{64}\.(png|jpg)$/.test(safe)
          ) {
            return safe + "?problem=" + encodeURIComponent(problemSlug);
          }
          return safe;
        }}
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          rehypeSanitizeProblemMarkdown,
          [rehypeKatex, { throwOnError: false, strict: false, trust: false }],
          rehypeVerifyNoUnsafe,
        ]}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
