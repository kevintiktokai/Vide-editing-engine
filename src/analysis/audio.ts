import { runFfmpegCapture } from '../utils/ffmpeg.js';
import { stageLogger } from '../utils/logger.js';
import type { Loudness, SilenceRegion } from '../schema/analysis.js';

const log = stageLogger('analysis-audio');

export interface AudioAnalysis {
  silences: SilenceRegion[];
  loudness: Loudness;
}

export interface AudioAnalysisOptions {
  /** Silence threshold in dB (below = silence). */
  silenceThresholdDb?: number;
  /** Minimum silence duration to report, seconds. */
  minSilenceSec?: number;
  /** Energy-curve window size in seconds. */
  energyWindowSec?: number;
}

/** Detect silence regions with ffmpeg's silencedetect filter. */
export async function detectSilences(
  wavPath: string,
  opts: AudioAnalysisOptions = {},
): Promise<SilenceRegion[]> {
  const threshold = opts.silenceThresholdDb ?? -30;
  const minDur = opts.minSilenceSec ?? 0.5;
  const { stderr } = await runFfmpegCapture([
    '-i',
    wavPath,
    '-af',
    `silencedetect=noise=${threshold}dB:d=${minDur}`,
    '-f',
    'null',
    '-',
  ]);

  const regions: SilenceRegion[] = [];
  let pendingStart: number | null = null;
  let idx = 0;
  for (const line of stderr.split('\n')) {
    const startMatch = line.match(/silence_start:\s*(-?[\d.]+)/);
    if (startMatch?.[1] !== undefined) {
      pendingStart = Math.max(0, Number(startMatch[1]));
      continue;
    }
    const endMatch = line.match(/silence_end:\s*(-?[\d.]+)/);
    if (endMatch?.[1] !== undefined && pendingStart !== null) {
      regions.push({ id: `s_${idx++}`, start: pendingStart, end: Number(endMatch[1]) });
      pendingStart = null;
    }
  }
  return regions;
}

/** Measure integrated loudness / true peak / range via loudnorm's JSON print. */
export async function measureLoudness(wavPath: string): Promise<Omit<Loudness, 'energyCurve'>> {
  const { stderr } = await runFfmpegCapture([
    '-i',
    wavPath,
    '-af',
    'loudnorm=I=-14:TP=-1:LRA=11:print_format=json',
    '-f',
    'null',
    '-',
  ]);

  // loudnorm prints a JSON object at the tail of stderr.
  const jsonStart = stderr.lastIndexOf('{');
  const jsonEnd = stderr.lastIndexOf('}');
  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd < jsonStart) {
    log.warn('could not parse loudnorm output; using neutral defaults');
    return { integratedLUFS: -23, truePeakDb: -3, loudnessRange: 7 };
  }
  try {
    const parsed = JSON.parse(stderr.slice(jsonStart, jsonEnd + 1)) as Record<string, string>;
    return {
      integratedLUFS: Number(parsed.input_i ?? -23),
      truePeakDb: Number(parsed.input_tp ?? -3),
      loudnessRange: Number(parsed.input_lra ?? 7),
    };
  } catch {
    return { integratedLUFS: -23, truePeakDb: -3, loudnessRange: 7 };
  }
}

/** Coarse RMS energy over fixed windows — the "energy level" the director reasons about. */
export async function measureEnergyCurve(
  wavPath: string,
  windowSec = 0.5,
): Promise<Loudness['energyCurve']> {
  const samples = Math.max(1, Math.round(16000 * windowSec)); // asr wav is 16k mono
  const { stderr } = await runFfmpegCapture([
    '-i',
    wavPath,
    '-af',
    `asetnsamples=n=${samples},astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level`,
    '-f',
    'null',
    '-',
  ]);

  const curve: Loudness['energyCurve'] = [];
  let currentT = 0;
  for (const line of stderr.split('\n')) {
    const timeMatch = line.match(/pts_time:([\d.]+)/);
    if (timeMatch?.[1] !== undefined) {
      currentT = Number(timeMatch[1]);
      continue;
    }
    const rmsMatch = line.match(/lavfi\.astats\.Overall\.RMS_level=(-?[\d.]+|-?inf)/);
    if (rmsMatch?.[1] !== undefined) {
      const raw = rmsMatch[1] === '-inf' ? -90 : Number(rmsMatch[1]);
      curve.push({ t: currentT, rms: raw });
    }
  }
  return curve;
}

/** Full audio analysis: silences + loudness + energy curve. */
export async function analyzeAudio(
  wavPath: string,
  opts: AudioAnalysisOptions = {},
): Promise<AudioAnalysis> {
  const [silences, loudnessBase, energyCurve] = await Promise.all([
    detectSilences(wavPath, opts),
    measureLoudness(wavPath),
    measureEnergyCurve(wavPath, opts.energyWindowSec ?? 0.5),
  ]);
  return { silences, loudness: { ...loudnessBase, energyCurve } };
}
