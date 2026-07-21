import { stageLogger } from '../utils/logger.js';
import { writeCaptionFile } from '../captions/index.js';
import { resolveEmojiAsset, resolveMusicAsset, resolveSfxAsset } from '../effects/assets.js';
import type { RenderGraph } from '../pipeline/renderGraph.js';
import type { FfmpegProgress } from '../utils/ffmpeg.js';
import { renderBase } from './ffmpeg/render.js';
import type { RenderAssets } from './ffmpeg/filtergraph.js';
import type { RenderResult, RenderStrategy } from './types.js';

const log = stageLogger('compositor');

export interface CompositeOptions {
  outputPath: string;
  workDir: (name: string) => string;
  onProgress?: (p: FfmpegProgress) => void;
  signal?: AbortSignal;
}

/**
 * Orchestrate the render backends. Today the `base-only` strategy renders
 * everything (cuts, reframe, color, punch-ins, shake, burned-in captions, music
 * ducking, SFX, emoji, callouts, lower-thirds, progress bar, outro) in one FFmpeg
 * pass. Missing optional assets (music/SFX/emoji) are skipped with a warning, so a
 * plan always renders. The Remotion overlay backend upgrades caption-heavy plans
 * to `base+overlay` here (M6) without touching callers.
 */
export async function composite(graph: RenderGraph, options: CompositeOptions): Promise<RenderResult> {
  const started = Date.now();
  const strategy: RenderStrategy = 'base-only';
  const warnings = [...graph.warnings];

  const assets = await resolveAssets(graph, options, warnings);

  await renderBase(graph, {
    outputPath: options.outputPath,
    assets,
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
    warnings,
  };
}

async function resolveAssets(
  graph: RenderGraph,
  options: CompositeOptions,
  warnings: string[],
): Promise<RenderAssets> {
  const assPath = await writeCaptionFile(graph.captions, graph.export, options.workDir('captions.ass'));

  let musicPath: string | null = null;
  if (graph.music.track) {
    musicPath = resolveMusicAsset(graph.music.track);
    if (!musicPath) warnings.push(`music track "${graph.music.track}" not found; skipping`);
  }

  const sfx: RenderAssets['sfx'] = [];
  for (const s of graph.sfx) {
    const path = resolveSfxAsset(s.sfx);
    if (path) sfx.push({ path, at: s.at, gainDb: s.gainDb });
    else warnings.push(`sfx "${s.sfx}" asset not found; skipping`);
  }

  const emojis: RenderAssets['emojis'] = [];
  for (const e of graph.emojis) {
    const path = resolveEmojiAsset(e.emoji);
    if (path) emojis.push({ path, start: e.start, end: e.end, position: e.position });
    else warnings.push(`emoji "${e.emoji}" asset not found; skipping`);
  }

  return { assPath, musicPath, sfx, emojis };
}
