import { execa } from 'execa';
import { requireFfmpeg, requireFfprobe } from './binaries.js';
import { VideError } from './errors.js';
import { stageLogger } from './logger.js';

const log = stageLogger('ffmpeg');

export interface FfmpegProgress {
  /** Output time reached, in seconds. */
  outTimeSec: number;
  /** 0..1 if a total duration was supplied, else undefined. */
  fraction?: number;
  /** Encoding speed multiple (e.g. 2.3 = 2.3x realtime). */
  speed?: number;
  frame?: number;
  fps?: number;
}

export interface RunFfmpegOptions {
  /** Total input duration (s) so progress can be reported as a fraction. */
  totalDurationSec?: number;
  onProgress?: (p: FfmpegProgress) => void;
  signal?: AbortSignal;
  /** Extra label for logs. */
  label?: string;
}

/**
 * Run ffmpeg with a set of pre-built args. We always inject sane defaults
 * (`-hide_banner -nostdin -y`) and stream `-progress` from stdout so callers can
 * render a progress bar without scraping the human-readable stderr log.
 */
export async function runFfmpeg(args: string[], options: RunFfmpegOptions = {}): Promise<void> {
  const bin = requireFfmpeg();
  const fullArgs = [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-loglevel',
    'error',
    '-progress',
    'pipe:1',
    '-nostats',
    ...args,
  ];

  log.debug({ label: options.label, args: fullArgs.join(' ') }, 'spawn ffmpeg');

  const subprocess = execa(bin, fullArgs, {
    stdout: 'pipe',
    stderr: 'pipe',
    cancelSignal: options.signal,
    reject: false,
  });

  let progressBuf = '';
  subprocess.stdout?.on('data', (chunk: Buffer) => {
    progressBuf += chunk.toString('utf8');
    const lines = progressBuf.split('\n');
    progressBuf = lines.pop() ?? '';
    const progress = parseProgressBlock(lines, options.totalDurationSec);
    if (progress && options.onProgress) options.onProgress(progress);
  });

  const stderrChunks: string[] = [];
  subprocess.stderr?.on('data', (chunk: Buffer) => {
    stderrChunks.push(chunk.toString('utf8'));
    if (stderrChunks.length > 200) stderrChunks.shift();
  });

  const result = await subprocess;
  if (result.exitCode !== 0) {
    const stderrTail = stderrChunks.join('').split('\n').slice(-25).join('\n').trim();
    throw new VideError('E_FFMPEG', `ffmpeg exited with code ${result.exitCode}`, {
      detail: { args: fullArgs, stderr: stderrTail },
      hint: stderrTail || 'Run with VIDE_LOG_LEVEL=debug to see the full ffmpeg command.',
    });
  }
}

function parseProgressBlock(lines: string[], totalDurationSec?: number): FfmpegProgress | null {
  let outTimeSec: number | undefined;
  let speed: number | undefined;
  let frame: number | undefined;
  let fps: number | undefined;
  let sawProgressKey = false;

  for (const raw of lines) {
    const line = raw.trim();
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq);
    const val = line.slice(eq + 1);
    switch (key) {
      case 'out_time_us':
        outTimeSec = Number(val) / 1_000_000;
        break;
      case 'out_time_ms': // older ffmpeg emits microseconds under this key name
        if (outTimeSec === undefined) outTimeSec = Number(val) / 1_000_000;
        break;
      case 'speed':
        speed = parseFloat(val);
        break;
      case 'frame':
        frame = Number(val);
        break;
      case 'fps':
        fps = parseFloat(val);
        break;
      case 'progress':
        sawProgressKey = true;
        break;
    }
  }

  if (outTimeSec === undefined || !sawProgressKey) return null;
  const fraction =
    totalDurationSec && totalDurationSec > 0
      ? Math.min(1, outTimeSec / totalDurationSec)
      : undefined;
  return { outTimeSec, fraction, speed, frame, fps };
}

/**
 * Run ffmpeg purely to capture its stderr diagnostics (silencedetect, loudnorm,
 * astats all report via stderr at info level). Not for encoding — no `-y`/progress.
 */
export async function runFfmpegCapture(
  args: string[],
  loglevel = 'info',
): Promise<{ stdout: string; stderr: string }> {
  const bin = requireFfmpeg();
  const result = await execa(bin, ['-hide_banner', '-nostdin', '-loglevel', loglevel, ...args], {
    reject: false,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.exitCode !== 0) {
    throw new VideError('E_FFMPEG', `ffmpeg (capture) exited with code ${result.exitCode}`, {
      detail: { args, stderr: result.stderr?.split('\n').slice(-20).join('\n') },
    });
  }
  return { stdout: result.stdout, stderr: result.stderr };
}

/** Run ffprobe and return parsed JSON. */
export async function runFfprobe(args: string[]): Promise<unknown> {
  const bin = requireFfprobe();
  const result = await execa(bin, ['-hide_banner', ...args], { reject: false });
  if (result.exitCode !== 0) {
    throw new VideError('E_PROBE_FAILED', `ffprobe exited with code ${result.exitCode}`, {
      detail: { stderr: result.stderr },
    });
  }
  try {
    return JSON.parse(result.stdout);
  } catch (cause) {
    throw new VideError('E_PROBE_FAILED', 'ffprobe returned non-JSON output', { cause });
  }
}
