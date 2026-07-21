import { TranscriptSchema, type Transcript } from '../../schema/transcript.js';
import type { TranscribeOptions, Transcriber } from './types.js';

/**
 * Deterministic transcriber for tests and for running the pipeline with no Python
 * installed. Produces evenly-spaced word timings from a fixed script (or one given
 * via the constructor), so unit tests never touch a model.
 */
export class MockTranscriber implements Transcriber {
  readonly name = 'mock';
  private readonly script: string;
  private readonly wordDurationSec: number;

  constructor(script?: string, wordDurationSec = 0.4) {
    this.script =
      script ??
      'Here is the single most underrated growth tactic um that nobody talks about. ' +
        'You know most people quit right before the breakthrough. So today I will show you exactly ' +
        'how to fix that. Follow for more.';
    this.wordDurationSec = wordDurationSec;
  }

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async transcribe(_asrWavPath: string, _options: TranscribeOptions): Promise<Transcript> {
    const tokens = this.script.split(/\s+/).filter(Boolean);
    const words: Transcript['words'] = [];
    let t = 0;
    tokens.forEach((tok, i) => {
      const start = t;
      const end = t + this.wordDurationSec;
      words.push({ id: `w_${i}`, text: tok, start, end, confidence: 0.99 });
      t = end + 0.05;
    });

    // Split into pseudo-sentences on end punctuation.
    const segments: Transcript['segments'] = [];
    let segStartIdx = 0;
    let segIdx = 0;
    words.forEach((w, i) => {
      if (/[.!?]$/.test(w.text) || i === words.length - 1) {
        const slice = words.slice(segStartIdx, i + 1);
        const first = slice[0];
        const last = slice[slice.length - 1];
        if (first && last) {
          segments.push({
            id: `seg_${segIdx++}`,
            text: slice.map((s) => s.text).join(' '),
            start: first.start,
            end: last.end,
            wordIds: slice.map((s) => s.id),
          });
        }
        segStartIdx = i + 1;
      }
    });

    return TranscriptSchema.parse({
      language: 'en',
      durationSec: t,
      words,
      segments,
      engine: 'mock',
    });
  }
}
