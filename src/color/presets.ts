import type { ColorPresetT } from '../schema/editPlan.js';

/**
 * Premium grade definitions. Each preset is a full creative look — tonal contrast,
 * skin-safe vibrance, three-way split-toning (shadows / midtones / highlights), and
 * a colour-temperature bias — expressed as deltas from neutral so the plan's
 * `intensity` scales the whole look toward or away from the source.
 */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface GradeParams {
  contrast: number; // eq contrast multiplier (1 = neutral)
  saturation: number; // eq saturation multiplier (1 = neutral)
  gamma: number; // eq gamma (1 = neutral)
  brightness: number; // eq brightness, -1..1 (0 = neutral)
  vibrance: number; // vibrance intensity, skin-safe saturation (0 = neutral)
  /** colourbalance three-way toning, each channel -1..1 (0 = neutral). */
  shadows: Rgb;
  mids: Rgb;
  highlights: Rgb;
  /** creative white-balance bias in Kelvin (6500 = neutral). */
  temperatureK: number;
}

const NEUTRAL: GradeParams = {
  contrast: 1,
  saturation: 1,
  gamma: 1,
  brightness: 0,
  vibrance: 0,
  shadows: { r: 0, g: 0, b: 0 },
  mids: { r: 0, g: 0, b: 0 },
  highlights: { r: 0, g: 0, b: 0 },
  temperatureK: 6500,
};

export const COLOR_PRESETS: Record<Exclude<ColorPresetT, 'none'>, GradeParams> = {
  // Teal shadows + warm highlights: the classic "cinematic" split-tone.
  'warm-cinematic': {
    contrast: 1.12,
    saturation: 1.0,
    gamma: 0.96,
    brightness: 0.01,
    vibrance: 0.25,
    shadows: { r: -0.05, g: 0.0, b: 0.05 },
    mids: { r: 0.02, g: 0.0, b: -0.02 },
    highlights: { r: 0.06, g: 0.02, b: -0.05 },
    temperatureK: 5400,
  },
  // Cool, crisp, slightly desaturated tech look.
  'modern-tech': {
    contrast: 1.15,
    saturation: 0.98,
    gamma: 1.0,
    brightness: 0.0,
    vibrance: 0.15,
    shadows: { r: -0.05, g: 0.0, b: 0.08 },
    mids: { r: -0.02, g: 0.0, b: 0.03 },
    highlights: { r: -0.02, g: 0.0, b: 0.05 },
    temperatureK: 6900,
  },
  'high-contrast': {
    // Tuned against bright/backlit footage: heavy vibrance+saturation here pushed
    // saturated regions (golden-hour foliage, skies) into gamut clipping.
    contrast: 1.22,
    saturation: 1.04,
    gamma: 0.94,
    brightness: 0.0,
    vibrance: 0.15,
    shadows: { r: -0.02, g: 0.0, b: 0.02 },
    mids: { r: 0, g: 0, b: 0 },
    highlights: { r: 0.02, g: 0.0, b: -0.02 },
    temperatureK: 6500,
  },
  // Gentle, lifted shadows, soft skin.
  soft: {
    contrast: 0.94,
    saturation: 0.96,
    gamma: 1.06,
    brightness: 0.03,
    vibrance: 0.1,
    shadows: { r: 0.03, g: 0.01, b: 0.03 },
    mids: { r: 0.01, g: 0.0, b: 0.0 },
    highlights: { r: 0.03, g: 0.02, b: 0.02 },
    temperatureK: 6200,
  },
  // Faithful, lightly enhanced.
  natural: {
    contrast: 1.05,
    saturation: 1.03,
    gamma: 1.0,
    brightness: 0.0,
    vibrance: 0.15,
    shadows: { r: 0, g: 0, b: 0 },
    mids: { r: 0, g: 0, b: 0 },
    highlights: { r: 0, g: 0, b: 0 },
    temperatureK: 6500,
  },
  // Punchy, warm, high-vibrance social look.
  creator: {
    contrast: 1.1,
    saturation: 1.05,
    gamma: 0.98,
    brightness: 0.01,
    vibrance: 0.35,
    shadows: { r: -0.03, g: 0.0, b: 0.04 },
    mids: { r: 0.02, g: 0.0, b: -0.01 },
    highlights: { r: 0.05, g: 0.02, b: -0.03 },
    temperatureK: 5800,
  },
};

/** Scale a preset's deltas by intensity (0 = neutral source, 1 = full look). */
export function scaleGrade(params: GradeParams, intensity: number): GradeParams {
  const k = Math.max(0, Math.min(1, intensity));
  const mul = (v: number) => 1 + (v - 1) * k; // multipliers around 1
  const add = (v: number) => v * k; // deltas around 0
  const rgb = (c: Rgb): Rgb => ({ r: add(c.r), g: add(c.g), b: add(c.b) });
  return {
    contrast: mul(params.contrast),
    saturation: mul(params.saturation),
    gamma: mul(params.gamma),
    brightness: add(params.brightness),
    vibrance: add(params.vibrance),
    shadows: rgb(params.shadows),
    mids: rgb(params.mids),
    highlights: rgb(params.highlights),
    temperatureK: 6500 + (params.temperatureK - 6500) * k,
  };
}

export { NEUTRAL };
