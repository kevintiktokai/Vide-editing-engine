import pc from 'picocolors';
import { isVideError } from '../utils/errors.js';
import type { FfmpegProgress } from '../utils/ffmpeg.js';

export const ui = {
  info: (msg: string) => console.error(`${pc.cyan('›')} ${msg}`),
  ok: (msg: string) => console.error(`${pc.green('✓')} ${msg}`),
  warn: (msg: string) => console.error(`${pc.yellow('!')} ${msg}`),
  step: (msg: string) => console.error(pc.dim(`  ${msg}`)),
  title: (msg: string) => console.error(pc.bold(msg)),
};

/** A single rewriting progress line for ffmpeg renders. */
export function makeProgressPrinter(label: string): (p: FfmpegProgress) => void {
  let last = 0;
  return (p: FfmpegProgress) => {
    const now = Date.now();
    if (now - last < 120) return; // throttle redraws
    last = now;
    const pct = p.fraction !== undefined ? `${Math.round(p.fraction * 100)}%` : `${p.outTimeSec.toFixed(1)}s`;
    const speed = p.speed ? ` ${p.speed.toFixed(1)}x` : '';
    if (process.stderr.isTTY) {
      process.stderr.write(`\r${pc.dim(`  ${label}`)} ${pc.cyan(pct)}${pc.dim(speed)}   `);
    }
  };
}

export function endProgress(): void {
  if (process.stderr.isTTY) process.stderr.write('\n');
}

/** Print a VideError (with code + hint) or any error, and return an exit code. */
export function reportError(err: unknown): number {
  endProgress();
  if (isVideError(err)) {
    console.error(`${pc.red(`✗ [${err.code}]`)} ${err.message}`);
    if (err.hint) console.error(pc.dim(err.hint.split('\n').map((l) => `  ${l}`).join('\n')));
    return 1;
  }
  console.error(`${pc.red('✗')} ${err instanceof Error ? err.message : String(err)}`);
  return 1;
}
