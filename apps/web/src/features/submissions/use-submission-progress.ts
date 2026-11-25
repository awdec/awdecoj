import { useEffect, useState } from "react";

import { deriveMockSubmission, saveMockSubmission } from "./mock-judge";
import type { Submission } from "./types";

export function useSubmissionProgress(initial: Submission): Submission {
  const [submission, setSubmission] = useState<Submission>(() => deriveMockSubmission(initial));

  useEffect(() => {
    saveMockSubmission(submission);
  }, [submission]);

  useEffect(() => {
    if (submission.status === "FINISHED") {
      return;
    }

    const timer = window.setInterval(() => {
      setSubmission((current) => {
        const next = deriveMockSubmission(current);
        return next.status === current.status ? current : next;
      });
    }, 400);

    return () => window.clearInterval(timer);
  }, [submission.status]);

  return submission;
}
