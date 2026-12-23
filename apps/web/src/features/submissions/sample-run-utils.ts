import type { SampleRunResponse } from "./types";

export const MAX_CUSTOM_INPUT_BYTES = 4 * 1024;

export function isCustomInputTooLarge(mode: "samples" | "custom", customInput: string): boolean {
  return mode === "custom" && new TextEncoder().encode(customInput).length > MAX_CUSTOM_INPUT_BYTES;
}

export function isSampleRunBusy(
  creating: boolean,
  run: SampleRunResponse | null | undefined,
): boolean {
  return creating || Boolean(run && run.status !== "FINISHED");
}
