import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import "katex/dist/katex.min.css";

import { rehypeSanitizeProblemMarkdown, rehypeVerifyNoUnsafe, sanitizeUrl } from "@/lib/sanitize";

export function ProblemStatement({ markdown }: { markdown: string }) {
  return (
    <div className="problem-prose">
      <ReactMarkdown
        skipHtml
        urlTransform={sanitizeUrl}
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
