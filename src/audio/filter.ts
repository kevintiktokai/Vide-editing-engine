import type { AudioTreatment } from '../schema/editPlan.js';

/**
 * Build the ffmpeg audio filter chain for the master voice track: optional
 * denoise -> loudness normalisation (EBU R128) -> true-peak limiter.
 * (Music bed + sidechain ducking is layered separately in the mixer — M8.)
 */
export function buildAudioFilters(audio: AudioTreatment): string[] {
  const filters: string[] = [];

  if (audio.denoise) {
    // Gentle FFT denoise; safe default for talking-head room tone.
    filters.push('afftdn=nf=-25');
  }

  // Single-pass loudnorm to the platform target.
  filters.push(`loudnorm=I=${audio.normalizeLUFS}:TP=${audio.limiterTruePeakDb}:LRA=11`);

  // Brickwall limiter as a safety net after normalisation.
  filters.push(`alimiter=limit=${dbToLinear(audio.limiterTruePeakDb)}`);

  return filters;
}

function dbToLinear(db: number): string {
  const linear = Math.pow(10, db / 20);
  return Number(linear.toFixed(4)).toString();
}
