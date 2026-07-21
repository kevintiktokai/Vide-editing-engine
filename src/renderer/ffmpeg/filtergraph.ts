import { buildColorFilters } from '../../color/index.js';
import { buildAudioFilters } from '../../audio/filter.js';
import type { RenderGraph } from '../../pipeline/renderGraph.js';

export interface FilterGraphResult {
  /** The full `-filter_complex` string. */
  filterComplex: string;
  /** Labels to map on output. */
  videoOut: string;
  audioOut: string;
  /** Whether a silent lavfi audio input is required (source had no audio). */
  needsSilentAudio: boolean;
}

/**
 * Assemble the single-pass filter_complex for the base render:
 *   per-segment trim -> concat -> reframe(vertical) -> color -> punch-in zooms -> captions
 * and, in parallel, the voice audio chain (denoise -> loudnorm -> limiter).
 *
 * Doing all cuts in ONE graph avoids stream-copy drift and re-encodes exactly once
 * (ARCHITECTURE.md §11, bottleneck 3). Zooms are hard-cut punch-ins (a scaled,
 * centre-cropped copy overlaid over the interval) — clean and deterministic.
 */
export function buildFilterGraph(graph: RenderGraph, assPath: string | null): FilterGraphResult {
  const { width, height } = graph.export;
  const stmts: string[] = [];
  const hasAudio = graph.probe.hasAudio;

  // 1. Per-segment trim for video (and audio if present), then concat.
  const vLabels: string[] = [];
  const aLabels: string[] = [];
  graph.segments.forEach((seg, i) => {
    stmts.push(
      `[0:v]trim=start=${fmt(seg.sourceStart)}:end=${fmt(seg.sourceEnd)},setpts=PTS-STARTPTS[v${i}]`,
    );
    vLabels.push(`[v${i}]`);
    if (hasAudio) {
      stmts.push(
        `[0:a]atrim=start=${fmt(seg.sourceStart)}:end=${fmt(seg.sourceEnd)},asetpts=PTS-STARTPTS[a${i}]`,
      );
      aLabels.push(`[a${i}]`);
    }
  });

  const n = graph.segments.length;
  if (hasAudio) {
    const interleaved = graph.segments.map((_, i) => `[v${i}][a${i}]`).join('');
    stmts.push(`${interleaved}concat=n=${n}:v=1:a=1[cv][ca]`);
  } else {
    stmts.push(`${vLabels.join('')}concat=n=${n}:v=1:a=0[cv]`);
  }

  // 2. Reframe to vertical (cover-crop), normalise SAR + fps.
  let cur = 'cv';
  stmts.push(
    `[${cur}]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height},setsar=1,fps=${fmt(graph.export.fps)}[reframed]`,
  );
  cur = 'reframed';

  // 3. Color grade.
  const colorFilters = buildColorFilters(graph.color);
  if (colorFilters.length) {
    stmts.push(`[${cur}]${colorFilters.join(',')}[graded]`);
    cur = 'graded';
  }

  // 4. Punch-in zooms: overlay a scaled+cropped copy during each interval.
  graph.zooms.forEach((z, i) => {
    const main = cur;
    const zoomed = `zoom${i}`;
    const next = `zv${i}`;
    stmts.push(
      `[${main}]split[${main}_m][${main}_z];` +
        `[${main}_z]scale=iw*${fmt(z.scale)}:ih*${fmt(z.scale)},crop=${width}:${height}[${zoomed}];` +
        `[${main}_m][${zoomed}]overlay=enable='between(t,${fmt(z.start)},${fmt(z.end)})'[${next}]`,
    );
    cur = next;
  });

  // 5. Captions (burned-in ASS).
  if (assPath) {
    stmts.push(`[${cur}]subtitles=filename='${escapeFilterPath(assPath)}'[vout]`);
    cur = 'vout';
  } else {
    stmts.push(`[${cur}]null[vout]`);
  }

  // 6. Audio chain.
  let audioOut = '';
  let needsSilentAudio = false;
  if (hasAudio) {
    const audioFilters = buildAudioFilters(graph.audio);
    stmts.push(`[ca]${audioFilters.join(',')}[aout]`);
    audioOut = '[aout]';
  } else {
    needsSilentAudio = true;
    audioOut = '[silence]';
  }

  return {
    filterComplex: stmts.join(';'),
    videoOut: '[vout]',
    audioOut,
    needsSilentAudio,
  };
}

const fmt = (n: number): string => Number(n.toFixed(3)).toString();

/** Escape a path for use inside a filtergraph filename argument. */
function escapeFilterPath(p: string): string {
  return p.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
}
