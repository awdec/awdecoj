export const ENTRY_EASE = [0.22, 1, 0.36, 1] as const;

export interface EntryOffset {
  opacity?: number;
  x?: number;
  y?: number;
  scale?: number;
  scaleX?: number;
}

export function shouldAnimateLayout(reduceMotion: boolean | null): boolean {
  return !reduceMotion;
}

export function getScrollBehavior(reduceMotion: boolean | null): ScrollBehavior {
  return reduceMotion ? "auto" : "smooth";
}

export function getEntryInitial<T extends EntryOffset>(
  reduceMotion: boolean | null,
  offset: T,
): false | T {
  return reduceMotion ? false : offset;
}

export function getStaggerDelay(
  reduceMotion: boolean | null,
  index: number,
  stepSeconds: number,
  baseSeconds = 0,
): number {
  return reduceMotion ? 0 : baseSeconds + index * stepSeconds;
}
