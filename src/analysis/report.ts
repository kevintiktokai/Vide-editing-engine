import { stageLogger } from '../utils/logger.js';
import { AnalysisReportSchema, type AnalysisReport } from '../schema/analysis.js';
import type { Transcript } from '../schema/transcript.js';
import { analyzeAudio, type AudioAnalysisOptions } from './audio.js';
import { detectFaces } from './video.js';
import { detectShots } from './shots.js';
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
  /** Source pixel dimensions — required for camera/screen shot detection. */
  videoSize?: { width: number; height: number };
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

  // Camera vs screen-recording segmentation: ffmpeg-only, so it always runs when we
  // have the video. It is what lets the director scope the grade to real footage.
  const shots =
    input.videoPath && input.videoSize
      ? await detectShots(input.videoPath, {
          ...input.videoSize,
          durationSec: transcript.durationSec,
          signal: input.signal,
        })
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
    shots,
    faces,
    hookScore: computeHookScore(moments),
    wordsPerMinute: computeWordsPerMinute(transcript),
  };

  log.info(
    {
      silences: report.silences.length,
      fillers: report.fillers.length,
      moments: report.moments.length,
      shots: report.shots.map((sh) => sh.kind).join('/') || 'none',
      hookScore: report.hookScore.toFixed(2),
      wpm: Math.round(report.wordsPerMinute),
    },
    'analysis complete',
  );

  return AnalysisReportSchema.parse(report);
}
