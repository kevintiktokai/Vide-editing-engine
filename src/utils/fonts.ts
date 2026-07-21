import { existsSync } from 'node:fs';
import { packageFile } from './paths.js';

/** Common system locations for a default sans font (drawtext needs a real file). */
const CANDIDATES = [
  packageFile('assets', 'fonts', 'Inter-Bold.ttf'),
  packageFile('assets', 'fonts', 'default.ttf'),
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
  '/System/Library/Fonts/Helvetica.ttc',
  'C:\\Windows\\Fonts\\arialbd.ttf',
];

let cached: string | null | undefined;

/** Resolve a usable default font file for ffmpeg `drawtext`, or null (falls back to fontconfig). */
export function resolveDefaultFontFile(): string | null {
  if (cached !== undefined) return cached;
  cached = CANDIDATES.find((p) => existsSync(p)) ?? null;
  return cached;
}
