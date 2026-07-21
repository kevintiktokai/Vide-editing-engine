export interface Interval {
  start: number;
  end: number;
}

/** Merge overlapping/adjacent intervals (gap <= tolerance) into a sorted list. */
export function mergeIntervals(intervals: Interval[], tolerance = 0): Interval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const cur of sorted) {
    const last = merged[merged.length - 1];
    if (last && cur.start <= last.end + tolerance) {
      last.end = Math.max(last.end, cur.end);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/** Complement of `remove` within [0, total] — i.e. the parts to KEEP. */
export function complementIntervals(total: number, remove: Interval[]): Interval[] {
  const merged = mergeIntervals(remove);
  const keep: Interval[] = [];
  let cursor = 0;
  for (const r of merged) {
    const start = Math.max(0, r.start);
    if (start > cursor) keep.push({ start: cursor, end: Math.min(start, total) });
    cursor = Math.max(cursor, Math.min(r.end, total));
  }
  if (cursor < total) keep.push({ start: cursor, end: total });
  return keep.filter((k) => k.end > k.start);
}

/** Drop intervals shorter than `minLen`. */
export function dropShort(intervals: Interval[], minLen: number): Interval[] {
  return intervals.filter((i) => i.end - i.start >= minLen);
}

export function totalDuration(intervals: Interval[]): number {
  return intervals.reduce((sum, i) => sum + (i.end - i.start), 0);
}
