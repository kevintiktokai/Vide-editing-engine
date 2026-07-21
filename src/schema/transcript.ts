import { z } from 'zod';

/** A single word with its timing. `id` (w_<n>) is the anchor cuts/captions point at. */
export const TranscriptWordSchema = z.object({
  id: z.string(), // "w_0", "w_1", ...
  text: z.string(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  confidence: z.number().min(0).max(1).optional(),
});
export type TranscriptWord = z.infer<typeof TranscriptWordSchema>;

/** A sentence-ish segment (Whisper's natural chunking), referencing its words. */
export const TranscriptSegmentSchema = z.object({
  id: z.string(), // "seg_0"
  text: z.string(),
  start: z.number().nonnegative(),
  end: z.number().nonnegative(),
  wordIds: z.array(z.string()),
});
export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;

export const TranscriptSchema = z.object({
  language: z.string(),
  durationSec: z.number().nonnegative(),
  words: z.array(TranscriptWordSchema),
  segments: z.array(TranscriptSegmentSchema),
  /** Which engine produced this (faster-whisper / whisper.cpp / mock). */
  engine: z.string(),
});
export type Transcript = z.infer<typeof TranscriptSchema>;
