import { stageLogger } from '../utils/logger.js';
import { writeCaptionFile } from '../captions/index.js';
import type { RenderGraph } from '../pipeline/renderGraph.js';
import type { FfmpegProgress } from '../utils/ffmpeg.js';
import { renderBase } from './ffmpeg/render.js';
import type { RenderResult, RenderStrategy } from './types.js';

const log = stageLogger('compositor');

export interface CompositeOptions {
  outputPath: string;
  /** Directory for intermediate artifacts (ASS file, overlay layer). */
  workDir: (name: string) => string;
  onProgress?: (p: FfmpegProgress) => void;
  signal?: AbortSignal;
}

/**
 * Orchestrate the render backends. Today: the `base-only` strategy renders
 * everything (cuts, reframe, color, punch-ins, burned-in captions, audio) in one
 * FFmpeg pass. When the Remotion backend is wired, caption-heavy plans upgrade to
 * `base+overlay` here without touching callers (ARCHITECTURE.md §8).
 */
export async function composite(graph: RenderGraph, options: CompositeOptions): Promise<RenderResult> {
  const started = Date.now();
  const strategy: RenderStrategy = 'base-only';

  // Planner side of captions: emit the burned-in ASS file (base render reads it).
  const assPath = await writeCaptionFile(
    graph.captions,
    graph.export,
    options.workDir('captions.ass'),
  );

  await renderBase(graph, {
    outputPath: options.outputPath,
    assPath,
    onProgress: options.onProgress,
    signal: options.signal,
  });

  const renderMs = Date.now() - started;
  log.info({ strategy, renderMs }, 'render complete');
  return {
    outputPath: options.outputPath,
    strategy,
    durationSec: graph.outputDurationSec,
    renderMs,
    warnings: graph.warnings,
  };
}
