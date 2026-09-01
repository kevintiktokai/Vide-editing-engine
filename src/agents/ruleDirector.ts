import { stageLogger } from '../utils/logger.js';
import { complementIntervals, dropShort, type Interval } from '../utils/intervals.js';
import { EditPlanSchema, type ColorShot, type Cut, type EditPlan, type ZoomEffect } from '../schema/editPlan.js';
import type { Shot } from '../schema/analysis.js';
import type { Transcript } from '../schema/transcript.js';
import type { Director, DirectorInput } from './types.js';

const log = stageLogger('rule-director');

const KEEP_PADDING_SEC = 0.06; // don't clip word onsets/tails
const MIN_KEEP_SEC = 0.35; // discard slivers
const MAX_ZOOMS = 4;

/**
 * Deterministic editing director. Produces a valid, sensible Edit Plan with zero
 * network/keys, so the whole pipeline is provable offline and we have a golden
 * baseline to compare the LLM against (ARCHITECTURE.md §9).
 */
export class RuleBasedDirector implements Director {
  readonly name = 'rule';

  async direct(input: DirectorInput): Promise<EditPlan> {
    const { transcript, report, config } = input;
    const wordById = new Map(transcript.words.map((w) => [w.id, w]));

    // 1. Build the removal set: silences + filler words (per config).
    const removals: Interval[] = [];
    if (config.removeSilence) {
      for (const s of report.silences) removals.push({ start: s.start, end: s.end });
    }
    if (config.removeFillers) {
      for (const f of report.fillers) {
        const w = wordById.get(f.wordId);
        if (w) removals.push({ start: w.start - 0.02, end: w.end + 0.02 });
      }
    }

    // 2. Keep = complement of removals, padded, slivers dropped.
    let keep = complementIntervals(report.durationSec, removals);
    keep = keep.map((k) => ({
      start: Math.max(0, k.start - KEEP_PADDING_SEC),
      end: Math.min(report.durationSec, k.end + KEEP_PADDING_SEC),
    }));
    keep = dropShort(keep, MIN_KEEP_SEC);
    if (keep.length === 0) keep = [{ start: 0, end: report.durationSec }];

    const cuts: Cut[] = keep.map((k) => ({
      keep: { from: { t: round(k.start) }, to: { t: round(k.end) } },
      reason: 'remove-silence',
    }));

    // 3. Punch-in on the strongest moments (restrained: a few per clip).
    const strong = report.moments
      .filter((m) => m.kind === 'strong' || m.kind === 'hook')
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ZOOMS);
    const zoomEffects: ZoomEffect[] = strong.map((m) => ({
      at: { moment: m.id },
      kind: m.kind === 'hook' ? 'slow-zoom' : 'punch-in',
      scale: m.kind === 'hook' ? 1.08 : 1.14,
      durationSec: m.kind === 'hook' ? 2.0 : 1.1,
      ease: 'easeOut',
    }));

    // 3b. Scope the creative look to real footage. A split-toned, vibrance-pushed
    // grade flatters skin but tints a screen recording's neutral UI, so screen shots
    // get a near-neutral lift instead and keep their whites white.
    const colorShots = screenShotGrades(report.shots);

    // 4. Outro if there's a clear CTA moment.
    const cta = report.moments.find((m) => m.kind === 'cta');

    // 5. Auto-reframe: track the face when requested (or when 'auto' finds one).
    const wantFace =
      config.reframe === 'face' || (config.reframe === 'auto' && report.faces.length > 0);

    // 6. Auto b-roll cutaways at the strongest moments (resolved from the local library).
    const bRoll = config.autoBroll
      ? strong
          .filter((m) => m.kind === 'strong')
          .slice(0, 2)
          .map((m) => ({
            at: { moment: m.id } as const,
            query: keywordFor(m.wordId, transcript),
            durationSec: 2.5,
          }))
          .filter((b) => b.query.length > 0)
      : [];

    const plan: EditPlan = EditPlanSchema.parse({
      version: '1.0',
      meta: {
        director: 'rule',
        sourceDurationSec: report.durationSec,
        seed: 1,
      },
      cuts,
      zoomEffects,
      bRoll,
      reframe: wantFace ? { mode: 'face' } : { mode: 'static' },
      captions: config.addCaptions
        ? { enabled: true, style: config.captionStyle }
        : { enabled: false },
      colorGrade: { preset: config.colorPreset, shots: colorShots },
      outro: cta ? { enabled: true, cta: 'Follow for more' } : { enabled: false },
      audio: {
        normalizeLUFS: config.exportTarget === 'shorts' ? -14 : -14,
        denoise: true,
      },
      export: { target: config.exportTarget },
    });

    log.info(
      { cuts: cuts.length, zooms: zoomEffects.length, colorShots: colorShots.length },
      'rule-based plan generated',
    );
    return plan;
  }
}

const round = (n: number): number => Math.round(n * 1000) / 1000;

const STOPWORDS = new Set([
  'the', 'and', 'that', 'this', 'with', 'you', 'your', 'for', 'are', 'but', 'not', 'have',
  'was', 'what', 'they', 'from', 'will', 'about', 'just', 'them', 'then', 'when', 'here',
  'there', 'were', 'been', 'because', 'into', 'most', 'some', 'like', 'know', 'going',
]);

/** Pick a b-roll search keyword from the segment a moment belongs to (longest content word). */
function keywordFor(wordId: string | undefined, transcript: Transcript): string {
  if (!wordId) return '';
  const seg = transcript.segments.find((s) => s.wordIds.includes(wordId));
  if (!seg) return '';
  const words = seg.text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !STOPWORDS.has(w));
  if (words.length === 0) return '';
  return words.sort((a, b) => b.length - a.length)[0] ?? '';
}

/**
 * Build the per-shot grade overrides: one neutral-lift window per detected screen
 * recording. Returns [] unless the clip actually mixes footage kinds — with nothing
 * to protect, the base grade should own the whole timeline.
 */
function screenShotGrades(shots: Shot[]): ColorShot[] {
  const screens = shots.filter((s) => s.kind === 'screen');
  if (screens.length === 0 || screens.length === shots.length) return [];
  return screens.map((s) => ({
    from: { shot: s.id },
    to: { shot: s.id },
    // 'natural' has no split-toning and no temperature bias, so at low intensity it
    // adds a little contrast and leaves UI whites exactly where they were.
    preset: 'natural' as const,
    intensity: 0.3,
    correction: { exposure: 0, temperatureK: 6500, tint: 0 },
    note: 'screen recording — keep UI colour neutral',
  }));
}
