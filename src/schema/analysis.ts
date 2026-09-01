import { z } from 'zod';

/**
 * The "Signals" bag. Every entry is an addressable ANCHOR with a stable id, so
 * the Edit Plan can reference detected structure instead of inventing raw times
 * (ARCHITECTURE.md §5, §9). Times are seconds.
 */

export const SilenceRegionSchema = z.object({
  id: z.string(), // "s_0"
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
});
export type SilenceRegion = z.infer<typeof SilenceRegionSchema>;

export const LoudnessSchema = z.object({
  integratedLUFS: z.number(),
  truePeakDb: z.number(),
  loudnessRange: z.number(),
  /** Coarse RMS energy over time — drives the "energy level" the director reasons about. */
  energyCurve: z.array(z.object({ t: z.number().nonnegative(), rms: z.number() })),
});
export type Loudness = z.infer<typeof LoudnessSchema>;

export const FillerSchema = z.object({
  id: z.string(), // "f_0"
  wordId: z.string(),
  text: z.string(),
});
export type Filler = z.infer<typeof FillerSchema>;

export const RepetitionSchema = z.object({
  id: z.string(),
  fromWordId: z.string(),
  toWordId: z.string(),
  note: z.string(),
});
export type Repetition = z.infer<typeof RepetitionSchema>;

export const SentenceInfoSchema = z.object({
  id: z.string(),
  segmentId: z.string(),
  /** 0..1 heuristic of editorial strength (specificity, verbs, brevity). */
  strength: z.number().min(0).max(1),
  sentiment: z.number().min(-1).max(1),
});
export type SentenceInfo = z.infer<typeof SentenceInfoSchema>;

export const MomentKind = z.enum(['hook', 'strong', 'cta', 'weak']);
export type MomentKindT = z.infer<typeof MomentKind>;

export const MomentSchema = z.object({
  id: z.string(), // "m_0"
  t: z.number().nonnegative(),
  kind: MomentKind,
  /** 0..1 confidence/importance. */
  score: z.number().min(0).max(1),
  wordId: z.string().optional(),
  note: z.string().optional(),
});
export type Moment = z.infer<typeof MomentSchema>;

/** Footage kind for a span of the source: lens footage vs a screen/app recording. */
export const ShotKindSchema = z.enum(['camera', 'screen']);
export type ShotKind = z.infer<typeof ShotKindSchema>;

/**
 * A contiguous span of one footage kind. Shots tile the whole timeline in order,
 * so a grade (or any other treatment) can be scoped to the footage it suits.
 */
export const ShotSchema = z.object({
  id: z.string(), // "sh_0"
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  kind: ShotKindSchema,
  /** 0..1 confidence in the classification. */
  confidence: z.number().min(0).max(1).default(0.5),
});
export type Shot = z.infer<typeof ShotSchema>;

export const SceneSchema = z.object({
  id: z.string(), // "sc_0"
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
});
export type Scene = z.infer<typeof SceneSchema>;

/** A detected face sample: normalised [x, y, w, h] in 0..1 at time `t` (seconds). */
export const FaceSampleSchema = z.object({
  t: z.number().nonnegative(),
  box: z.tuple([z.number(), z.number(), z.number(), z.number()]),
});
export type FaceSample = z.infer<typeof FaceSampleSchema>;

export const AnalysisReportSchema = z.object({
  durationSec: z.number().nonnegative(),
  silences: z.array(SilenceRegionSchema),
  loudness: LoudnessSchema,
  fillers: z.array(FillerSchema),
  repetitions: z.array(RepetitionSchema),
  sentences: z.array(SentenceInfoSchema),
  moments: z.array(MomentSchema),
  scenes: z.array(SceneSchema),
  /** Camera/screen shot segmentation (empty when detection did not run). */
  shots: z.array(ShotSchema).default([]),
  /** Face-tracking samples (optional; empty unless OpenCV video analysis ran). */
  faces: z.array(FaceSampleSchema).default([]),
  /** Overall 0..1 assessment of the opening hook. */
  hookScore: z.number().min(0).max(1),
  /** Words per minute across the whole clip. */
  wordsPerMinute: z.number().nonnegative(),
});
export type AnalysisReport = z.infer<typeof AnalysisReportSchema>;
