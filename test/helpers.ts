import { MockTranscriber } from '../src/analysis/transcribe/mock.js';
import { AnalysisReportSchema, type AnalysisReport } from '../src/schema/analysis.js';
import { MediaProbeSchema, type MediaProbe } from '../src/schema/media.js';
import type { Transcript } from '../src/schema/transcript.js';

export async function fixtureTranscript(script?: string): Promise<Transcript> {
  return new MockTranscriber(script).transcribe('unused.wav', {
    config: { model: 'base', computeType: 'int8', language: null },
  });
}

export function fixtureProbe(overrides: Partial<MediaProbe> = {}): MediaProbe {
  return MediaProbeSchema.parse({
    path: '/tmp/in.mp4',
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 10,
    vcodec: 'h264',
    acodec: 'aac',
    hasAudio: true,
    audioChannels: 2,
    audioSampleRate: 48000,
    rotation: 0,
    bitRate: 4_000_000,
    ...overrides,
  });
}

export function fixtureReport(transcript: Transcript, overrides: Partial<AnalysisReport> = {}): AnalysisReport {
  return AnalysisReportSchema.parse({
    durationSec: transcript.durationSec,
    silences: [{ id: 's_0', start: 1.0, end: 1.6 }],
    loudness: { integratedLUFS: -18, truePeakDb: -2, loudnessRange: 7, energyCurve: [] },
    fillers: [],
    repetitions: [],
    sentences: [],
    moments: [
      { id: 'm_0', t: 0, kind: 'hook', score: 0.7 },
      { id: 'm_1', t: 2.5, kind: 'strong', score: 0.8 },
    ],
    scenes: [],
    hookScore: 0.7,
    wordsPerMinute: 140,
    ...overrides,
  });
}
