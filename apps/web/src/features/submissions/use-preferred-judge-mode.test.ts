import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { JUDGE_MODE_STORAGE_KEY } from "@/features/editor/preferences";
import { usePreferredJudgeMode } from "./use-preferred-judge-mode";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe("usePreferredJudgeMode", () => {
  it("reads the stored preference and persists changes", () => {
    window.localStorage.setItem(JUDGE_MODE_STORAGE_KEY, "ioi");
    const { result } = renderHook(() => usePreferredJudgeMode());
    expect(result.current[0]).toBe("ioi");

    act(() => {
      result.current[1]("icpc");
    });
    expect(result.current[0]).toBe("icpc");
    expect(window.localStorage.getItem(JUDGE_MODE_STORAGE_KEY)).toBe("icpc");
  });

  it("syncs updates from another tab via the storage event", () => {
    const { result } = renderHook(() => usePreferredJudgeMode());
    expect(result.current[0]).toBe("icpc");

    window.localStorage.setItem(JUDGE_MODE_STORAGE_KEY, "ioi");
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: JUDGE_MODE_STORAGE_KEY,
          newValue: "ioi",
        }),
      );
    });
    expect(result.current[0]).toBe("ioi");
  });
});
