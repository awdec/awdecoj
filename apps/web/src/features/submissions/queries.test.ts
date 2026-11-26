import { describe, expect, it } from "vitest";

import { ApiRequestError } from "@/lib/api";
import { getSubmissionRefetchInterval, isTerminalSubmissionStatus } from "./queries";

describe("submission polling and SSE fallback", () => {
  it("keeps polling while a submission is unfinished and SSE is inactive", () => {
    expect(getSubmissionRefetchInterval({ status: "pending" })).toBe(1200);
    expect(getSubmissionRefetchInterval({ status: "success", data: { status: "PENDING" } })).toBe(
      1200,
    );
    expect(getSubmissionRefetchInterval({ status: "success", data: { status: "COMPILING" } })).toBe(
      1200,
    );
    expect(getSubmissionRefetchInterval({ status: "success", data: { status: "RUNNING" } })).toBe(
      1200,
    );
  });

  it("pauses HTTP short polling while SSE stream is actively connected", () => {
    expect(
      getSubmissionRefetchInterval({ status: "success", data: { status: "RUNNING" } }, true),
    ).toBe(false);
    // Once SSE drops (sseConnected=false), short polling automatically resumes.
    expect(
      getSubmissionRefetchInterval({ status: "success", data: { status: "RUNNING" } }, false),
    ).toBe(1200);
  });

  it("keeps polling after a request error so network recovery is automatic", () => {
    expect(getSubmissionRefetchInterval({ status: "error" })).toBe(1200);
    expect(getSubmissionRefetchInterval({ status: "error", data: { status: "RUNNING" } })).toBe(
      1200,
    );
  });

  it("stops polling a finished or inaccessible submission", () => {
    expect(getSubmissionRefetchInterval({ status: "success", data: { status: "FINISHED" } })).toBe(
      false,
    );
    expect(
      getSubmissionRefetchInterval({
        status: "error",
        error: new ApiRequestError("not found", 404),
      }),
    ).toBe(false);
  });

  it("treats CANCELLED as terminal so list pages stop polling cancelled rows", () => {
    expect(getSubmissionRefetchInterval({ status: "success", data: { status: "CANCELLED" } })).toBe(
      false,
    );
    expect(isTerminalSubmissionStatus("CANCELLED")).toBe(true);
    expect(isTerminalSubmissionStatus("FINISHED")).toBe(true);
    expect(isTerminalSubmissionStatus("PENDING")).toBe(false);
    expect(isTerminalSubmissionStatus("RUNNING")).toBe(false);
    expect(isTerminalSubmissionStatus(undefined)).toBe(false);
  });
});
