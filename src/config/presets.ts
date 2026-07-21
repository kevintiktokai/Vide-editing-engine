import { existsSync, readFileSync } from 'node:fs';
import { packageFile } from '../utils/paths.js';
import type { CaptionStyleT, ColorPresetT, ExportTargetT } from '../schema/editPlan.js';

/**
 * A preset bundle sets the three independent dimensions at once
 * (ARCHITECTURE.md §10): caption style + color grade + export target.
 * Built-ins live here; users drop a `presets/<name>.json` to add their own.
 */
export interface PresetBundle {
  captionStyle: CaptionStyleT;
  colorPreset: ColorPresetT;
  exportTarget: ExportTargetT;
}

export const BUILTIN_PRESETS: Record<string, PresetBundle> = {
  creator: { captionStyle: 'clean', colorPreset: 'creator', exportTarget: 'tiktok' },
  cinematic: { captionStyle: 'minimal', colorPreset: 'warm-cinematic', exportTarget: 'reels' },
  hormozi: { captionStyle: 'hormozi', colorPreset: 'high-contrast', exportTarget: 'tiktok' },
  tech: { captionStyle: 'clean', colorPreset: 'modern-tech', exportTarget: 'shorts' },
  natural: { captionStyle: 'clean', colorPreset: 'natural', exportTarget: 'tiktok' },
  soft: { captionStyle: 'minimal', colorPreset: 'soft', exportTarget: 'reels' },
};

/** Resolve a preset by name: built-in first, then a presets/<name>.json override. */
export function resolvePreset(name: string): PresetBundle | null {
  const builtin = BUILTIN_PRESETS[name];
  if (builtin) return builtin;

  const jsonPath = packageFile('presets', `${name}.json`);
  if (existsSync(jsonPath)) {
    try {
      return JSON.parse(readFileSync(jsonPath, 'utf8')) as PresetBundle;
    } catch {
      return null;
    }
  }
  return null;
}

export function listPresets(): string[] {
  return Object.keys(BUILTIN_PRESETS);
}
