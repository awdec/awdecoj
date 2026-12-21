import type { JudgeActivityBucket } from "./api";

export const plotWidth = 460;
export const baseline = 104;

export function pulseSeries(buckets: JudgeActivityBucket[]) {
  const sum = totals(buckets);
  const max = Math.max(0, ...buckets.map((b) => b.finished));
  // 两条线共用同一条基线和比例，保留顶部 8 个单位给峰值标记。
  const y = (count: number) => baseline - ((baseline - 8) * count) / (max || 1);
  const points = buckets.map((bucket, i) => ({
    ...bucket,
    hour: localHour(bucket.hour),
    x: (i * plotWidth) / Math.max(1, buckets.length - 1),
    finishedY: y(bucket.finished),
    acceptedY: y(bucket.accepted),
  }));
  return {
    ...sum,
    points,
    peak: max ? points.find((point) => point.finished === max) : undefined,
    rate: sum.finished ? ((100 * sum.accepted) / sum.finished).toFixed(1) + "%" : "—",
  };
}

// Buckets arrive as UTC ISO strings; the axis must show the viewer's local hour.
export function localHour(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "--:--"
    : date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function totals(buckets: JudgeActivityBucket[]): { finished: number; accepted: number } {
  return buckets.reduce(
    (acc, b) => ({ finished: acc.finished + b.finished, accepted: acc.accepted + b.accepted }),
    { finished: 0, accepted: 0 },
  );
}
