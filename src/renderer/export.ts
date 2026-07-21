import type { ExportSettings, ExportTargetT } from '../schema/editPlan.js';

/** Per-platform export defaults. All vertical 1080x1920 (ARCHITECTURE brief). */
export interface ExportPreset {
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  /** Integrated loudness target (LUFS) recommended for the platform. */
  loudnessLUFS: number;
}

export const EXPORT_PRESETS: Record<Exclude<ExportTargetT, 'custom'>, ExportPreset> = {
  tiktok: { width: 1080, height: 1920, fps: 30, bitrateKbps: 8000, loudnessLUFS: -14 },
  reels: { width: 1080, height: 1920, fps: 30, bitrateKbps: 9000, loudnessLUFS: -14 },
  shorts: { width: 1080, height: 1920, fps: 30, bitrateKbps: 10000, loudnessLUFS: -14 },
};

/**
 * Fill geometry/bitrate from the chosen target unless the plan set `custom`.
 * Called before compilation so the RenderGraph carries concrete numbers.
 */
export function normalizeExport(settings: ExportSettings): ExportSettings {
  if (settings.target === 'custom') return settings;
  const preset = EXPORT_PRESETS[settings.target];
  return {
    ...settings,
    width: preset.width,
    height: preset.height,
    fps: preset.fps,
    bitrateKbps: settings.bitrateKbps || preset.bitrateKbps,
  };
}

export function loudnessTargetFor(target: ExportTargetT): number {
  if (target === 'custom') return -14;
  return EXPORT_PRESETS[target].loudnessLUFS;
}
