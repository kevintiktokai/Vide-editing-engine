import type { CaptionStyleT } from '../schema/editPlan.js';

/** Style-specific overrides layered on top of the plan's caption settings. */
export interface CaptionStyleTuning {
  bold: boolean;
  /** Multiplier applied to the base font size. */
  sizeScale: number;
  outlineScale: number;
  uppercase: boolean;
}

export const CAPTION_STYLE_TUNING: Record<CaptionStyleT, CaptionStyleTuning> = {
  clean: { bold: true, sizeScale: 1.0, outlineScale: 1.0, uppercase: false },
  minimal: { bold: false, sizeScale: 0.82, outlineScale: 0.5, uppercase: false },
  karaoke: { bold: true, sizeScale: 1.0, outlineScale: 1.0, uppercase: false },
  hormozi: { bold: true, sizeScale: 1.25, outlineScale: 1.3, uppercase: true },
};
