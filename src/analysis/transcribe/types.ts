import type { Transcript } from '../../schema/transcript.js';
import type { WhisperConfigSchema } from '../../schema/config.js';
import type { z } from 'zod';

export type WhisperConfig = z.infer<typeof WhisperConfigSchema>;

export interface TranscribeOptions {
  config: WhisperConfig;
  signal?: AbortSignal;
}

/**
 * The seam behind which any speech-to-text engine lives. The default is
 * Faster-Whisper via a Python sidecar; a whisper.cpp adapter or a mock can be
 * dropped in without the pipeline noticing (ARCHITECTURE.md §13).
 */
export interface Transcriber {
  readonly name: string;
  /** Whether this engine can actually run on this host right now. */
  isAvailable(): Promise<boolean>;
  transcribe(asrWavPath: string, options: TranscribeOptions): Promise<Transcript>;
}
