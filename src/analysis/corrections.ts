import { stageLogger } from '../utils/logger.js';
import { TranscriptSchema, type Transcript, type TranscriptWord } from '../schema/transcript.js';

const log = stageLogger('corrections');

/**
 * Apply user-supplied phrase corrections to a transcript (ASR mishears of product
 * names, jargon, profanity false-positives). Matching is case- and punctuation-
 * insensitive and phrase-aware: a multi-word wrong phrase can be replaced by any
 * number of words, with the matched span's timing redistributed across the new
 * words proportional to their length. Segments are rebuilt from the corrected words
 * so captions, the director, and metadata all see the corrected text.
 */
export function applyCorrections(
  transcript: Transcript,
  corrections: Record<string, string>,
): Transcript {
  const entries = Object.entries(corrections).filter(([k, v]) => k.trim() && v.trim());
  if (entries.length === 0) return transcript;

  let words: TranscriptWord[] = [...transcript.words];
  let applied = 0;

  for (const [wrong, right] of entries) {
    const findTokens = wrong.split(/\s+/).map(normalize).filter(Boolean);
    if (findTokens.length === 0) continue;
    const replacementTokens = right.trim().split(/\s+/);

    let i = 0;
    while (i <= words.length - findTokens.length) {
      const window = words.slice(i, i + findTokens.length);
      const matches = window.every((w, k) => normalize(w.text) === findTokens[k]);
      if (!matches) {
        i++;
        continue;
      }
      const spanStart = window[0]!.start;
      const spanEnd = window[window.length - 1]!.end;
      const confidence = Math.min(...window.map((w) => w.confidence ?? 1));
      const newWords = distributeTiming(replacementTokens, spanStart, spanEnd, confidence);
      words.splice(i, findTokens.length, ...newWords);
      applied++;
      i += newWords.length;
    }
  }

  if (applied === 0) {
    log.warn('corrections supplied but no phrases matched the transcript');
    return transcript;
  }

  // Re-stamp ids and rebuild segments from the original segment time boundaries.
  words = words.map((w, idx) => ({ ...w, id: `w_${idx}` }));
  const segments = transcript.segments.map((seg) => {
    const segWords = words.filter((w) => w.end > seg.start && w.start < seg.end);
    return {
      ...seg,
      text: segWords.map((w) => w.text).join(' '),
      wordIds: segWords.map((w) => w.id),
    };
  });

  log.info({ applied }, 'transcript corrections applied');
  return TranscriptSchema.parse({ ...transcript, words, segments });
}

/** Split a time span across new tokens proportional to token length. */
function distributeTiming(
  tokens: string[],
  start: number,
  end: number,
  confidence: number,
): TranscriptWord[] {
  const total = Math.max(1e-6, end - start);
  const weights = tokens.map((t) => Math.max(1, t.length));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const out: TranscriptWord[] = [];
  let t = start;
  tokens.forEach((tok, i) => {
    const dur = (weights[i]! / weightSum) * total;
    out.push({ id: 'w_tmp', text: tok, start: t, end: Math.min(end, t + dur), confidence });
    t += dur;
  });
  return out;
}

const normalize = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
