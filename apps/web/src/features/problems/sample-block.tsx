import { useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { SampleCase } from "./types";

export function SampleBlock({ sample, index }: { sample: SampleCase; index: number }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
          样例 {index + 1}
        </h3>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SamplePane label="输入" value={sample.input} />
        <SamplePane label="输出" value={sample.output} />
      </div>
      {sample.explanation ? (
        <p className="text-xs leading-relaxed text-muted-foreground">{sample.explanation}</p>
      ) : null}
    </div>
  );
}

function SamplePane({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access may be denied; keep the sample visible.
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border/70 bg-muted/20">
      <div className="flex items-center justify-between border-b border-border/60 px-3 py-1.5">
        <span className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-6 text-muted-foreground"
              onClick={copy}
              aria-label={`复制${label}`}
            >
              {copied ? (
                <Check className="size-3 text-success" aria-hidden="true" />
              ) : (
                <Copy className="size-3" aria-hidden="true" />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{copied ? "已复制" : `复制${label}`}</TooltipContent>
        </Tooltip>
      </div>
      <pre className="max-h-40 overflow-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
        {value}
      </pre>
    </div>
  );
}
