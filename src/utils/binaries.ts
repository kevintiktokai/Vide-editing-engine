import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';

/**
 * Resolve the ffmpeg/ffprobe binaries. Preference order (ARCHITECTURE.md §13):
 *   1. explicit env override (VIDE_FFMPEG / VIDE_FFPROBE)
 *   2. a working system binary on PATH  (unlocks hardware accel + full filters)
 *   3. the bundled ffmpeg-static / ffprobe-static fallback (guarantees it runs)
 */

let ffmpegPathCache: string | null | undefined;
let ffprobePathCache: string | null | undefined;

function worksOnPath(bin: string): boolean {
  try {
    const res = spawnSync(bin, ['-version'], { stdio: 'ignore', timeout: 5000 });
    return res.status === 0;
  } catch {
    return false;
  }
}

export function resolveFfmpegPath(): string | null {
  if (ffmpegPathCache !== undefined) return ffmpegPathCache;
  const override = process.env.VIDE_FFMPEG;
  if (override && existsSync(override)) return (ffmpegPathCache = override);
  if (worksOnPath('ffmpeg')) return (ffmpegPathCache = 'ffmpeg');
  ffmpegPathCache = ffmpegStatic ?? null;
  return ffmpegPathCache;
}

export function resolveFfprobePath(): string | null {
  if (ffprobePathCache !== undefined) return ffprobePathCache;
  const override = process.env.VIDE_FFPROBE;
  if (override && existsSync(override)) return (ffprobePathCache = override);
  if (worksOnPath('ffprobe')) return (ffprobePathCache = 'ffprobe');
  ffprobePathCache = ffprobeStatic?.path ?? null;
  return ffprobePathCache;
}

/** Throwing accessors for stages that cannot proceed without the binary. */
export function requireFfmpeg(): string {
  const p = resolveFfmpegPath();
  if (!p) throwMissing('ffmpeg');
  return p;
}

export function requireFfprobe(): string {
  const p = resolveFfprobePath();
  if (!p) throwMissing('ffprobe');
  return p;
}

function throwMissing(bin: string): never {
  // Imported lazily to avoid a cycle with errors -> nothing, but keep it simple:
  throw new Error(
    `${bin} not found. Install it (e.g. \`apt install ffmpeg\` / \`brew install ffmpeg\`) ` +
      `or rely on the bundled ffmpeg-static binary (reinstall deps).`,
  );
}
