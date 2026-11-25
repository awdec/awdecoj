import { useQuery } from "@tanstack/react-query";

import { getSubmission } from "./api";

export function useSubmissionQuery(id: string | null | undefined) {
  return useQuery({
    queryKey: ["submission", id],
    queryFn: ({ signal }) => getSubmission(id ?? "", signal),
    enabled: Boolean(id),
    retry: 1,
    refetchInterval: (query) => {
      if (query.state.status === "error") {
        return false;
      }
      return query.state.data?.status === "FINISHED" ? false : 1200;
    },
  });
}
