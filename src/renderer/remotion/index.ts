import type { RenderGraph } from '../../pipeline/renderGraph.js';

/**
 * Scaffold for the Remotion overlay backend (ARCHITECTURE.md §8, milestone M6).
 *
 * The base render (FFmpeg) already burns synced ASS captions, so the pipeline is
 * fully functional today. This backend is the RICHER path: it renders a transparent
 * motion-graphics layer (word-pop captions, callouts, progress bar, lower thirds,
 * outro) that the compositor overlays on the FFmpeg base. It is intentionally not
 * wired to a dependency yet — implementing `renderOverlay` (bundling a Remotion
 * project + @remotion/renderer) is the only work required to enable strategy
 * `base+overlay`, with no changes to contracts or the rest of the pipeline.
 */
export interface RemotionOverlayRenderer {
  isAvailable(): Promise<boolean>;
  /** Render a transparent overlay (.mov, yuva420p) frame-locked to the base. */
  renderOverlay(graph: RenderGraph, outPath: string): Promise<string>;
}

/** Serialise the overlay-relevant slice of the graph into Remotion input props. */
export function toRemotionProps(graph: RenderGraph): Record<string, unknown> {
  return {
    fps: graph.export.fps,
    width: graph.export.width,
    height: graph.export.height,
    durationInFrames: Math.round(graph.outputDurationSec * graph.export.fps),
    captions: graph.captions,
    callouts: graph.callouts,
    progressBar: graph.progressBar,
    outro: graph.outro,
  };
}
