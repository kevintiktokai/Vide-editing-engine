import { execa } from 'execa';
import { resolveFfmpegPath, resolveFfprobePath } from './binaries.js';

export interface Capability {
  name: string;
  available: boolean;
  detail: string;
}

export interface CapabilityReport {
  capabilities: Capability[];
  /** Hardware-accelerated H.264 encoders detected in ffmpeg (empty = software only). */
  hwEncoders: string[];
}

async function versionLine(bin: string, arg = '-version'): Promise<string | null> {
  try {
    const res = await execa(bin, [arg], { reject: false, timeout: 8000 });
    if (res.exitCode !== 0) return null;
    return res.stdout.split('\n')[0]?.trim() ?? null;
  } catch {
    return null;
  }
}

async function detectHwEncoders(ffmpeg: string): Promise<string[]> {
  try {
    const res = await execa(ffmpeg, ['-hide_banner', '-encoders'], { reject: false, timeout: 8000 });
    const candidates = ['h264_nvenc', 'h264_vaapi', 'h264_qsv', 'h264_videotoolbox', 'h264_amf'];
    return candidates.filter((enc) => res.stdout.includes(enc));
  } catch {
    return [];
  }
}

async function detectOpenCV(): Promise<Capability> {
  try {
    const res = await execa('python3', ['-c', 'import cv2, sys; sys.stdout.write(cv2.__version__)'], {
      reject: false,
      timeout: 10_000,
    });
    if (res.exitCode === 0) return { name: 'opencv', available: true, detail: `v${res.stdout.trim()}` };
    return { name: 'opencv', available: false, detail: 'not importable (pip install opencv-python-headless) — needed for face auto-reframe' };
  } catch {
    return { name: 'opencv', available: false, detail: 'python3 not found' };
  }
}

async function detectFasterWhisper(): Promise<Capability> {
  try {
    const res = await execa(
      'python3',
      ['-c', 'import faster_whisper, sys; sys.stdout.write(faster_whisper.__version__)'],
      { reject: false, timeout: 10_000 },
    );
    if (res.exitCode === 0) {
      return { name: 'faster-whisper', available: true, detail: `v${res.stdout.trim()}` };
    }
    return {
      name: 'faster-whisper',
      available: false,
      detail: 'python3 present but faster-whisper not importable (pip install faster-whisper)',
    };
  } catch {
    return { name: 'faster-whisper', available: false, detail: 'python3 not found' };
  }
}

/** Probe the host for everything the pipeline may need. Powers `vide doctor`. */
export async function probeCapabilities(): Promise<CapabilityReport> {
  const ffmpegPath = resolveFfmpegPath();
  const ffprobePath = resolveFfprobePath();

  const [ffmpegVer, ffprobeVer, pythonVer, whisper, opencv] = await Promise.all([
    ffmpegPath ? versionLine(ffmpegPath) : Promise.resolve(null),
    ffprobePath ? versionLine(ffprobePath) : Promise.resolve(null),
    versionLine('python3', '--version'),
    detectFasterWhisper(),
    detectOpenCV(),
  ]);

  const hwEncoders = ffmpegPath ? await detectHwEncoders(ffmpegPath) : [];

  const capabilities: Capability[] = [
    {
      name: 'ffmpeg',
      available: Boolean(ffmpegVer),
      detail: ffmpegVer ?? 'not found',
    },
    {
      name: 'ffprobe',
      available: Boolean(ffprobeVer),
      detail: ffprobeVer ?? 'not found',
    },
    {
      name: 'python3',
      available: Boolean(pythonVer),
      detail: pythonVer ?? 'not found (needed for the Whisper sidecar)',
    },
    whisper,
    opencv,
    {
      name: 'hw-encode',
      available: hwEncoders.length > 0,
      detail: hwEncoders.length ? hwEncoders.join(', ') : 'software x264 only',
    },
    {
      name: 'openrouter-key',
      available: Boolean(process.env.OPENROUTER_API_KEY),
      detail: process.env.OPENROUTER_API_KEY
        ? 'OPENROUTER_API_KEY set'
        : 'unset (rule-based director still works offline)',
    },
  ];

  return { capabilities, hwEncoders };
}
