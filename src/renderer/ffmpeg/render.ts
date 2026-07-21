import { runFfmpeg, type FfmpegProgress } from '../../utils/ffmpeg.js';
import { stageLogger } from '../../utils/logger.js';
import type { RenderGraph } from '../../pipeline/renderGraph.js';
import { buildFilterGraph, type RenderAssets } from './filtergraph.js';

const log = stageLogger('render');

/**
 * Shared video-encode args: quality-driven rate control and Rec.709 colour tagging
 * so players interpret the graded colour correctly. `high` uses a slow preset and a
 * visually-lossless capped CRF; the final yuv420p conversion dithers the high-bit
 * grade down to clean 8-bit.
 */
function videoEncodeArgs(graph: RenderGraph): string[] {
  const { vcodec, bitrateKbps, quality } = graph.export;
  const codec = vcodec === 'hevc' ? 'libx265' : 'libx264';
  const args = ['-c:v', codec];

  if (quality === 'high') {
    args.push(
      '-preset', 'slow',
      '-crf', codec === 'libx265' ? '22' : '19',
      '-maxrate', `${bitrateKbps * 2}k`,
      '-bufsize', `${bitrateKbps * 3}k`,
    );
  } else if (quality === 'balanced') {
    args.push(
      '-preset', 'medium',
      '-b:v', `${bitrateKbps}k`,
      '-maxrate', `${Math.round(bitrateKbps * 1.5)}k`,
      '-bufsize', `${bitrateKbps * 2}k`,
    );
  } else {
    args.push('-preset', 'veryfast', '-b:v', `${bitrateKbps}k`);
  }

  args.push(
    '-pix_fmt', 'yuv420p',
    // Tag Rec.709 so the graded colour is played back correctly.
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-colorspace', 'bt709',
    '-color_range', 'tv',
  );
  return args;
}

export interface FfmpegRenderOptions {
  outputPath: string;
  assets: RenderAssets;
  /** When true, the FFmpeg base skips graphics the Remotion overlay will draw. */
  overlayHandledByRemotion?: boolean;
  onProgress?: (p: FfmpegProgress) => void;
  signal?: AbortSignal;
}

/**
 * Execute the render for a RenderGraph in a single ffmpeg pass and write the output.
 * Video: libx264 yuv420p at the target bitrate; audio: AAC 192k.
 */
export async function renderBase(graph: RenderGraph, options: FfmpegRenderOptions): Promise<void> {
  const fg = buildFilterGraph(graph, options.assets, {
    overlayHandledByRemotion: options.overlayHandledByRemotion,
  });
  const { width, height, fps, faststart } = graph.export;

  const args: string[] = ['-i', graph.source];
  for (const group of fg.extraInputs) args.push(...group);

  args.push(
    '-filter_complex',
    fg.filterComplex,
    '-map',
    fg.videoOut,
    '-map',
    fg.audioOut,
    ...videoEncodeArgs(graph),
    '-r',
    String(fps),
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    // The infinite music/emoji loop inputs must be bounded by the main timeline.
    '-t',
    graph.outputDurationSec.toFixed(3),
  );
  if (faststart) args.push('-movflags', '+faststart');
  args.push('-s', `${width}x${height}`, options.outputPath);

  log.info(
    { out: options.outputPath, segs: graph.segments.length, dur: graph.outputDurationSec.toFixed(1) },
    'starting base render',
  );

  await runFfmpeg(args, {
    totalDurationSec: graph.outputDurationSec,
    onProgress: options.onProgress,
    signal: options.signal,
    label: 'base-render',
  });
}

export interface OverlayCompositeOptions {
  basePath: string;
  overlayPath: string;
  outputPath: string;
  onProgress?: (p: FfmpegProgress) => void;
  signal?: AbortSignal;
}

/**
 * Composite a transparent Remotion overlay (.mov, alpha) over the encoded base and
 * mux the base's audio through unchanged (`base+overlay` strategy). One re-encode
 * of the video; audio is copied.
 */
export async function overlayComposite(graph: RenderGraph, options: OverlayCompositeOptions): Promise<void> {
  const { width, height, fps, faststart } = graph.export;

  const args = [
    '-i',
    options.basePath,
    '-i',
    options.overlayPath,
    '-filter_complex',
    `[0:v][1:v]overlay=format=auto,scale=${width}:${height},fps=${fps}[v]`,
    '-map',
    '[v]',
    '-map',
    '0:a?',
    ...videoEncodeArgs(graph),
    '-c:a',
    'copy',
    '-t',
    graph.outputDurationSec.toFixed(3),
  ];
  if (faststart) args.push('-movflags', '+faststart');
  args.push(options.outputPath);

  log.info({ out: options.outputPath }, 'compositing overlay over base');
  await runFfmpeg(args, {
    totalDurationSec: graph.outputDurationSec,
    onProgress: options.onProgress,
    signal: options.signal,
    label: 'overlay-composite',
  });
}
