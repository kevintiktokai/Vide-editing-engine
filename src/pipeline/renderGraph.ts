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

export interface RenderGraph {
  source: string;
  probe: MediaProbe;
  export: ExportSettings;
  seed: number;
  /** Kept source slices, in order, with their output offsets. */
  segments: KeptSegment[];
  outputDurationSec: number;
  color: ColorGrade;
  audio: AudioTreatment;
  music: Music;
  zooms: OutputZoom[];
  shakes: OutputShake[];
  sfx: OutputSfx[];
  captions: ResolvedCaptions | null;
  callouts: OutputCallout[];
  emojis: OutputEmoji[];
  lowerThirds: OutputLowerThird[];
  progressBar: ProgressBar;
  outro: Outro;
  /** Non-fatal notes surfaced by the compiler (dropped anchors, snaps, ...). */
  warnings: string[];
}
