import { existsSync } from 'node:fs';
import { stageLogger } from '../utils/logger.js';
import type { ColorGrade } from '../schema/editPlan.js';
import type { OutputColorShot } from '../pipeline/renderGraph.js';
import { COLOR_PRESETS, scaleGrade, type GradeParams } from './presets.js';

const log = stageLogger('color');

/** High-bit working space so the grade math isn't quantised to 8-bit (kills banding). */
const WORKING_SPACE = 'format=yuv444p10le';

/**
 * Build the premium colour stage as a full filtergraph fragment (`[in]…[out]`), or
 * null when it would be a no-op. The pipeline is: high-bit working space ->
 * CORRECTION (exposure / white-balance / tint) -> creative GRADE (temperature bias,
 * three-way split-tone, skin-safe vibrance, tonal eq). A LUT replaces the creative
 * grade and honours `intensity` via a blend. Downstream stays high-bit until the
 * encoder dithers to clean 8-bit.
 */
export function buildColorStage(
  grade: ColorGrade,
  inLabel: string,
  outLabel: string,
  shots: OutputColorShot[] = [],
): string | null {
  const correction = correctionFilters(grade);

  // --- LUT path (overrides the creative preset) ---
  if (grade.lut) {
    if (!existsSync(grade.lut)) {
      log.warn({ lut: grade.lut }, 'LUT file not found; applying correction only');
      return correction.length ? wrap(inLabel, outLabel, [WORKING_SPACE, ...correction]) : null;
    }
    const lut = `lut3d=file='${escapePath(grade.lut)}':interp=tetrahedral`;
    const pre = [WORKING_SPACE, ...correction];
    if (shots.length) {
      log.warn({ shots: shots.length }, 'per-shot grades are ignored while a LUT drives the look');
    }
    if (grade.intensity >= 0.999) {
      return wrap(inLabel, outLabel, [...pre, lut]);
    }
    // Blend the LUT result over the corrected source at `intensity`.
    return (
      `[${inLabel}]${pre.join(',')},split[cbase][clut];` +
      `[clut]${lut}[cl];` +
      `[cbase][cl]blend=all_mode=normal:all_opacity=${fmt(grade.intensity)}[${outLabel}]`
    );
  }

  // --- creative preset path ---
  // Every colour filter we use supports FFmpeg timeline editing, so shot scoping is
  // an `enable=` gate on each filter rather than a split/overlay branch: one pass,
  // no extra decode, and the shots stay independent of each other.
  // FFmpeg's expression evaluator has no `!` operator — negation is the not() function,
  // and `+` acts as the logical OR across the shot windows (each between() is 0 or 1).
  const baseGate = shots.length ? `not(${shots.map(shotBetween).join('+')})` : null;
  const base = gateAll([...correction, ...creativeFor(grade)], baseGate);

  const shotFilters = shots.flatMap((s) =>
    gateAll([...correctionFilters(s.grade), ...creativeFor(s.grade)], shotBetween(s)),
  );

  if (base.length === 0 && shotFilters.length === 0) return null;
  return wrap(inLabel, outLabel, [WORKING_SPACE, ...base, ...shotFilters]);
}

/** The creative half of a grade, or nothing when the preset is 'none'. */
function creativeFor(grade: Pick<ColorGrade, 'preset' | 'intensity'>): string[] {
  if (grade.preset === 'none') return [];
  return creativeFilters(scaleGrade(COLOR_PRESETS[grade.preset], grade.intensity));
}

/** Attach a timeline `enable=` expression to each filter (no-op when ungated). */
function gateAll(filters: string[], gate: string | null): string[] {
  if (!gate) return filters;
  return filters.map((f) => `${f}:enable='${gate}'`);
}

const shotBetween = (s: OutputColorShot): string => `between(t,${fmt(s.start)},${fmt(s.end)})`;

/** Technical correction (neutralise): exposure, white balance, tint. */
function correctionFilters(grade: Pick<ColorGrade, 'correction'>): string[] {
  const c = grade.correction;
  const out: string[] = [];
  if (!c) return out;
  if (c.exposure !== 0) out.push(`exposure=exposure=${fmt(c.exposure)}`);
  if (Math.round(c.temperatureK) !== 6500) out.push(`colortemperature=temperature=${Math.round(c.temperatureK)}:pl=1`);
  if (c.tint !== 0) out.push(`colorbalance=gm=${fmt(c.tint)}:pl=1`);
  return out;
}

/** Creative grade: temperature bias, three-way split-tone, vibrance, tonal eq. */
function creativeFilters(p: GradeParams): string[] {
  const out: string[] = [];
  if (Math.round(p.temperatureK) !== 6500) out.push(`colortemperature=temperature=${Math.round(p.temperatureK)}:pl=1`);
  const cb = colorbalanceArgs(p);
  if (cb) out.push(`${cb}:pl=1`);
  if (p.vibrance !== 0) out.push(`vibrance=intensity=${fmt(p.vibrance)}`);
  out.push(
    `eq=contrast=${fmt(p.contrast)}:brightness=${fmt(p.brightness)}:gamma=${fmt(p.gamma)}:saturation=${fmt(p.saturation)}`,
  );
  return out;
}

/** Assemble the colorbalance three-way toning args, or '' if the toning is neutral. */
function colorbalanceArgs(p: GradeParams): string {
  const parts = [
    ['rs', p.shadows.r], ['gs', p.shadows.g], ['bs', p.shadows.b],
    ['rm', p.mids.r], ['gm', p.mids.g], ['bm', p.mids.b],
    ['rh', p.highlights.r], ['gh', p.highlights.g], ['bh', p.highlights.b],
  ] as const;
  if (parts.every(([, v]) => Math.abs(v) < 1e-4)) return '';
  return `colorbalance=${parts.map(([k, v]) => `${k}=${fmt(v)}`).join(':')}`;
}

const wrap = (inL: string, outL: string, filters: string[]): string => `[${inL}]${filters.join(',')}[${outL}]`;
const fmt = (n: number): string => Number(n.toFixed(4)).toString();

function escapePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}
