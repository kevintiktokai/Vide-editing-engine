import { describe, it, expect } from 'vitest';
import { complementIntervals, dropShort, mergeIntervals, totalDuration } from '../src/utils/intervals.js';

describe('interval math', () => {
  it('merges overlapping and adjacent intervals', () => {
    const merged = mergeIntervals([
      { start: 0, end: 2 },
      { start: 1.9, end: 3 },
      { start: 5, end: 6 },
    ]);
    expect(merged).toEqual([
      { start: 0, end: 3 },
      { start: 5, end: 6 },
    ]);
  });

  it('computes the complement (kept parts) within a total', () => {
    const keep = complementIntervals(10, [
      { start: 2, end: 3 },
      { start: 6, end: 7 },
    ]);
    expect(keep).toEqual([
      { start: 0, end: 2 },
      { start: 3, end: 6 },
      { start: 7, end: 10 },
    ]);
  });

  it('returns the whole range when nothing is removed', () => {
    expect(complementIntervals(5, [])).toEqual([{ start: 0, end: 5 }]);
  });

  it('drops slivers below the minimum length', () => {
    const kept = dropShort([{ start: 0, end: 0.1 }, { start: 1, end: 3 }], 0.35);
    expect(kept).toEqual([{ start: 1, end: 3 }]);
  });

  it('totals durations', () => {
    expect(totalDuration([{ start: 0, end: 2 }, { start: 5, end: 6 }])).toBe(3);
  });
});
