import { runFfmpeg } from '../utils/ffmpeg.js';
import { stageLogger } from '../utils/logger.js';

const log = stageLogger('audio-extract');

export interface ExtractedAudio {
  /** 16 kHz mono WAV — what Faster-Whisper wants. */
  asrWav: string;
  /** 48 kHz stereo WAV — the master used for mixing/normalisation. */
  mixWav: string;
}

/**
 * Extract two audio renditions from the source: a lightweight 16k mono track for
 * speech-to-text, and a full-quality 48k track for the final mix.
 */
export async function extractAudio(
  inputPath: string,
  outDir: (name: string) => string,
): Promise<ExtractedAudio> {
  const asrWav = outDir('audio.asr.wav');
  const mixWav = outDir('audio.mix.wav');

  await runFfmpeg(['-i', inputPath, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', asrWav], {
    label: 'extract-asr',
  });
  await runFfmpeg(['-i', inputPath, '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', mixWav], {
    label: 'extract-mix',
  });

  log.debug({ asrWav, mixWav }, 'extracted audio renditions');
  return { asrWav, mixWav };
}
