import { stageLogger } from '../../utils/logger.js';
import { FasterWhisperTranscriber } from './whisper.js';
import { MockTranscriber } from './mock.js';
import type { Transcriber } from './types.js';

const log = stageLogger('transcribe');

export * from './types.js';
export { FasterWhisperTranscriber, normalizeSidecarOutput } from './whisper.js';
export { MockTranscriber } from './mock.js';

export type TranscriberKind = 'auto' | 'faster-whisper' | 'mock';

/**
 * Pick a transcriber. `auto` prefers Faster-Whisper and falls back to the mock
 * (with a loud warning) so the pipeline still runs end-to-end on a host without
 * Python/whisper — invaluable for CI and demos.
 */
export async function selectTranscriber(kind: TranscriberKind = 'auto'): Promise<Transcriber> {
  if (kind === 'mock') return new MockTranscriber();
  if (kind === 'faster-whisper') return new FasterWhisperTranscriber();

  const whisper = new FasterWhisperTranscriber();
  if (await whisper.isAvailable()) return whisper;

  log.warn(
    'faster-whisper not available — falling back to the MOCK transcriber. ' +
      'Install it (pip install faster-whisper) for real captions.',
  );
  return new MockTranscriber();
}

export type { Transcriber };
