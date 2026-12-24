import { useCallback, useEffect, useState } from "react";

import {
  JUDGE_MODE_STORAGE_KEY,
  loadPreferredJudgeMode,
  savePreferredJudgeMode,
} from "@/features/editor/preferences";
import type { JudgeMode } from "./types";

/**
 * Judge mode preference configured on the own-profile switch and applied when
 * submitting from the problem page. Persists to localStorage and syncs other
 * open tabs via `storage`.
 */
export function usePreferredJudgeMode(syncEnabled = true) {
  const [judgeMode, setJudgeModeState] = useState<JudgeMode>(() => loadPreferredJudgeMode());

  useEffect(() => {
    if (!syncEnabled) {
      return;
    }
    const handleStorage = (event: StorageEvent) => {
      if (event.key === JUDGE_MODE_STORAGE_KEY || event.key === null) {
        setJudgeModeState(loadPreferredJudgeMode());
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [syncEnabled]);

  const setJudgeMode = useCallback((nextMode: JudgeMode) => {
    setJudgeModeState(nextMode);
    savePreferredJudgeMode(nextMode);
  }, []);

  return [judgeMode, setJudgeMode] as const;
}
