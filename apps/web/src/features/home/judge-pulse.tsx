import type { JudgeActivityBucket } from "./api";
import { pulseBars, totals } from "./pulse-math";

export function JudgePulse({ buckets }: { buckets: JudgeActivityBucket[] }) {
  const bars = pulseBars(buckets);
  const sum = totals(buckets);
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="font-mono text-2xl font-semibold tabular-nums">{sum.finished}</span>
        <span className="text-xs text-muted-foreground">次判题 · AC {sum.accepted}</span>
        <span className="ml-auto text-[11px] text-muted-foreground">近 24 小时，按小时</span>
      </div>
      <div
        className="mt-4 flex h-24 items-end gap-1"
        role="img"
        aria-label={`近 24 小时共完成 ${sum.finished} 次判题，其中 ${sum.accepted} 次通过`}
      >
        {bars.map((bar) => (
          <div
            key={bar.label}
            className="flex-1 rounded-t-sm bg-primary/70 transition-[height] hover:bg-primary"
            style={{ height: `${Math.max(bar.height, 3)}%` }}
            title={bar.label}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
        <span>{bars[0]?.hour ?? ""}</span>
        <span>{bars[3]?.hour ?? ""}</span>
        <span>{bars[6]?.hour ?? ""}</span>
        <span>{bars[9]?.hour ?? ""}</span>
        <span>{bars[12]?.hour ?? ""}</span>
        <span>{bars[15]?.hour ?? ""}</span>
        <span>{bars[18]?.hour ?? ""}</span>
        <span>{bars[21]?.hour ?? ""}</span>
        <span>{bars[23]?.hour ?? ""}</span>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        每根柱是一个整点小时；悬停可看该小时的判题数与通过数。
      </p>
    </div>
  );
}
