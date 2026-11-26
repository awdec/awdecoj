// Non-React part of the command palette: event name, item model and filtering live here so the
// component file keeps fast-refresh semantics.

export const OPEN_COMMAND_PALETTE_EVENT = "oj:open-command-palette";

/** Opens the global command palette from anywhere (e.g. the header search button). */
export function openCommandPalette(): void {
  window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT));
}

export type CommandGroup = "跳转" | "题目" | "操作";

export interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  /** Extra text matched by the filter but not shown as the main label. */
  keywords?: string;
  group: CommandGroup;
  run: () => void;
}

export const GROUP_ORDER: CommandGroup[] = ["跳转", "题目", "操作"];
export const SEARCH_DEBOUNCE_MS = 200;

// Case-insensitive substring match over label, keywords and hint. Kept dependency-free on purpose:
// fuzzy scoring adds a library and makes "why is this result first" hard to explain.
export function filterCommandItems(items: CommandItem[], query: string): CommandItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((item) =>
    `${item.label} ${item.keywords ?? ""} ${item.hint ?? ""}`.toLowerCase().includes(needle),
  );
}
