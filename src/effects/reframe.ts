import type { ResolvedReframe } from '../pipeline/renderGraph.js';
import { fmt } from './layout.js';

/**
 * Build the reframe (vertical crop) filters. In `static` mode this is a plain
 * cover-crop. In `face` mode we crop a target-aspect window whose centre follows a
 * smoothed face track, expressed as a piecewise-linear function of `t` so ffmpeg
 * animates the crop per-frame (auto-reframe / face tracking, ARCHITECTURE.md §14).
 * Returns filters WITHOUT the trailing fps (the caller appends it).
 */
export function buildReframeFilters(
  reframe: ResolvedReframe,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): string[] {
  const staticCover = [`scale=${dstW}:${dstH}:force_original_aspect_ratio=increase`, `crop=${dstW}:${dstH}`, 'setsar=1'];
  if (reframe.mode !== 'face' || reframe.track.length === 0) return staticCover;

  const targetAR = dstW / dstH;
  const srcAR = srcW / srcH;

  if (srcAR > targetAR) {
    // Source is wider than target: crop a full-height window, pan horizontally.
    const cw = ensureEven(Math.round(srcH * targetAR));
    const cxExpr = piecewise(reframe.track.map((p) => [p.t, p.cx]));
    const x = `clip((${cxExpr})*in_w-${cw}/2,0,in_w-${cw})`;
    return [`crop=${cw}:${srcH}:x='${x}':y=0`, `scale=${dstW}:${dstH}`, 'setsar=1'];
  }

  // Source is taller than target: crop a full-width window, pan vertically.
  const ch = ensureEven(Math.round(srcW / targetAR));
  const cyExpr = piecewise(reframe.track.map((p) => [p.t, p.cy]));
  const y = `clip((${cyExpr})*in_h-${ch}/2,0,in_h-${ch})`;
  return [`crop=${srcW}:${ch}:x=0:y='${y}'`, `scale=${dstW}:${dstH}`, 'setsar=1'];
}

/**
 * A piecewise-linear ffmpeg expression through (t, value) points. Each `t` belongs
 * to exactly one half-open segment `[ti, ti+1)`, with the ends held constant, so the
 * terms sum without double-counting at the boundaries.
 */
function piecewise(points: Array<[number, number]>): string {
  if (points.length === 0) return '0';
  if (points.length === 1) return fmt(points[0]![1]);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const terms: string[] = [`lt(t,${fmt(first[0])})*${fmt(first[1])}`, `gte(t,${fmt(last[0])})*${fmt(last[1])}`];
  for (let i = 0; i < points.length - 1; i++) {
    const [t0, v0] = points[i]!;
    const [t1, v1] = points[i + 1]!;
    const dt = t1 - t0 || 1e-6;
    const slope = (v1 - v0) / dt;
    terms.push(`(gte(t,${fmt(t0)})*lt(t,${fmt(t1)}))*(${fmt(v0)}+(${fmt(slope)})*(t-${fmt(t0)}))`);
  }
  return terms.join('+');
}

const ensureEven = (n: number): number => (n % 2 === 0 ? n : n + 1);
