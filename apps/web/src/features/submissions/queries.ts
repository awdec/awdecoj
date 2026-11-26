import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiRequestError } from "@/lib/api";
import { getSubmission } from "./api";
import type { Submission, SubmissionStatus, Verdict } from "./types";

interface SubmissionQueryState {
  status: "pending" | "error" | "success";
  data?: { status: SubmissionStatus };
  error?: unknown;
}

interface SubmissionStatusEventPayload {
  submissionId: string;
  status: SubmissionStatus;
  verdict: Verdict | null;
  passedCount: number;
  totalCount: number;
  currentCase: number;
  timeMs: number | null;
  memoryKb: number | null;
}

// FINISHED and CANCELLED are the terminal submission states: nothing more will arrive, so polling
// and SSE subscriptions must stop for both.
export function isTerminalSubmissionStatus(status: SubmissionStatus | undefined): boolean {
  return status === "FINISHED" || status === "CANCELLED";
}

export function getSubmissionRefetchInterval(
  state: SubmissionQueryState,
  sseConnected = false,
): number | false {
  if (isTerminalSubmissionStatus(state.data?.status)) {
    return false;
  }
  if (state.error instanceof ApiRequestError && state.error.status === 404) {
    return false;
  }
  if (sseConnected) {
    return false;
  }
  return 1200;
}

export function useSubmissionQuery(id: string | null | undefined) {
  const queryClient = useQueryClient();
  const [sseConnected, setSseConnected] = useState(false);

  const query = useQuery({
    queryKey: ["submission", id],
    queryFn: ({ signal }) => getSubmission(id ?? "", signal),
    enabled: Boolean(id),
    retry: 1,
    refetchInterval: (q) => getSubmissionRefetchInterval(q.state, sseConnected),
  });

  const finished = isTerminalSubmissionStatus(query.data?.status);
  const notFound = query.error instanceof ApiRequestError && query.error.status === 404;

  useEffect(() => {
    if (!id || finished || notFound || typeof EventSource === "undefined") {
      return;
    }

    const source = new EventSource(`/api/v1/submissions/${encodeURIComponent(id)}/events`, {
      withCredentials: true,
    });

    source.onopen = () => {
      setSseConnected(true);
    };

    const onStatus = (event: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(event.data) as SubmissionStatusEventPayload;
        queryClient.setQueryData<Submission>(["submission", id], (previous) => {
          if (!previous) {
            return previous;
          }
          return {
            ...previous,
            status: payload.status,
            verdict: payload.verdict,
            passedCount: payload.passedCount,
            totalCount: payload.totalCount,
            currentCase: payload.currentCase,
            timeMs: payload.timeMs,
            memoryKb: payload.memoryKb,
          };
        });
        if (isTerminalSubmissionStatus(payload.status)) {
          setSseConnected(false);
          source.close();
          void queryClient.invalidateQueries({ queryKey: ["submission", id] });
          void queryClient.invalidateQueries({ queryKey: ["admin-submission-attempts", id] });
        }
      } catch {
        // Ignore malformed event frames; short polling will recover if needed.
      }
    };

    source.addEventListener("status", onStatus as EventListener);

    source.onerror = () => {
      // Automatically degrade to short polling when SSE disconnects or is blocked.
      setSseConnected(false);
      source.close();
    };

    return () => {
      setSseConnected(false);
      source.removeEventListener("status", onStatus as EventListener);
      source.close();
    };
  }, [id, finished, notFound, queryClient]);

  return query;
}
