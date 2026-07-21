import { existsSync } from 'node:fs';
import { stageLogger } from '../utils/logger.js';
import type { ColorGrade } from '../schema/editPlan.js';
import { COLOR_PRESETS, scaleGrade } from './presets.js';

const log = stageLogger('color');

/**
 * Build the ffmpeg video filter fragment(s) for a color grade. Returns an array of
 * filter strings to splice into the chain (empty if no grade). LUT overrides preset.
 */
export function buildColorFilters(grade: ColorGrade): string[] {
  if (grade.lut) {
    if (!existsSync(grade.lut)) {
      log.warn({ lut: grade.lut }, 'LUT file not found; skipping color grade');
      return [];
    }
    // Apply the .cube LUT; intensity is approximated by chaining nothing else.
    return [`lut3d=file='${escapePath(grade.lut)}'`];
  }

  if (grade.preset === 'none') return [];
  const base = COLOR_PRESETS[grade.preset];
  const p = scaleGrade(base, grade.intensity);

  const filters: string[] = [];
  filters.push(
    `eq=brightness=${fmt(p.brightness)}:contrast=${fmt(p.contrast)}:saturation=${fmt(p.saturation)}:gamma=${fmt(p.gamma)}`,
  );
  if (p.rShift !== 0 || p.gShift !== 0 || p.bShift !== 0) {
    filters.push(
      `colorbalance=rm=${fmt(p.rShift)}:gm=${fmt(p.gShift)}:bm=${fmt(p.bShift)}`,
    );
  }
  return filters;
}

const fmt = (n: number): string => Number(n.toFixed(4)).toString();

function escapePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}
