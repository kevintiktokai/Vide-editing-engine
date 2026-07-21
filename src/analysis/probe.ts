import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { runFfprobe } from '../utils/ffmpeg.js';
import { VideError } from '../utils/errors.js';
import { MediaProbeSchema, type MediaProbe } from '../schema/media.js';

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  channels?: number;
  sample_rate?: string;
  duration?: string;
  bit_rate?: string;
  tags?: Record<string, string>;
  side_data_list?: Array<{ rotation?: number }>;
}

interface FfprobeResult {
  streams?: FfprobeStream[];
  format?: { duration?: string; bit_rate?: string };
}

/** Evaluate ffprobe's "num/den" rational frame rate into a decimal fps. */
function parseRational(value: string | undefined): number {
  if (!value) return 0;
  const [num, den] = value.split('/');
  const n = Number(num);
  const d = Number(den);
  if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) return 0;
  return n / d;
}

function parseRotation(stream: FfprobeStream): number {
  const sideRot = stream.side_data_list?.find((s) => typeof s.rotation === 'number')?.rotation;
  if (typeof sideRot === 'number') return ((Math.round(sideRot) % 360) + 360) % 360;
  const tagRot = stream.tags?.rotate;
  if (tagRot) return ((Math.round(Number(tagRot)) % 360) + 360) % 360;
  return 0;
}

/** Probe a media file into the typed `MediaProbe` contract everything trusts. */
export async function probeMedia(inputPath: string): Promise<MediaProbe> {
  const abs = resolve(inputPath);
  if (!existsSync(abs)) {
    throw new VideError('E_INPUT_NOT_FOUND', `Input file not found: ${inputPath}`);
  }

  const raw = (await runFfprobe([
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    abs,
  ])) as FfprobeResult;

  const video = raw.streams?.find((s) => s.codec_type === 'video');
  const audio = raw.streams?.find((s) => s.codec_type === 'audio');
  if (!video) {
    throw new VideError('E_PROBE_FAILED', 'No video stream found in input', { detail: raw });
  }

  const fps = parseRational(video.avg_frame_rate) || parseRational(video.r_frame_rate) || 30;
  const durationSec =
    Number(raw.format?.duration ?? video.duration ?? audio?.duration ?? 0) || 0;

  const probe: MediaProbe = {
    path: abs,
    width: video.width ?? 0,
    height: video.height ?? 0,
    fps,
    durationSec,
    vcodec: video.codec_name ?? 'unknown',
    acodec: audio?.codec_name ?? null,
    hasAudio: Boolean(audio),
    audioChannels: audio?.channels ?? 0,
    audioSampleRate: audio?.sample_rate ? Number(audio.sample_rate) : 0,
    rotation: parseRotation(video),
    bitRate: raw.format?.bit_rate ? Number(raw.format.bit_rate) : null,
  };

  return MediaProbeSchema.parse(probe);
}
