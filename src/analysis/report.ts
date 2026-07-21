import { stageLogger } from '../utils/logger.js';
import { AnalysisReportSchema, type AnalysisReport } from '../schema/analysis.js';
import type { Transcript } from '../schema/transcript.js';
import { analyzeAudio, type AudioAnalysisOptions } from './audio.js';
import { detectFaces } from './video.js';
import {
  computeHookScore,
  computeWordsPerMinute,
  detectFillers,
  detectMoments,
  detectRepetitions,
  scoreSentences,
} from './text.js';

const log = stageLogger('analysis');

export interface AnalyzeInput {
  transcript: Transcript;
  /** 16k mono ASR wav (also fine for silence/energy measurement). */
  asrWavPath: string;
  audioOptions?: AudioAnalysisOptions;
  /** Source video path — required only when `detectFaces` is enabled. */
  videoPath?: string;
  /** Run OpenCV face detection (for auto-reframe). Capability-gated; safe if unavailable. */
  detectFaces?: boolean;
  signal?: AbortSignal;
}

/**
 * Assemble the full Signals bag from a transcript + audio. This is the sole input
 * (with config) that the director turns into an Edit Plan.
 */
export async function analyze(input: AnalyzeInput): Promise<AnalysisReport> {
  const { transcript, asrWavPath } = input;

  const audio = await analyzeAudio(asrWavPath, input.audioOptions);
  const fillers = detectFillers(transcript);
  const repetitions = detectRepetitions(transcript);
  const sentences = scoreSentences(transcript);
  const moments = detectMoments(transcript, sentences, audio.loudness);

  const faces =
    input.detectFaces && input.videoPath
      ? await detectFaces(input.videoPath, { signal: input.signal })
      : [];

  const report: AnalysisReport = {
    durationSec: transcript.durationSec,
    silences: audio.silences,
    loudness: audio.loudness,
    fillers,
    repetitions,
    sentences,
    moments,
    scenes: [], // video scene detection is optional (M8+), empty for now
    faces,
    hookScore: computeHookScore(moments),
    wordsPerMinute: computeWordsPerMinute(transcript),
  };

  log.info(
    {
      silences: report.silences.length,
      fillers: report.fillers.length,
      moments: report.moments.length,
      hookScore: report.hookScore.toFixed(2),
      wpm: Math.round(report.wordsPerMinute),
    },
    'analysis complete',
  );

  return AnalysisReportSchema.parse(report);
}
