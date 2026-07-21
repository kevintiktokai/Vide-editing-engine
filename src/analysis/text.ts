import { clamp } from '../utils/time.js';
import type { Transcript, TranscriptSegment } from '../schema/transcript.js';
import type {
  Filler,
  Loudness,
  Moment,
  Repetition,
  SentenceInfo,
} from '../schema/analysis.js';
import {
  CTA_PHRASES,
  FILLER_WORDS,
  HOOK_STARTERS,
  NEGATIVE_WORDS,
  POSITIVE_WORDS,
  SOFT_FILLERS,
  STRONG_WORDS,
} from './lexicon.js';

const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z0-9']/g, '');

/** Filler-word detection. Soft fillers ("like", "so") only count in short bursts. */
export function detectFillers(transcript: Transcript): Filler[] {
  const fillers: Filler[] = [];
  let idx = 0;
  for (const w of transcript.words) {
    const norm = normalize(w.text);
    if (!FILLER_WORDS.has(norm)) continue;
    // Guard: soft fillers are frequently legitimate; only flag isolated ones
    // (very short duration ~ throwaway) to avoid gutting the script.
    if (SOFT_FILLERS.has(norm) && w.end - w.start > 0.35) continue;
    fillers.push({ id: `f_${idx++}`, wordId: w.id, text: w.text });
  }
  return fillers;
}

/** Detect immediate word/short-phrase repetitions (stutters, restarts). */
export function detectRepetitions(transcript: Transcript): Repetition[] {
  const reps: Repetition[] = [];
  const words = transcript.words;
  let idx = 0;
  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1];
    const cur = words[i];
    if (!prev || !cur) continue;
    if (normalize(prev.text) && normalize(prev.text) === normalize(cur.text)) {
      reps.push({
        id: `r_${idx++}`,
        fromWordId: prev.id,
        toWordId: cur.id,
        note: `repeated "${cur.text}"`,
      });
    }
  }
  return reps;
}

function sentimentOf(tokens: string[]): number {
  let score = 0;
  for (const t of tokens) {
    if (POSITIVE_WORDS.has(t)) score += 1;
    if (NEGATIVE_WORDS.has(t)) score -= 1;
  }
  return clamp(score / Math.max(4, tokens.length / 2), -1, 1);
}

/** Editorial "strength" of a sentence: specificity, strong words, brevity, numbers. */
function strengthOf(segment: TranscriptSegment, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const strongHits = tokens.filter((t) => STRONG_WORDS.has(t)).length;
  const hasNumber = tokens.some((t) => /\d/.test(t));
  const lenPenalty = tokens.length > 30 ? 0.25 : 0; // rambling sentences read weaker
  const brevityBonus = tokens.length <= 12 ? 0.15 : 0;
  const raw =
    0.35 +
    strongHits * 0.12 +
    (hasNumber ? 0.2 : 0) +
    brevityBonus -
    lenPenalty +
    // punchy sentences that end in a period rather than trailing off
    (/[.!?]$/.test(segment.text.trim()) ? 0.05 : 0);
  return clamp(raw, 0, 1);
}

export function scoreSentences(transcript: Transcript): SentenceInfo[] {
  return transcript.segments.map((seg) => {
    const tokens = seg.text.split(/\s+/).map(normalize).filter(Boolean);
    return {
      id: `sent_${seg.id}`,
      segmentId: seg.id,
      strength: strengthOf(seg, tokens),
      sentiment: sentimentOf(tokens),
    };
  });
}

/** Average RMS energy (dB) over a segment window, normalised to 0..1. */
function energyAt(curve: Loudness['energyCurve'], start: number, end: number): number {
  const inWindow = curve.filter((p) => p.t >= start && p.t <= end);
  if (inWindow.length === 0) return 0.5;
  const avgDb = inWindow.reduce((sum, p) => sum + p.rms, 0) / inWindow.length;
  // Map -60dB..0dB -> 0..1
  return clamp((avgDb + 60) / 60, 0, 1);
}

/**
 * Detect editorial "moments" the director reasons about. These are anchors, not
 * decisions — the director decides which to act on (ARCHITECTURE.md §9).
 */
export function detectMoments(
  transcript: Transcript,
  sentences: SentenceInfo[],
  loudness: Loudness,
): Moment[] {
  const moments: Moment[] = [];
  let idx = 0;
  const segById = new Map(transcript.segments.map((s) => [s.id, s]));
  const push = (t: number, kind: Moment['kind'], score: number, wordId?: string, note?: string) => {
    moments.push({ id: `m_${idx++}`, t, kind, score: clamp(score, 0, 1), wordId, note });
  };

  // Hook: the opening — score by how strongly it starts.
  const firstSeg = transcript.segments[0];
  if (firstSeg) {
    const lower = firstSeg.text.toLowerCase();
    const starterHit = HOOK_STARTERS.some((h) => lower.includes(h));
    const firstSent = sentences.find((s) => s.segmentId === firstSeg.id);
    const hookScore = clamp((firstSent?.strength ?? 0.4) + (starterHit ? 0.3 : 0), 0, 1);
    push(firstSeg.start, 'hook', hookScore, firstSeg.wordIds[0], 'opening line');
  }

  for (const sent of sentences) {
    const seg = segById.get(sent.segmentId);
    if (!seg) continue;
    const lower = seg.text.toLowerCase();
    const energy = energyAt(loudness.energyCurve, seg.start, seg.end);

    if (CTA_PHRASES.some((p) => lower.includes(p))) {
      push(seg.start, 'cta', 0.9, seg.wordIds[0], 'call to action');
    }
    const strongScore = sent.strength * 0.7 + energy * 0.3;
    if (strongScore > 0.62 && seg !== firstSeg) {
      push(seg.start, 'strong', strongScore, seg.wordIds[0], 'high-impact line');
    }
    if (sent.strength < 0.3 && energy < 0.4) {
      push(seg.start, 'weak', 1 - sent.strength, seg.wordIds[0], 'low-impact line');
    }
  }

  return moments;
}

export function computeHookScore(moments: Moment[]): number {
  return moments.find((m) => m.kind === 'hook')?.score ?? 0.4;
}

export function computeWordsPerMinute(transcript: Transcript): number {
  if (transcript.durationSec <= 0) return 0;
  return (transcript.words.length / transcript.durationSec) * 60;
}
