import { buildColorFilters } from '../../color/index.js';
import { buildAudioMix, type MixSources } from '../../audio/mix.js';
import {
  buildCalloutFilters,
  buildLowerThirdFilters,
  buildOutroFilters,
} from '../../effects/textOverlays.js';
import { buildShakeFilters } from '../../effects/cameraShake.js';
import { buildReframeFilters } from '../../effects/reframe.js';
import { buildProgressBarFilters } from '../../effects/progressBar.js';
import { overlayXY, enableBetween } from '../../effects/layout.js';
import type { RenderGraph } from '../../pipeline/renderGraph.js';

/** Assets resolved by the compositor (missing ones already filtered out + warned). */
export interface RenderAssets {
  assPath: string | null;
  musicPath: string | null;
  sfx: Array<{ path: string; at: number; gainDb: number }>;
  emojis: Array<{ path: string; start: number; end: number; position: 'upper' | 'center' | 'lower-third' | 'auto' }>;
  broll: Array<{ path: string; start: number; end: number }>;
}

export interface FilterGraphResult {
  filterComplex: string;
  videoOut: string; // "[label]"
  audioOut: string; // "[label]"
  /** ffmpeg input arg groups to append AFTER `-i <source>` (order defines indices). */
  extraInputs: string[][];
}

export interface FilterGraphOptions {
  /**
   * When true, the Remotion overlay draws captions/callouts/progress/lower-thirds/
   * outro, so the FFmpeg base skips burning them in (it still does cuts, reframe,
   * color, punch-ins, shake, emoji, and audio). Used by the `base+overlay` strategy.
   */
  overlayHandledByRemotion?: boolean;
}

/**
 * Assemble the full single-pass filter_complex:
 *   video: trim/concat -> reframe -> color -> punch-ins -> shake -> captions
 *          -> progress bar / callouts / lower-thirds / outro -> emoji overlays
 *   audio: voice (denoise/loudnorm) (+) ducked music (+) SFX -> limiter
 * The builder owns input allocation so filter indices always match the -i order.
 */
export function buildFilterGraph(
  graph: RenderGraph,
  assets: RenderAssets,
  options: FilterGraphOptions = {},
): FilterGraphResult {
  const { width, height, fps } = graph.export;
  const remotionGraphics = options.overlayHandledByRemotion ?? false;
  const dur = graph.outputDurationSec;
  const hasAudio = graph.probe.hasAudio;
  const stmts: string[] = [];
  const extraInputs: string[][] = [];

  // ---- input allocation (source is index 0) ----
  let idx = 1;
  let silentIdx = -1;
  if (!hasAudio) {
    silentIdx = idx++;
    extraInputs.push(['-f', 'lavfi', '-t', fmt(dur), '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000']);
  }
  let musicIdx = -1;
  if (assets.musicPath) {
    musicIdx = idx++;
    extraInputs.push(['-stream_loop', '-1', '-i', assets.musicPath]);
  }
  const sfxIdx = assets.sfx.map((s) => {
    const i = idx++;
    extraInputs.push(['-i', s.path]);
    return i;
  });
  const emojiIdx = assets.emojis.map((e) => {
    const i = idx++;
    extraInputs.push(['-loop', '1', '-t', fmt(dur), '-i', e.path]);
    return i;
  });
  const brollIdx = assets.broll.map((b) => {
    const i = idx++;
    extraInputs.push(['-stream_loop', '-1', '-i', b.path]);
    return i;
  });

  // ---- video: per-segment trim + concat ----
  graph.segments.forEach((seg, i) => {
    stmts.push(`[0:v]trim=start=${fmt(seg.sourceStart)}:end=${fmt(seg.sourceEnd)},setpts=PTS-STARTPTS[v${i}]`);
    if (hasAudio) {
      stmts.push(`[0:a]atrim=start=${fmt(seg.sourceStart)}:end=${fmt(seg.sourceEnd)},asetpts=PTS-STARTPTS[a${i}]`);
    }
  });
  const n = graph.segments.length;
  if (hasAudio) {
    stmts.push(`${graph.segments.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${n}:v=1:a=1[cv][ca]`);
  } else {
    stmts.push(`${graph.segments.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0[cv]`);
  }

  // ---- video: reframe -> color -> zoom -> shake ----
  let cur = 'cv';
  const reframeFilters = buildReframeFilters(graph.reframe, graph.probe.width, graph.probe.height, width, height);
  stmts.push(`[${cur}]${reframeFilters.join(',')},fps=${fmt(fps)}[reframed]`);
  cur = 'reframed';

  const colorFilters = buildColorFilters(graph.color);
  if (colorFilters.length) {
    stmts.push(`[${cur}]${colorFilters.join(',')}[graded]`);
    cur = 'graded';
  }

  graph.zooms.forEach((z, i) => {
    stmts.push(
      `[${cur}]split[${cur}_m][${cur}_z];` +
        `[${cur}_z]scale=iw*${fmt(z.scale)}:ih*${fmt(z.scale)},crop=${width}:${height}[zoom${i}];` +
        `[${cur}_m][zoom${i}]overlay=${enableBetween(z.start, z.end)}[zv${i}]`,
    );
    cur = `zv${i}`;
  });

  const shakeFilters = buildShakeFilters(graph.shakes, width, height);
  if (shakeFilters.length) {
    stmts.push(`[${cur}]${shakeFilters.join(',')}[shaken]`);
    cur = 'shaken';
  }

  // ---- video: b-roll cutaways (full-frame, under captions/graphics) ----
  brollIdx.forEach((inputIndex, i) => {
    const b = assets.broll[i]!;
    stmts.push(
      `[${inputIndex}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,fps=${fmt(fps)}[broll${i}];` +
        `[${cur}][broll${i}]overlay=0:0:${enableBetween(b.start, b.end)}[brv${i}]`,
    );
    cur = `brv${i}`;
  });

  // ---- video: in-place burn-ins (captions + graphics that stay fixed) ----
  // Skipped entirely when the Remotion overlay will draw them.
  const inPlace: string[] = [];
  if (!remotionGraphics) {
    if (assets.assPath) inPlace.push(`subtitles=filename='${escapeFilterPath(assets.assPath)}'`);
    inPlace.push(...buildProgressBarFilters(graph.progressBar, dur, height));
    inPlace.push(...buildCalloutFilters(graph.callouts, height));
    inPlace.push(...buildLowerThirdFilters(graph.lowerThirds, height));
    inPlace.push(...buildOutroFilters(graph.outro, dur, height));
  }
  if (inPlace.length) {
    stmts.push(`[${cur}]${inPlace.join(',')}[vpost]`);
    cur = 'vpost';
  }

  // ---- video: emoji overlays (need image inputs) ----
  const emojiSize = Math.round(height * 0.12);
  emojiIdx.forEach((inputIndex, i) => {
    const e = assets.emojis[i]!;
    const { x, y } = overlayXY(e.position);
    stmts.push(
      `[${inputIndex}:v]scale=${emojiSize}:-1[emo${i}];` +
        `[${cur}][emo${i}]overlay=${x}:${y}:${enableBetween(e.start, e.end)}[eov${i}]`,
    );
    cur = `eov${i}`;
  });

  // ---- audio: voice (+ music duck + sfx) -> limiter ----
  const voiceLabel = hasAudio ? 'ca' : `${silentIdx}:a`;
  const sources: MixSources = {
    music: musicIdx >= 0 ? { inputIndex: musicIdx, music: graph.music } : null,
    sfx: assets.sfx.map((s, i) => ({ inputIndex: sfxIdx[i]!, at: s.at, gainDb: s.gainDb })),
  };
  const mix = buildAudioMix(voiceLabel, graph.audio, sources, dur);
  stmts.push(...mix.statements);

  return {
    filterComplex: stmts.join(';'),
    videoOut: `[${cur}]`,
    audioOut: mix.outLabel,
    extraInputs,
  };
}

const fmt = (n: number): string => Number(n.toFixed(3)).toString();

function escapeFilterPath(p: string): string {
  return p.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
}
