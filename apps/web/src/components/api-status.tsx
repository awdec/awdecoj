import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";

import { getHealth } from "@/lib/api";
import { cn } from "@/lib/utils";

type ApiState = "checking" | "online" | "offline";

const stateStyles: Record<ApiState, { dot: string; label: string; icon: typeof CircleCheck }> = {
  checking: {
    dot: "bg-muted-foreground/60",
    label: "检查中",
    icon: LoaderCircle,
  },
  online: {
    dot: "bg-success",
    label: "API 正常",
    icon: CircleCheck,
  },
  offline: {
    dot: "bg-destructive",
    label: "API 离线",
    icon: CircleAlert,
  },
};

export function ApiStatus() {
  const health = useQuery({
    queryKey: ["health"],
    queryFn: ({ signal }) => getHealth(signal),
    refetchInterval: 15_000,
    retry: 1,
    staleTime: 10_000,
  });

  const state: ApiState = health.isPending ? "checking" : health.isError ? "offline" : "online";
  const styles = stateStyles[state];
  const Icon = styles.icon;
  const detail =
    state === "online" && health.data
      ? `${health.data.service} v${health.data.version}`
      : state === "offline"
        ? "无法连接 API，请确认本地服务已启动"
        : "正在连接 API";

  return (
    <span
      className="inline-flex h-8 items-center gap-2 rounded-full border border-border/70 bg-card/60 px-3 text-xs text-muted-foreground"
      title={detail}
      aria-live="polite"
    >
      <span className="relative flex size-2">
        {state === "online" ? (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
        ) : null}
        <span className={cn("relative inline-flex size-2 rounded-full", styles.dot)} />
      </span>
      <span className="hidden sm:inline">{styles.label}</span>
      <Icon
        className={cn(
          "size-3.5",
          state === "online" && "text-success",
          state === "offline" && "text-destructive",
          state === "checking" && "animate-spin",
        )}
        aria-hidden="true"
      />
    </span>
  );
}
