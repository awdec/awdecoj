import { useId, useMemo, useState } from "react";

import type { JudgeActivityBucket } from "./api";
import { baseline, plotWidth, pulseSeries } from "./pulse-math";

export function JudgePulse({ buckets }: { buckets: JudgeActivityBucket[] }) {
  const gradient = useId();
  const [selected, setSelected] = useState<number | null>(null);
  const { points, peak, rate, finished, accepted } = useMemo(() => pulseSeries(buckets), [buckets]);
  const last = points.length - 1;
  const index = selected ?? last;
  const current = points[index];
  const detail = current && `${current.hour} · 判题 ${current.finished} · 通过 ${current.accepted}`;
  const totalLine = points.map((p) => `${p.x},${p.finishedY}`).join(" ");
  const acceptedLine = points.map((p) => `${p.x},${p.acceptedY}`).join(" ");

  return (
    <div className="@container">
      <dl className="grid grid-cols-3 divide-x divide-border/80">
        <Metric label="判题次数" value={finished} dot="bg-primary" />
        <Metric label="通过次数" value={accepted} dot="bg-success" />
        <Metric label="通过率" value={rate} />
      </dl>
      <div className="relative mt-3 h-28 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
        <svg
          role="img"
          aria-label={`近 24 小时共完成 ${finished} 次判题，其中 ${accepted} 次通过`}
          className="h-full w-full overflow-visible"
          viewBox={`0 0 ${plotWidth} 112`}
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--primary)" stopOpacity=".3" />
              <stop offset="1" stopColor="var(--primary)" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {[8, 56, baseline].map((y) => (
            <line
              key={y}
              x2={plotWidth}
              y1={y}
              y2={y}
              className="stroke-border"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {peak && (
            <>
              <polygon
                points={`0,${baseline} ${totalLine} ${plotWidth},${baseline}`}
                fill={`url(#${gradient})`}
              />
              <g fill="none" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round">
                <polyline
                  points={totalLine}
                  className="stroke-primary"
                  vectorEffect="non-scaling-stroke"
                />
                <polyline
                  points={acceptedLine}
                  className="stroke-success"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            </>
          )}
        </svg>
        {peak && (
          <span
            aria-hidden="true"
            className="absolute top-2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-primary ring-4 ring-primary/15"
            style={{ left: `${(peak.x / plotWidth) * 100}%` }}
          />
        )}
        {current && selected !== null && (
          <>
            <div
              className="absolute inset-y-2 w-px bg-foreground/30"
              style={{ left: `${(current.x / plotWidth) * 100}%` }}
            />
            <div
              role="tooltip"
              className="pointer-events-none absolute bottom-full z-10 max-w-full -translate-x-1/2 rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground tabular-nums shadow-md"
              style={{
                left: `clamp(6rem, ${(current.x / plotWidth) * 100}%, 100% - 6rem)`,
                width: "max-content",
              }}
            >
              {detail}
            </div>
          </>
        )}
        {current && (
          <input
            type="range"
            aria-label="按小时查看判题数据"
            aria-valuetext={detail}
            min={0}
            max={last}
            value={index}
            className="absolute inset-0 m-0 h-full w-full cursor-crosshair opacity-0"
            onFocus={() => setSelected(index)}
            onBlur={() => setSelected(null)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSelected(null);
            }}
            onChange={(event) => setSelected(event.currentTarget.valueAsNumber)}
            onPointerMove={(event) => {
              if (event.pointerType !== "mouse") return;
              const rect = event.currentTarget.getBoundingClientRect();
              setSelected(
                Math.max(
                  0,
                  Math.min(last, Math.round(((event.clientX - rect.left) / rect.width) * last)),
                ),
              );
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === "mouse") setSelected(null);
            }}
          />
        )}
      </div>
      <div className="relative h-4 font-mono text-[11px] text-muted-foreground" aria-hidden="true">
        {points.map((p, i) =>
          i === 0 || i === last || (i % 6 === 0 && last - i >= 4) ? (
            <span
              key={i}
              className={
                i === 0 || i === last || i % 12 === 0
                  ? "absolute"
                  : "absolute hidden @min-[19rem]:block"
              }
              style={{
                left: `${(p.x / plotWidth) * 100}%`,
                transform: i === 0 ? "none" : i === last ? "translateX(-100%)" : "translateX(-50%)",
              }}
            >
              {p.hour}
            </span>
          ) : null,
        )}
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-1 text-xs text-muted-foreground tabular-nums">
        <span>近 24 小时</span>
        <span>{peak ? `峰值 ${peak.hour} · ${peak.finished} 次` : "暂无判题记录"}</span>
      </div>
    </div>
  );
}

function Metric({ label, value, dot }: { label: string; value: string | number; dot?: string }) {
  return (
    <div className="min-w-0 not-first:pl-2 @min-[22rem]:not-first:pl-5">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {dot && <span className={`size-2 rounded-full ${dot}`} aria-hidden="true" />}
        {label}
      </dt>
      <dd className="mt-1 text-lg font-semibold tracking-tight tabular-nums @min-[22rem]:text-2xl">
        {value}
      </dd>
    </div>
  );
}
