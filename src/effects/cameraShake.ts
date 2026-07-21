import type { OutputShake } from '../pipeline/renderGraph.js';
import { fmt } from './layout.js';

/** Headroom (fractional zoom) added so the frame has room to jitter within. */
const HEADROOM = 1.03;
/** Peak displacement in px at intensity=1. */
const MAX_AMP_PX = 12;

/**
 * Camera shake as a scale-up + animated centre crop. We zoom the frame ~3% to
 * create headroom, then offset the crop with seeded-frequency sine/cosine gated
 * to each shake interval. Deterministic (no RNG) so renders are reproducible.
 * Returns in-place video filters, or [] when there are no shakes.
 */
export function buildShakeFilters(shakes: OutputShake[], width: number, height: number): string[] {
  if (shakes.length === 0) return [];

  const offX = shakes
    .map((s) => `between(t,${fmt(s.start)},${fmt(s.end)})*${fmt(s.intensity * MAX_AMP_PX)}*sin(6.2832*8*(t-${fmt(s.start)}))`)
    .join('+');
  const offY = shakes
    .map((s) => `between(t,${fmt(s.start)},${fmt(s.end)})*${fmt(s.intensity * MAX_AMP_PX)}*cos(6.2832*7*(t-${fmt(s.start)}))`)
    .join('+');

  const sw = ensureEven(Math.round(width * HEADROOM));
  const sh = ensureEven(Math.round(height * HEADROOM));

  return [
    `scale=${sw}:${sh}`,
    `crop=${width}:${height}:x='(in_w-out_w)/2+(${offX})':y='(in_h-out_h)/2+(${offY})'`,
  ];
}

const ensureEven = (n: number): number => (n % 2 === 0 ? n : n + 1);
