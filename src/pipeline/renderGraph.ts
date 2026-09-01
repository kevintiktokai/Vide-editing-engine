import type { MediaProbe } from '../schema/media.js';
import type {
  AudioTreatment,
  Captions,
  ColorGrade,
  ExportSettings,
  Music,
  Outro,
  ProgressBar,
} from '../schema/editPlan.js';

/**
 * The compiled Intermediate Representation the renderer consumes. Everything here
 * is CONCRETE: times are in the OUTPUT timeline (post-cut), anchors are resolved,
 * frame math is done. The renderer never sees an EditPlan — only this.
 */

/** A slice of the source to keep, in SOURCE-timeline seconds. */
export interface KeptSegment {
  sourceStart: number;
  sourceEnd: number;
  /** Where this segment begins on the OUTPUT timeline. */
  outputStart: number;
}

/** A smoothed face-centre sample on the OUTPUT timeline (normalised 0..1 of the source). */
export interface ReframeTrackPoint {
  t: number;
  cx: number;
  cy: number;
}

export interface ResolvedReframe {
  mode: 'static' | 'face';
  /** Empty for static; otherwise a smoothed face-centre track driving the crop. */
  track: ReframeTrackPoint[];
}

export interface OutputZoom {
  start: number; // output seconds
  end: number;
  scale: number;
  kind: 'punch-in' | 'slow-zoom';
  ease: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';
}

export interface OutputShake {
  start: number;
  end: number;
  intensity: number;
}

export interface OutputCaptionWord {
  text: string;
  start: number; // output seconds
  end: number;
}

export interface OutputCaptionCard {
  start: number;
  end: number;
  words: OutputCaptionWord[];
}

export interface ResolvedCaptions {
  style: Captions['style'];
  font: string;
  position: Captions['position'];
  fontSizePx: number;
  color: string;
  activeWordHighlight: Captions['activeWordHighlight'];
  stroke: Captions['stroke'];
  shadow: Captions['shadow'];
  uppercase: boolean;
  cards: OutputCaptionCard[];
}

export interface OutputCallout {
  start: number;
  end: number;
  text: string;
  style: 'badge' | 'banner' | 'arrow';
  position: 'upper' | 'center' | 'lower-third' | 'auto';
}

export interface OutputSfx {
  at: number; // output seconds
  sfx: string;
  gainDb: number;
}

export interface OutputEmoji {
  start: number;
  end: number;
  emoji: string;
  position: 'upper' | 'center' | 'lower-third' | 'auto';
}

export interface OutputLowerThird {
  start: number;
  end: number;
  title: string;
  subtitle?: string;
}

export interface OutputBRoll {
  start: number;
  end: number;
  /** Keyword(s) used to resolve a clip from the local b-roll library. */
  query: string;
  /** Explicit asset path if the plan supplied one. */
  asset: string | null;
}

/** A grade scoped to a window on the OUTPUT timeline. */
export interface OutputColorShot {
  start: number;
  end: number;
  /** The full look for this window; it replaces the base grade, it does not stack. */
  grade: ColorGrade;
}

export interface RenderGraph {
  source: string;
  probe: MediaProbe;
  export: ExportSettings;
  seed: number;
  /** Kept source slices, in order, with their output offsets. */
  segments: KeptSegment[];
  outputDurationSec: number;
  reframe: ResolvedReframe;
  color: ColorGrade;
  /** Per-shot grade overrides, resolved onto the output timeline. */
  colorShots: OutputColorShot[];
  audio: AudioTreatment;
  music: Music;
  zooms: OutputZoom[];
  shakes: OutputShake[];
  sfx: OutputSfx[];
  captions: ResolvedCaptions | null;
  callouts: OutputCallout[];
  emojis: OutputEmoji[];
  lowerThirds: OutputLowerThird[];
  bRoll: OutputBRoll[];
  progressBar: ProgressBar;
  outro: Outro;
  /** Non-fatal notes surfaced by the compiler (dropped anchors, snaps, ...). */
  warnings: string[];
}
