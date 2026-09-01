import { VideError } from '../utils/errors.js';
import { stageLogger } from '../utils/logger.js';
import { clamp } from '../utils/time.js';
import { mergeIntervals } from '../utils/intervals.js';
import type { MediaProbe } from '../schema/media.js';
import type { AnalysisReport } from '../schema/analysis.js';
import type { Transcript, TranscriptWord } from '../schema/transcript.js';
import type { Anchor, EditPlan } from '../schema/editPlan.js';
import type {
  KeptSegment,
  OutputBRoll,
  OutputCallout,
  OutputCaptionCard,
  OutputCaptionWord,
  OutputColorShot,
  OutputEmoji,
  OutputLowerThird,
  OutputSfx,
  OutputShake,
  OutputZoom,
  RenderGraph,
  ReframeTrackPoint,
  ResolvedReframe,
} from './renderGraph.js';

const log = stageLogger('compiler');

export interface CompileInput {
  plan: EditPlan;
  probe: MediaProbe;
  transcript: Transcript;
  report: AnalysisReport;
}

type Edge = 'start' | 'end';

/**
 * Lower a validated EditPlan into a concrete RenderGraph: resolve every anchor to
 * source time, build the kept-segment timeline, remap effects/captions onto the
 * OUTPUT timeline, and run the semantic lint (pass 2 of validation). The single
 * place frame/timeline math happens (ARCHITECTURE.md §4, §5).
 */
export function compile(input: CompileInput): RenderGraph {
  const { plan, probe, transcript, report } = input;
  const warnings: string[] = [];
  const wordById = new Map(transcript.words.map((w) => [w.id, w]));
  const momentById = new Map(report.moments.map((m) => [m.id, m]));
  const silenceById = new Map(report.silences.map((s) => [s.id, s]));
  const sceneById = new Map(report.scenes.map((s) => [s.id, s]));
  const shotById = new Map(report.shots.map((s) => [s.id, s]));
  const duration = probe.durationSec || report.durationSec;

  const resolveAnchor = (anchor: Anchor, edge: Edge): number => {
    if ('t' in anchor) return clamp(anchor.t, 0, duration);
    if ('word' in anchor) {
      const w = wordById.get(anchor.word);
      if (!w) throw unresolved('word', anchor.word);
      return clamp(edge === 'end' ? w.end : w.start, 0, duration);
    }
    if ('moment' in anchor) {
      const m = momentById.get(anchor.moment);
      if (!m) throw unresolved('moment', anchor.moment);
      return clamp(m.t, 0, duration);
    }
    if ('silence' in anchor) {
      const s = silenceById.get(anchor.silence);
      if (!s) throw unresolved('silence', anchor.silence);
      return clamp(edge === 'end' ? s.end : s.start, 0, duration);
    }
    if ('shot' in anchor) {
      const sh = shotById.get(anchor.shot);
      if (!sh) throw unresolved('shot', anchor.shot);
      return clamp(edge === 'end' ? sh.end : sh.start, 0, duration);
    }
    const sc = sceneById.get(anchor.scene);
    if (!sc) throw unresolved('scene', anchor.scene);
    return clamp(edge === 'end' ? sc.end : sc.start, 0, duration);
  };

  // 1. Kept segments from cuts (whole clip if none).
  const rawKeep =
    plan.cuts.length > 0
      ? plan.cuts.map((c) => ({
          start: resolveAnchor(c.keep.from, 'start'),
          end: resolveAnchor(c.keep.to, 'end'),
        }))
      : [{ start: 0, end: duration }];

  const merged = mergeIntervals(
    rawKeep.filter((k) => k.end > k.start),
    0.01,
  );
  if (merged.length === 0) {
    throw new VideError('E_PLAN_UNRENDERABLE', 'No content left after cuts (total kept duration is 0)');
  }

  const segments: KeptSegment[] = [];
  let cursor = 0;
  for (const k of merged) {
    segments.push({ sourceStart: k.start, sourceEnd: k.end, outputStart: cursor });
    cursor += k.end - k.start;
  }
  const outputDurationSec = cursor;

  // 2. source -> output mapping (snapping anchors that fall in removed gaps).
  const mapToOutput = (
    sourceT: number,
  ): { out: number; snapped: boolean } => {
    for (const seg of segments) {
      if (sourceT >= seg.sourceStart && sourceT <= seg.sourceEnd) {
        return { out: seg.outputStart + (sourceT - seg.sourceStart), snapped: false };
      }
    }
    // Not inside any kept slice: snap to the nearest kept boundary.
    let best = segments[0]!;
    let bestDist = Infinity;
    let bestOut = 0;
    for (const seg of segments) {
      const dStart = Math.abs(sourceT - seg.sourceStart);
      const dEnd = Math.abs(sourceT - seg.sourceEnd);
      if (dStart < bestDist) {
        bestDist = dStart;
        best = seg;
        bestOut = seg.outputStart;
      }
      if (dEnd < bestDist) {
        bestDist = dEnd;
        best = seg;
        bestOut = seg.outputStart + (seg.sourceEnd - seg.sourceStart);
      }
    }
    void best;
    return { out: clamp(bestOut, 0, outputDurationSec), snapped: true };
  };

  // Fit a timed window inside the output: an anchor near the end pulls its window
  // back so the effect keeps its full duration instead of collapsing to zero length.
  const fitWindow = (out: number, durationSec: number): { start: number; end: number } => {
    const start = Math.max(0, Math.min(out, outputDurationSec - durationSec));
    return { start, end: Math.min(outputDurationSec, start + durationSec) };
  };

  // 3. Zooms.
  const zooms: OutputZoom[] = [];
  for (const z of plan.zoomEffects) {
    const src = resolveAnchor(z.at, 'start');
    const { out, snapped } = mapToOutput(src);
    if (snapped) warnings.push(`zoom anchor at ${src.toFixed(2)}s fell in a cut; snapped`);
    const { start, end } = fitWindow(out, z.durationSec);
    zooms.push({ start, end, scale: z.scale, kind: z.kind, ease: z.ease });
  }

  // 4. Camera shakes.
  const shakes: OutputShake[] = plan.cameraShake.map((s) => {
    const { start, end } = fitWindow(mapToOutput(resolveAnchor(s.at, 'start')).out, s.durationSec);
    return { start, end, intensity: s.intensity };
  });

  // 5. Sound effects & callouts.
  const sfx: OutputSfx[] = plan.soundEffects.map((s) => ({
    at: mapToOutput(resolveAnchor(s.at, 'start')).out,
    sfx: s.sfx,
    gainDb: s.gainDb,
  }));
  const callouts: OutputCallout[] = plan.callouts.map((c) => {
    const { start, end } = fitWindow(mapToOutput(resolveAnchor(c.at, 'start')).out, c.durationSec);
    return { start, end, text: c.text, style: c.style, position: c.position };
  });

  const emojis: OutputEmoji[] = plan.emojiOverlays.map((e) => {
    const { start, end } = fitWindow(mapToOutput(resolveAnchor(e.at, 'start')).out, e.durationSec);
    return { start, end, emoji: e.emoji, position: e.position };
  });

  const lowerThirds: OutputLowerThird[] = plan.lowerThirds.map((l) => {
    const { start, end } = fitWindow(mapToOutput(resolveAnchor(l.at, 'start')).out, l.durationSec);
    return { start, end, title: l.title, subtitle: l.subtitle };
  });

  const bRoll: OutputBRoll[] = plan.bRoll.map((b) => {
    const { start, end } = fitWindow(mapToOutput(resolveAnchor(b.at, 'start')).out, b.durationSec);
    return { start, end, query: b.query, asset: b.asset };
  });

  // 5b. Colour shots: map each graded span onto the output timeline. A span that
  // straddles a cut is emitted per surviving slice, so the look never bleeds into
  // neighbouring footage once the removed material closes up.
  const colorShots: OutputColorShot[] = [];
  for (const cs of plan.colorGrade.shots) {
    const from = resolveAnchor(cs.from, 'start');
    const to = resolveAnchor(cs.to, 'end');
    if (to <= from) {
      warnings.push(`colour shot ${from.toFixed(2)}-${to.toFixed(2)}s is empty; dropped`);
      continue;
    }
    const grade = { preset: cs.preset, lut: null, intensity: cs.intensity, correction: cs.correction, shots: [] };
    for (const seg of segments) {
      const s0 = Math.max(from, seg.sourceStart);
      const s1 = Math.min(to, seg.sourceEnd);
      if (s1 - s0 <= 1e-3) continue;
      colorShots.push({
        start: round3(seg.outputStart + (s0 - seg.sourceStart)),
        end: round3(seg.outputStart + (s1 - seg.sourceStart)),
        grade,
      });
    }
  }

  // 6. Captions: remap words onto the output timeline, then chunk into cards.
  const captions = plan.captions.enabled
    ? buildCaptions(plan, transcript.words, segments, outputDurationSec, warnings)
    : null;

  // 6b. Reframe: build a smoothed face-follow track (output timeline) or stay static.
  const reframe =
    plan.reframe?.mode === 'face'
      ? buildReframeTrack(report.faces, mapToOutput, warnings)
      : { mode: 'static' as const, track: [] };

  // 7. Semantic lint.
  lint({ segments, outputDurationSec, probe });

  const graph: RenderGraph = {
    source: probe.path,
    probe,
    export: plan.export,
    seed: plan.meta.seed,
    segments,
    outputDurationSec,
    reframe,
    color: plan.colorGrade,
    colorShots,
    audio: plan.audio,
    music: plan.music,
    zooms,
    shakes,
    sfx,
    captions,
    callouts,
    emojis,
    lowerThirds,
    bRoll,
    progressBar: plan.progressBar,
    outro: plan.outro,
    warnings,
  };

  log.info(
    { segments: segments.length, outSec: outputDurationSec.toFixed(1), captions: captions?.cards.length ?? 0, warnings: warnings.length },
    'compiled render graph',
  );
  return graph;
}

function buildCaptions(
  plan: EditPlan,
  words: TranscriptWord[],
  segments: KeptSegment[],
  outputDurationSec: number,
  warnings: string[],
): RenderGraph['captions'] {
  const cap = plan.captions;
  const outWords: OutputCaptionWord[] = [];

  for (const w of words) {
    const seg = segments.find((s) => w.end > s.sourceStart && w.start < s.sourceEnd);
    if (!seg) continue; // word landed entirely in a cut
    const clippedStart = Math.max(w.start, seg.sourceStart);
    const clippedEnd = Math.min(w.end, seg.sourceEnd);
    // Drop words that only clip in via segment padding (e.g. a removed filler
    // whose edge the padding re-exposed): require the majority of the word to survive.
    const wordDur = w.end - w.start;
    if (wordDur > 0 && clippedEnd - clippedStart < 0.5 * wordDur) continue;
    const outStart = seg.outputStart + (clippedStart - seg.sourceStart);
    const outEnd = seg.outputStart + (clippedEnd - seg.sourceStart);
    if (outEnd <= outStart) continue;
    outWords.push({
      text: cap.uppercase ? w.text.toUpperCase() : w.text,
      start: clamp(outStart, 0, outputDurationSec),
      end: clamp(outEnd, 0, outputDurationSec),
    });
  }

  if (outWords.length === 0) {
    warnings.push('captions enabled but no words survived the cuts');
    return null;
  }

  // Chunk into cards: break on max words per card or a speech gap.
  const cards: OutputCaptionCard[] = [];
  const GAP = 0.6;
  let bucket: OutputCaptionWord[] = [];
  const flush = () => {
    if (bucket.length === 0) return;
    const first = bucket[0]!;
    const last = bucket[bucket.length - 1]!;
    cards.push({ start: first.start, end: last.end, words: bucket });
    bucket = [];
  };
  for (const w of outWords) {
    const prev = bucket[bucket.length - 1];
    if (prev && (bucket.length >= cap.maxWordsPerCard || w.start - prev.end > GAP)) flush();
    bucket.push(w);
  }
  flush();

  return {
    style: cap.style,
    font: cap.font,
    position: cap.position,
    fontSizePx: cap.fontSizePx,
    color: cap.color,
    activeWordHighlight: cap.activeWordHighlight,
    stroke: cap.stroke,
    shadow: cap.shadow,
    uppercase: cap.uppercase,
    cards,
  };
}

/**
 * Turn face samples (source time) into a smoothed centre track on the output
 * timeline: drop faces that fell in cuts, map to output time, moving-average
 * smooth, and downsample so the ffmpeg crop expression stays bounded.
 */
function buildReframeTrack(
  faces: AnalysisReport['faces'],
  mapToOutput: (t: number) => { out: number; snapped: boolean },
  warnings: string[],
): ResolvedReframe {
  if (faces.length === 0) {
    warnings.push('reframe mode=face but no faces detected; using static crop');
    return { mode: 'static', track: [] };
  }

  const raw: ReframeTrackPoint[] = [];
  for (const f of faces) {
    const { out, snapped } = mapToOutput(f.t);
    if (snapped) continue; // face sample landed in a removed region
    raw.push({ t: out, cx: f.box[0] + f.box[2] / 2, cy: f.box[1] + f.box[3] / 2 });
  }
  raw.sort((a, b) => a.t - b.t);
  if (raw.length === 0) return { mode: 'static', track: [] };

  // Moving-average smooth (window 3) to remove detector jitter.
  const smoothed: ReframeTrackPoint[] = raw.map((_, i) => {
    const lo = Math.max(0, i - 1);
    const hi = Math.min(raw.length - 1, i + 1);
    let cx = 0;
    let cy = 0;
    for (let j = lo; j <= hi; j++) {
      cx += raw[j]!.cx;
      cy += raw[j]!.cy;
    }
    const n = hi - lo + 1;
    return { t: raw[i]!.t, cx: cx / n, cy: cy / n };
  });

  // Downsample to >= 0.4s spacing to bound the crop expression size.
  const track: ReframeTrackPoint[] = [];
  for (const p of smoothed) {
    const prev = track[track.length - 1];
    if (!prev || p.t - prev.t >= 0.4) track.push(p);
  }
  if (track.length && smoothed.length) {
    const last = smoothed[smoothed.length - 1]!;
    if (track[track.length - 1]!.t < last.t) track.push(last);
  }
  return { mode: 'face', track };
}

function lint(args: { segments: KeptSegment[]; outputDurationSec: number; probe: MediaProbe }): void {
  const { segments, outputDurationSec, probe } = args;
  if (outputDurationSec <= 0.1) {
    throw new VideError('E_PLAN_UNRENDERABLE', 'Output duration is effectively zero');
  }
  // Kept segments must be ordered and non-overlapping (guaranteed by merge, verified here).
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1]!;
    const cur = segments[i]!;
    if (cur.sourceStart < prev.sourceEnd - 1e-6) {
      throw new VideError('E_PLAN_UNRENDERABLE', 'Kept segments overlap after compilation', {
        detail: { prev, cur },
      });
    }
  }
  for (const seg of segments) {
    if (seg.sourceEnd > probe.durationSec + 0.5) {
      throw new VideError('E_PLAN_UNRENDERABLE', 'A kept segment runs past the end of the source', {
        detail: seg,
      });
    }
  }
}

function unresolved(kind: string, id: string): VideError {
  return new VideError('E_PLAN_UNRENDERABLE', `Unresolvable ${kind} anchor: ${id}`, {
    hint: `The plan referenced ${kind} "${id}" which is not in the analysis output.`,
  });
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
