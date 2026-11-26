export function shouldAnimateLayout(reduceMotion: boolean | null): boolean {
  return !reduceMotion;
}

export function getScrollBehavior(reduceMotion: boolean | null): ScrollBehavior {
  return reduceMotion ? "auto" : "smooth";
}
