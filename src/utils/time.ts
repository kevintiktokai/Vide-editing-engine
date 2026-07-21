/**
 * Centralised time<->frame math. This is the ONLY place in the codebase that
 * converts seconds to frames, so rounding behaviour lives in exactly one spot
 * (see ARCHITECTURE.md §5: "no module does its own time*fps rounding").
 */

/** Seconds (float) -> integer frame index at a given fps. Rounds to nearest. */
export function secToFrame(seconds: number, fps: number): number {
  return Math.round(seconds * fps);
}

/** Integer frame index -> seconds at a given fps. */
export function frameToSec(frame: number, fps: number): number {
  return frame / fps;
}

/** Snap a time to the nearest frame boundary (avoids sub-frame cut seams). */
export function snapToFrame(seconds: number, fps: number): number {
  return secToFrame(seconds, fps) / fps;
}

/** Clamp a value into [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Format seconds as ffmpeg-friendly HH:MM:SS.mmm. */
export function formatTimestamp(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const ss = s.toFixed(3).padStart(6, '0');
  return `${hh}:${mm}:${ss}`;
}

/** Human duration, e.g. "1m 04s" or "820ms". */
export function humanDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const totalSec = ms / 1000;
  if (totalSec < 60) return `${totalSec.toFixed(1)}s`;
  const m = Math.floor(totalSec / 60);
  const s = Math.round(totalSec % 60);
  return `${m}m ${String(s).padStart(2, '0')}s`;
}
