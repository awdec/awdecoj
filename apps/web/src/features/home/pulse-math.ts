import type { JudgeActivityBucket } from "./api";

export interface PulseBar {
  label: string;
  hour: string;
  height: number;
  finished: number;
  accepted: number;
}

// Maps hourly buckets to 0–100% heights. A linear scale flattens quiet hours to nothing, so the
// height follows the square root of the count while the tooltip keeps the exact numbers.
export function pulseBars(buckets: JudgeActivityBucket[]): PulseBar[] {
  const peak = Math.max(1, ...buckets.map((b) => b.finished));
  return buckets.map((b) => ({
    label: `${localHour(b.hour)} · ${b.finished} 次 · AC ${b.accepted}`,
    hour: localHour(b.hour),
    height: Math.round(Math.sqrt(b.finished / peak) * 100),
    finished: b.finished,
    accepted: b.accepted,
  }));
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
