import { execa } from 'execa';
import { requireFfmpeg } from '../utils/binaries.js';
import { stageLogger } from '../utils/logger.js';
import type { Shot, ShotKind } from '../schema/analysis.js';

const log = stageLogger('analysis-shots');

/**
 * Footage-kind detection: split the source into CAMERA shots (lens footage — a face,
 * sensor noise, continuous tone) and SCREEN shots (screen/app recordings — flat UI
 * fills, hard edges, usually pillar/letterboxed into the vertical frame).
 *
 * Why this exists: a creative grade that flatters skin wrecks a screen recording —
 * it tints the UI's neutral whites and crushes its flat greys. Knowing which spans
 * are which lets the director scope the look to the shots it belongs on
 * (see `colorGrade.shots` in the Edit Plan).
 *
 * FFmpeg-only, no extra dependency: we pull a small point-sampled greyscale mosaic
 * and score two signals per frame.
 */

/** Analysis knobs — defaults tuned on 1080x1920 phone footage. */
const SAMPLE_FPS = 4;
const SAMPLE_WIDTH = 128;
/** Edge columns are "dark" below this 0..255 luma. */
const DARK_LUMA = 22;
/** Pillarbox requires the centre to out-shine the bars by this much. */
const CENTRE_MARGIN = 20;
/** Above this share of horizontally-identical pixels a frame reads as synthetic UI. */
const FLAT_THRESHOLD = 0.45;
/** Shots shorter than this are absorbed into their neighbours. */
const MIN_SHOT_SEC = 1.0;

export interface ShotDetectOptions {
  /** Source pixel dimensions, so the sample keeps the frame's aspect. */
  width: number;
  height: number;
  durationSec: number;
  sampleFps?: number;
  signal?: AbortSignal;
}

interface FrameScore {
  t: number;
  boxed: boolean;
  flatness: number;
}

/**
 * Classify the timeline into camera/screen shots. Returns a single camera shot
 * covering the clip when detection is inconclusive or ffmpeg fails, so callers
 * downstream always have a total, ordered cover of the timeline.
 */
export async function detectShots(videoPath: string, opts: ShotDetectOptions): Promise<Shot[]> {
  const fps = opts.sampleFps ?? SAMPLE_FPS;
  const w = SAMPLE_WIDTH;
  // Keep the aspect so the geometry signals stay meaningful; even height for scale.
  const h = Math.max(2, Math.round((w * opts.height) / opts.width / 2) * 2);

  let frames: FrameScore[];
  try {
    frames = await sampleFrames(videoPath, { w, h, fps, signal: opts.signal });
  } catch (err) {
    log.warn({ err }, 'shot detection failed; treating the clip as one camera shot');
    return [wholeClip(opts.durationSec)];
  }
  if (frames.length === 0) return [wholeClip(opts.durationSec)];

  // Per-frame label, then a median smooth so a single odd frame can't split a shot.
  const raw = frames.map((f) => (f.boxed || f.flatness > FLAT_THRESHOLD ? 'screen' : 'camera'));
  const labels = medianSmooth(raw, 2);

  return buildShots(frames, labels, opts.durationSec);
}

/** Pull point-sampled greyscale frames and score each one. */
async function sampleFrames(
  videoPath: string,
  o: { w: number; h: number; fps: number; signal?: AbortSignal },
): Promise<FrameScore[]> {
  const bin = requireFfmpeg();
  // flags=neighbor: point sampling preserves sensor noise. Bilinear would average it
  // away and make camera footage look as flat as a UI screenshot.
  const args = [
    '-hide_banner', '-nostdin', '-loglevel', 'error',
    '-i', videoPath,
    '-vf', `fps=${o.fps},scale=${o.w}:${o.h}:flags=neighbor,format=gray`,
    '-f', 'rawvideo', '-',
  ];
  const res = await execa(bin, args, {
    encoding: 'buffer',
    cancelSignal: o.signal,
    maxBuffer: 256 * 1024 * 1024,
    reject: false,
  });
  if (res.exitCode !== 0) throw new Error(`ffmpeg shot sampling exited ${res.exitCode}`);

  const buf = res.stdout as unknown as Buffer;
  const frameSize = o.w * o.h;
  const count = Math.floor(buf.length / frameSize);
  const out: FrameScore[] = [];
  for (let i = 0; i < count; i++) {
    const frame = buf.subarray(i * frameSize, (i + 1) * frameSize);
    out.push({ t: i / o.fps, ...scoreFrame(frame, o.w, o.h) });
  }
  log.debug({ frames: out.length }, 'sampled frames for shot detection');
  return out;
}

/** Two signals: pillar/letterboxing (dark bars around a brighter centre) and flatness. */
function scoreFrame(px: Buffer, w: number, h: number): { boxed: boolean; flatness: number } {
  const band = Math.max(2, Math.round(w * 0.03));
  const vBand = Math.max(2, Math.round(h * 0.03));

  let left = 0, right = 0, top = 0, bottom = 0, centre = 0;
  let nH = 0, nV = 0, nC = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < band; x++) {
      left += px[row + x]!;
      right += px[row + w - 1 - x]!;
      nH++;
    }
  }
  for (let y = 0; y < vBand; y++) {
    for (let x = 0; x < w; x++) {
      top += px[y * w + x]!;
      bottom += px[(h - 1 - y) * w + x]!;
      nV++;
    }
  }
  // Centre quarter, used to prove the bars are bars and not just a dark scene.
  for (let y = Math.floor(h * 0.375); y < Math.floor(h * 0.625); y++) {
    for (let x = Math.floor(w * 0.375); x < Math.floor(w * 0.625); x++) {
      centre += px[y * w + x]!;
      nC++;
    }
  }
  const lM = left / nH, rM = right / nH, tM = top / nV, bM = bottom / nV, cM = centre / Math.max(1, nC);

  const pillar = lM < DARK_LUMA && rM < DARK_LUMA && cM > lM + CENTRE_MARGIN && cM > rM + CENTRE_MARGIN;
  const letter = tM < DARK_LUMA && bM < DARK_LUMA && cM > tM + CENTRE_MARGIN && cM > bM + CENTRE_MARGIN;

  // Flatness: share of pixels identical to their right neighbour. Rendered UI has
  // large exactly-uniform fills; a camera sensor almost never repeats a value.
  let same = 0, total = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w - 1; x++) {
      if (px[row + x] === px[row + x + 1]) same++;
      total++;
    }
  }
  return { boxed: pillar || letter, flatness: total ? same / total : 0 };
}

/** Majority vote over a +/-radius window. */
function medianSmooth(labels: ShotKind[], radius: number): ShotKind[] {
  return labels.map((_, i) => {
    let screen = 0, camera = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(labels.length - 1, i + radius); j++) {
      if (labels[j] === 'screen') screen++;
      else camera++;
    }
    return screen > camera ? 'screen' : 'camera';
  });
}

/** Run-length the labels into shots, absorb slivers, and close the cover. */
function buildShots(frames: FrameScore[], labels: ShotKind[], durationSec: number): Shot[] {
  const runs: Array<{ kind: ShotKind; start: number; end: number; flat: number[] }> = [];
  for (let i = 0; i < labels.length; i++) {
    const t = frames[i]!.t;
    const last = runs[runs.length - 1];
    if (last && last.kind === labels[i]) {
      last.end = t;
      last.flat.push(frames[i]!.flatness);
    } else {
      runs.push({ kind: labels[i]!, start: t, end: t, flat: [frames[i]!.flatness] });
    }
  }
  if (runs.length === 0) return [wholeClip(durationSec)];

  runs[0]!.start = 0;
  runs[runs.length - 1]!.end = durationSec;
  for (let i = 0; i < runs.length - 1; i++) runs[i]!.end = runs[i + 1]!.start;

  // Absorb shots too short to be a real shot into the previous run.
  const merged: typeof runs = [];
  for (const r of runs) {
    const prev = merged[merged.length - 1];
    if (prev && (r.end - r.start < MIN_SHOT_SEC || prev.kind === r.kind)) {
      prev.end = r.end;
      prev.flat.push(...r.flat);
    } else {
      merged.push({ ...r });
    }
  }

  return merged.map((r, i) => ({
    id: `sh_${i}`,
    start: round(r.start),
    end: round(r.end),
    kind: r.kind,
    // Screen confidence tracks how synthetic the pixels look; camera is its complement.
    confidence: round(clamp01(r.kind === 'screen' ? mean(r.flat) + 0.4 : 1 - mean(r.flat))),
  }));
}

const wholeClip = (durationSec: number): Shot => ({
  id: 'sh_0', start: 0, end: round(durationSec), kind: 'camera', confidence: 0.5,
});

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const clamp01 = (n: number): number => Math.max(0, Math.min(1, n));
const round = (n: number): number => Math.round(n * 1000) / 1000;
