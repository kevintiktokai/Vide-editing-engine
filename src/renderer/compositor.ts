import { stageLogger } from '../utils/logger.js';
import { writeCaptionFile } from '../captions/index.js';
import { resolveBRollAsset, resolveEmojiAsset, resolveMusicAsset, resolveSfxAsset } from '../effects/assets.js';
import type { RenderGraph } from '../pipeline/renderGraph.js';
import type { FfmpegProgress } from '../utils/ffmpeg.js';
import { overlayComposite, renderBase } from './ffmpeg/render.js';
import type { RenderAssets } from './ffmpeg/filtergraph.js';
import { RemotionRenderer } from './remotion/render.js';
import type { RenderResult, RenderStrategy } from './types.js';

const log = stageLogger('compositor');

export type OverlayEngine = 'ffmpeg' | 'remotion';

export interface CompositeOptions {
  outputPath: string;
  workDir: (name: string) => string;
  /** 'ffmpeg' burns captions/graphics via ASS+filters; 'remotion' renders an animated overlay. */
  overlayEngine?: OverlayEngine;
  onProgress?: (p: FfmpegProgress) => void;
  signal?: AbortSignal;
}

/**
 * Orchestrate the render backends and pick a strategy (ARCHITECTURE.md §8):
 *  - `base-only`   — one FFmpeg pass renders everything (default). Captions burned
 *                    via ASS; music ducking, SFX, emoji, callouts, lower-thirds,
 *                    progress bar, shake, outro all in-graph.
 *  - `base+overlay`— when the Remotion engine is requested + available and the plan
 *                    has overlay graphics: FFmpeg renders the base (cuts, color,
 *                    zoom, shake, emoji, audio); Remotion renders an animated
 *                    transparent overlay; FFmpeg composites them.
 */
export async function composite(graph: RenderGraph, options: CompositeOptions): Promise<RenderResult> {
  const started = Date.now();
  const warnings = [...graph.warnings];
  const engine = options.overlayEngine ?? 'ffmpeg';

  const useRemotion = engine === 'remotion' && hasOverlayGraphics(graph);
  let strategy: RenderStrategy = 'base-only';
  if (useRemotion) {
    strategy = await tryRemotion(graph, options, warnings);
  } else {
    await renderBaseOnly(graph, options, warnings);
  }

  for (const w of warnings.slice(graph.warnings.length)) log.warn(w);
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

/** base+overlay if Remotion is available; otherwise fall back to base-only. */
async function tryRemotion(
  graph: RenderGraph,
  options: CompositeOptions,
  warnings: string[],
): Promise<RenderStrategy> {
  const renderer = new RemotionRenderer();
  if (!(await renderer.isAvailable())) {
    warnings.push('Remotion overlay requested but unavailable; falling back to base-only (ASS captions)');
    await renderBaseOnly(graph, options, warnings);
    return 'base-only';
  }

  const assets = await resolveAssets(graph, options, warnings, /* forRemotion */ true);
  const basePath = options.workDir('base.mp4');
  const overlayPath = options.workDir('overlay.mov');

  await renderBase(graph, { outputPath: basePath, assets, overlayHandledByRemotion: true, signal: options.signal });
  await renderer.renderOverlay(graph, overlayPath);
  await overlayComposite(graph, {
    basePath,
    overlayPath,
    outputPath: options.outputPath,
    onProgress: options.onProgress,
    signal: options.signal,
  });
  return 'base+overlay';
}

async function renderBaseOnly(graph: RenderGraph, options: CompositeOptions, warnings: string[]): Promise<void> {
  const assets = await resolveAssets(graph, options, warnings, /* forRemotion */ false);
  await renderBase(graph, {
    outputPath: options.outputPath,
    assets,
    onProgress: options.onProgress,
    signal: options.signal,
  });
}

/** Does the plan have anything the Remotion overlay would draw? */
function hasOverlayGraphics(graph: RenderGraph): boolean {
  return Boolean(
    (graph.captions && graph.captions.cards.length > 0) ||
      graph.callouts.length > 0 ||
      graph.lowerThirds.length > 0 ||
      graph.progressBar.enabled ||
      graph.outro.enabled,
  );
}

async function resolveAssets(
  graph: RenderGraph,
  options: CompositeOptions,
  warnings: string[],
  forRemotion: boolean,
): Promise<RenderAssets> {
  // In the Remotion path the overlay draws captions, so no ASS burn-in is needed.
  const assPath = forRemotion
    ? null
    : await writeCaptionFile(graph.captions, graph.export, options.workDir('captions.ass'));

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

  const broll: RenderAssets['broll'] = [];
  for (const b of graph.bRoll) {
    const path = resolveBRollAsset(b.query, b.asset);
    if (path) broll.push({ path, start: b.start, end: b.end });
    else warnings.push(`b-roll "${b.query}" not found in library; skipping`);
  }

  return { assPath, musicPath, sfx, emojis, broll };
}
