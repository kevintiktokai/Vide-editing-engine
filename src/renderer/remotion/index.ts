import type { RenderGraph } from '../../pipeline/renderGraph.js';

export { RemotionRenderer } from './render.js';

/**
 * The Remotion overlay backend (ARCHITECTURE.md §8). Renders a transparent
 * motion-graphics layer (animated word-pop captions, callouts, progress bar,
 * lower-thirds, outro) that the compositor overlays on the FFmpeg base. Enables the
 * `base+overlay` strategy with no changes to the plan/renderer contracts.
 */
export interface RemotionOverlayRenderer {
  isAvailable(): Promise<boolean>;
  /** Render a transparent overlay (ProRes 4444 .mov with alpha) frame-locked to the base. */
  renderOverlay(graph: RenderGraph, outPath: string): Promise<string>;
}

/** Serialise the overlay-relevant slice of the graph into Remotion input props. */
export function toRemotionProps(graph: RenderGraph): Record<string, unknown> {
  return {
    fps: graph.export.fps,
    width: graph.export.width,
    height: graph.export.height,
    durationInFrames: Math.max(1, Math.round(graph.outputDurationSec * graph.export.fps)),
    captions: graph.captions,
    callouts: graph.callouts,
    lowerThirds: graph.lowerThirds,
    progressBar: graph.progressBar,
    outro: graph.outro,
  };
}
