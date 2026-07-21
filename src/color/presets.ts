import type { ColorPresetT } from '../schema/editPlan.js';

/**
 * Numeric grade definitions. We express each preset as deltas from neutral so the
 * plan's `intensity` can scale them (delta_effective = 1 + (delta - 1) * intensity).
 * Rendered with ffmpeg's `eq` (+ optional `colorbalance`) — deterministic and cheap.
 */
export interface GradeParams {
  brightness: number; // eq brightness, -1..1 (0 = neutral)
  contrast: number; // eq contrast, multiplier (1 = neutral)
  saturation: number; // eq saturation, multiplier (1 = neutral)
  gamma: number; // eq gamma (1 = neutral)
  /** colorbalance midtone shifts, -1..1 per channel (0 = neutral). */
  rShift: number;
  gShift: number;
  bShift: number;
}

const NEUTRAL: GradeParams = {
  brightness: 0,
  contrast: 1,
  saturation: 1,
  gamma: 1,
  rShift: 0,
  gShift: 0,
  bShift: 0,
};

export const COLOR_PRESETS: Record<Exclude<ColorPresetT, 'none'>, GradeParams> = {
  'warm-cinematic': {
    brightness: 0.02,
    contrast: 1.12,
    saturation: 1.05,
    gamma: 0.95,
    rShift: 0.06,
    gShift: 0.01,
    bShift: -0.06,
  },
  'modern-tech': {
    brightness: 0.0,
    contrast: 1.15,
    saturation: 0.95,
    gamma: 1.0,
    rShift: -0.04,
    gShift: 0.0,
    bShift: 0.07,
  },
  'high-contrast': {
    brightness: 0.0,
    contrast: 1.28,
    saturation: 1.12,
    gamma: 0.92,
    rShift: 0,
    gShift: 0,
    bShift: 0,
  },
  soft: {
    brightness: 0.04,
    contrast: 0.92,
    saturation: 0.95,
    gamma: 1.06,
    rShift: 0.02,
    gShift: 0.01,
    bShift: 0.02,
  },
  natural: {
    brightness: 0.0,
    contrast: 1.04,
    saturation: 1.03,
    gamma: 1.0,
    rShift: 0,
    gShift: 0,
    bShift: 0,
  },
  creator: {
    brightness: 0.02,
    contrast: 1.1,
    saturation: 1.12,
    gamma: 0.98,
    rShift: 0.03,
    gShift: 0.0,
    bShift: 0.01,
  },
};

/** Scale a preset's deltas by intensity (0 = neutral, 1 = full). */
export function scaleGrade(params: GradeParams, intensity: number): GradeParams {
  const k = Math.max(0, Math.min(1, intensity));
  const lerp1 = (v: number) => 1 + (v - 1) * k; // for multipliers around 1
  const lerp0 = (v: number) => v * k; // for shifts/deltas around 0
  return {
    brightness: lerp0(params.brightness),
    contrast: lerp1(params.contrast),
    saturation: lerp1(params.saturation),
    gamma: lerp1(params.gamma),
    rShift: lerp0(params.rShift),
    gShift: lerp0(params.gShift),
    bShift: lerp0(params.bShift),
  };
}

export { NEUTRAL };
