import { describe, expect, it } from "vitest";

import type { SampleRunResponse } from "./types";
import { MAX_CUSTOM_INPUT_BYTES, isCustomInputTooLarge, isSampleRunBusy } from "./sample-run-utils";

function makeRun(status: SampleRunResponse["status"]): SampleRunResponse {
  return {
    id: "run-1",
    language: "cpp20",
    status,
    verdict: status === "FINISHED" ? "AC" : null,
    compileLog: null,
    cases: [],
    createdAt: "2026-12-23T07:00:00Z",
    finishedAt: status === "FINISHED" ? "2026-12-23T07:00:02Z" : null,
  };
}

describe("sample run utils", () => {
  it("measures UTF-8 bytes and only limits custom input mode", () => {
    expect(MAX_CUSTOM_INPUT_BYTES).toBe(4096);
    expect(isCustomInputTooLarge("custom", "a".repeat(4096))).toBe(false);
    expect(isCustomInputTooLarge("custom", "a".repeat(4097))).toBe(true);
    // 1366 个中文字符按 UTF-8 占 4098 字节，超过 4 KiB。
    expect(isCustomInputTooLarge("custom", "汉".repeat(1366))).toBe(true);
    expect(isCustomInputTooLarge("custom", "汉".repeat(1365))).toBe(false);
    expect(isCustomInputTooLarge("samples", "汉".repeat(2000))).toBe(false);
  });

  it("reports busy across creation and non-terminal polling states", () => {
    expect(isSampleRunBusy(false, null)).toBe(false);
    expect(isSampleRunBusy(true, null)).toBe(true);
    expect(isSampleRunBusy(true, makeRun("FINISHED"))).toBe(true);
    expect(isSampleRunBusy(false, makeRun("PENDING"))).toBe(true);
    expect(isSampleRunBusy(false, makeRun("RUNNING"))).toBe(true);
    expect(isSampleRunBusy(false, makeRun("FINISHED"))).toBe(false);
  });
});
