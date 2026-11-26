import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface HeatmapPoint {
  date: string;
  count: number;
}

interface DayCell {
  date: string;
  count: number;
}

function formatUTCDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function cellLevelClass(count: number): string {
  if (count <= 0) return "bg-muted/70";
  if (count === 1) return "bg-emerald-500/35";
  if (count <= 3) return "bg-emerald-500/65";
  return "bg-emerald-500";
}

export function ActivityHeatmap({ points }: { points: HeatmapPoint[] }) {
  const countsByDate = new Map<string, number>();
  for (const point of points) {
    countsByDate.set(point.date, point.count);
  }

  const now = new Date();
  const totalDays = 365;
  const cells: (DayCell | null)[] = [];
  const startDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (totalDays - 1)),
  );

  for (let pad = 0; pad < startDate.getUTCDay(); pad += 1) {
    cells.push(null);
  }
  for (let offset = 0; offset < totalDays; offset += 1) {
    const day = new Date(startDate.getTime() + offset * 86_400_000);
    const key = formatUTCDate(day);
    cells.push({ date: key, count: countsByDate.get(key) ?? 0 });
  }

  const weeks: (DayCell | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const totalRecent = points.reduce((sum, item) => sum + item.count, 0);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle>近 365 天提交热力图</CardTitle>
        <span className="text-xs text-muted-foreground">共 {totalRecent} 次提交</span>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex gap-1" role="img" aria-label="近 365 天提交热力图">
            {weeks.map((week, weekIdx) => (
              <div key={weekIdx} className="flex flex-col gap-1">
                {week.map((cell, dayIdx) =>
                  cell ? (
                    <span
                      key={cell.date}
                      title={`${cell.date}：${cell.count} 次提交`}
                      className={`size-2.5 rounded-[2px] ${cellLevelClass(cell.count)}`}
                    />
                  ) : (
                    <span key={`pad-${weekIdx}-${dayIdx}`} className="size-2.5" />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground">
          <span>少</span>
          <span className="size-2.5 rounded-[2px] bg-muted/70" />
          <span className="size-2.5 rounded-[2px] bg-emerald-500/35" />
          <span className="size-2.5 rounded-[2px] bg-emerald-500/65" />
          <span className="size-2.5 rounded-[2px] bg-emerald-500" />
          <span>多</span>
        </div>
      </CardContent>
    </Card>
  );
}
