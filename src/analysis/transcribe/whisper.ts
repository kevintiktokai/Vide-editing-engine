import { execa } from 'execa';
import { VideError } from '../../utils/errors.js';
import { stageLogger } from '../../utils/logger.js';
import { packageFile } from '../../utils/paths.js';
import { TranscriptSchema, type Transcript } from '../../schema/transcript.js';
import type { TranscribeOptions, Transcriber } from './types.js';

const log = stageLogger('whisper');

interface SidecarWord {
  start: number;
  end: number;
  word: string;
  probability: number;
}
interface SidecarSegment {
  start: number;
  end: number;
  text: string;
  words: SidecarWord[];
}
interface SidecarOutput {
  language: string;
  duration: number;
  segments: SidecarSegment[];
}

/** Faster-Whisper via the Python sidecar (scripts/whisper_worker.py). */
export class FasterWhisperTranscriber implements Transcriber {
  readonly name = 'faster-whisper';
  private readonly python: string;

  constructor(python = process.env.VIDE_PYTHON ?? 'python3') {
    this.python = python;
  }

  async isAvailable(): Promise<boolean> {
    try {
      // Generous timeout: a cold import under system load can exceed 10s, and a
      // false negative here silently degrades a real edit (see selectTranscriber).
      const res = await execa(this.python, ['-c', 'import faster_whisper'], {
        reject: false,
        timeout: 30_000,
      });
      return res.exitCode === 0;
    } catch {
      return false;
    }
  }

  async transcribe(asrWavPath: string, options: TranscribeOptions): Promise<Transcript> {
    const script = packageFile('scripts', 'whisper_worker.py');
    const args = [
      script,
      '--audio',
      asrWavPath,
      '--model',
      options.config.model,
      '--compute',
      options.config.computeType,
    ];
    if (options.config.language) args.push('--language', options.config.language);

    log.info({ model: options.config.model }, 'transcribing with faster-whisper');
    const res = await execa(this.python, args, {
      reject: false,
      cancelSignal: options.signal,
      maxBuffer: 64 * 1024 * 1024,
    });

    if (res.exitCode !== 0) {
      throw new VideError('E_TRANSCRIBE_FAILED', 'Whisper sidecar failed', {
        detail: { exitCode: res.exitCode, stderr: res.stderr },
        hint:
          res.exitCode === 3
            ? 'Install the sidecar dependency: pip install faster-whisper'
            : res.stderr,
      });
    }

    let parsed: SidecarOutput;
    try {
      parsed = JSON.parse(res.stdout) as SidecarOutput;
    } catch (cause) {
      throw new VideError('E_TRANSCRIBE_FAILED', 'Whisper sidecar returned non-JSON', { cause });
    }

    return normalizeSidecarOutput(parsed);
  }
}

/** Flatten the sidecar's nested segments into our id-stamped Transcript contract. */
export function normalizeSidecarOutput(raw: SidecarOutput): Transcript {
  const words: Transcript['words'] = [];
  const segments: Transcript['segments'] = [];
  let wordIndex = 0;

  raw.segments.forEach((seg, segIdx) => {
    const wordIds: string[] = [];
    for (const w of seg.words) {
      const text = w.word.trim();
      if (!text) continue;
      const id = `w_${wordIndex++}`;
      wordIds.push(id);
      words.push({
        id,
        text,
        start: w.start,
        end: w.end,
        confidence: w.probability,
      });
    }
    segments.push({
      id: `seg_${segIdx}`,
      text: seg.text.trim(),
      start: seg.start,
      end: seg.end,
      wordIds,
    });
  });

  const duration = raw.duration || (words.length ? (words[words.length - 1]?.end ?? 0) : 0);

  return TranscriptSchema.parse({
    language: raw.language || 'en',
    durationSec: duration,
    words,
    segments,
    engine: 'faster-whisper',
  });
}
