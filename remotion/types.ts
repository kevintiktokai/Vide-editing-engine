/** Props passed from the compiler's RenderGraph into the Remotion overlay. Mirrors
 *  renderer/remotion `toRemotionProps`. Kept dependency-free so both sides can import. */

export interface OverlayCaptionWord {
  text: string;
  start: number; // output seconds
  end: number;
}
export interface OverlayCaptionCard {
  start: number;
  end: number;
  words: OverlayCaptionWord[];
}
export interface OverlayCaptions {
  style: 'hormozi' | 'clean' | 'minimal' | 'karaoke';
  font: string;
  position: 'upper' | 'center' | 'lower-third' | 'auto';
  fontSizePx: number;
  color: string;
  activeWordHighlight: { color: string; scale: number };
  stroke: { color: string; widthPx: number };
  shadow: { color: string; blur: number; opacity: number };
  uppercase: boolean;
  cards: OverlayCaptionCard[];
}
export interface OverlayCallout {
  start: number;
  end: number;
  text: string;
  style: 'badge' | 'banner' | 'arrow';
  position: 'upper' | 'center' | 'lower-third' | 'auto';
}
export interface OverlayLowerThird {
  start: number;
  end: number;
  title: string;
  subtitle?: string;
}
export interface OverlayProgressBar {
  enabled: boolean;
  position: 'top' | 'bottom';
  color: string;
  heightPx: number;
}
export interface OverlayOutro {
  enabled: boolean;
  durationSec: number;
  cta: string;
}

export interface OverlayProps {
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  captions: OverlayCaptions | null;
  callouts: OverlayCallout[];
  lowerThirds: OverlayLowerThird[];
  progressBar: OverlayProgressBar;
  outro: OverlayOutro;
}

export const DEFAULT_OVERLAY_PROPS: OverlayProps = {
  fps: 30,
  width: 1080,
  height: 1920,
  durationInFrames: 300,
  captions: null,
  callouts: [],
  lowerThirds: [],
  progressBar: { enabled: false, position: 'top', color: '#FFE600', heightPx: 8 },
  outro: { enabled: false, durationSec: 3, cta: 'Follow for more' },
};
