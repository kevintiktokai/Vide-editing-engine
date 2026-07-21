import type { ProgressBar } from '../schema/editPlan.js';
import { hexToFfColor } from './color.js';
import { fmt } from './layout.js';

/**
 * A progress bar whose width grows linearly across the video via a `drawbox`
 * whose width is an expression of `t`. Returns in-place video filters.
 */
export function buildProgressBarFilters(
  bar: ProgressBar,
  outputDurationSec: number,
  height: number,
): string[] {
  if (!bar.enabled || outputDurationSec <= 0) return [];
  const y = bar.position === 'bottom' ? height - bar.heightPx : 0;
  const color = hexToFfColor(bar.color);
  return [
    `drawbox=x=0:y=${y}:w='iw*t/${fmt(outputDurationSec)}':h=${bar.heightPx}:color=${color}@1.0:t=fill`,
  ];
}
