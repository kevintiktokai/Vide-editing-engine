import { stageLogger } from '../../utils/logger.js';
import { VideError } from '../../utils/errors.js';
import { FasterWhisperTranscriber } from './whisper.js';
import { MockTranscriber } from './mock.js';
import type { Transcriber } from './types.js';

const log = stageLogger('transcribe');

export * from './types.js';
export { FasterWhisperTranscriber, normalizeSidecarOutput } from './whisper.js';
export { MockTranscriber } from './mock.js';

export type TranscriberKind = 'auto' | 'faster-whisper' | 'mock';

/**
 * Pick a transcriber. `auto` requires Faster-Whisper and FAILS HARD when it is
 * unavailable: silently degrading to the mock on a real edit produces a video
 * captioned with the wrong words, which is far worse than an actionable error.
 * The mock is strictly opt-in (`--mock`) for tests, CI, and demos.
 */
export async function selectTranscriber(kind: TranscriberKind = 'auto'): Promise<Transcriber> {
  if (kind === 'mock') return new MockTranscriber();
  if (kind === 'faster-whisper') return new FasterWhisperTranscriber();

  const whisper = new FasterWhisperTranscriber();
  // The availability probe can be flaky under load — retry before giving up.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (await whisper.isAvailable()) return whisper;
    log.warn({ attempt }, 'faster-whisper availability check failed; retrying');
  }

  throw new VideError('E_TRANSCRIBE_FAILED', 'Faster-Whisper is not available on this host', {
    hint:
      'Install it with `pip install faster-whisper` (needs python3), or pass --mock ' +
      'to run with a placeholder transcript for testing.',
  });
}

export type { Transcriber };
