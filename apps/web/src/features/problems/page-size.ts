export function fitPageSize(height: number, rowHeight: number, gap: number) {
  return Math.max(1, Math.min(50, Math.floor((height + gap) / (rowHeight + gap))));
}

export function pageForOffset(offset: number, pageSize: number) {
  return pageSize > 0 ? Math.floor(offset / pageSize) + 1 : 1;
}
