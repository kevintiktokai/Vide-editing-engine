import type { AudioTreatment, Music } from '../schema/editPlan.js';

export interface MusicSource {
  inputIndex: number;
  music: Music;
}
export interface SfxSource {
  inputIndex: number;
  at: number;
  gainDb: number;
}
export interface MixSources {
  music: MusicSource | null;
  sfx: SfxSource[];
}

export interface AudioMixResult {
  statements: string[];
  outLabel: string; // e.g. "[aout]"
}

const fmt = (n: number): string => Number(n.toFixed(3)).toString();
const dbToLinear = (db: number): string => fmt(Math.pow(10, db / 20));

/**
 * Build the master audio graph: voice (denoise -> loudnorm) mixed with an optional
 * ducked music bed (sidechaincompress keyed on the voice) and any timed SFX, then
 * a final true-peak limiter. When there's no music/SFX it collapses to the plain
 * voice chain (denoise -> loudnorm -> limiter).
 */
export function buildAudioMix(
  voiceLabel: string,
  audio: AudioTreatment,
  sources: MixSources,
  outputDurationSec: number,
): AudioMixResult {
  const statements: string[] = [];
  const hasExtras = Boolean(sources.music) || sources.sfx.length > 0;

  const voiceChain: string[] = [];
  if (audio.denoise) voiceChain.push('afftdn=nf=-25');
  voiceChain.push(`loudnorm=I=${audio.normalizeLUFS}:TP=${audio.limiterTruePeakDb}:LRA=11`);

  if (!hasExtras) {
    voiceChain.push(`alimiter=limit=${dbToLinear(audio.limiterTruePeakDb)}`);
    statements.push(`[${voiceLabel}]${voiceChain.join(',')}[aout]`);
    return { statements, outLabel: '[aout]' };
  }

  // Voice, possibly split so a copy keys the sidechain ducker.
  const duck = sources.music?.music.duck.enabled ?? false;
  if (duck) {
    statements.push(`[${voiceLabel}]${voiceChain.join(',')},asplit=2[vmain][vkey]`);
  } else {
    statements.push(`[${voiceLabel}]${voiceChain.join(',')}[vmain]`);
  }

  const mixLabels: string[] = ['[vmain]'];

  // Music bed: trim to duration, gain, fade in/out, optional duck.
  if (sources.music) {
    const { inputIndex, music } = sources.music;
    const fadeOutStart = Math.max(0, outputDurationSec - music.fadeOutSec);
    statements.push(
      `[${inputIndex}:a]atrim=0:${fmt(outputDurationSec)},asetpts=PTS-STARTPTS,` +
        `volume=${dbToLinear(music.gainDb)},` +
        `afade=t=in:st=0:d=${fmt(music.fadeInSec)},` +
        `afade=t=out:st=${fmt(fadeOutStart)}:d=${fmt(music.fadeOutSec)}[musicv]`,
    );
    if (duck) {
      statements.push(
        `[musicv][vkey]sidechaincompress=threshold=0.03:ratio=8:` +
          `attack=${fmt(music.duck.attackMs)}:release=${fmt(music.duck.releaseMs)}[musicd]`,
      );
      mixLabels.push('[musicd]');
    } else {
      mixLabels.push('[musicv]');
    }
  }

  // Sound effects: delay each to its timestamp, apply gain.
  sources.sfx.forEach((s, i) => {
    const ms = Math.round(s.at * 1000);
    statements.push(`[${s.inputIndex}:a]adelay=${ms}:all=1,volume=${dbToLinear(s.gainDb)}[sfx${i}]`);
    mixLabels.push(`[sfx${i}]`);
  });

  statements.push(
    `${mixLabels.join('')}amix=inputs=${mixLabels.length}:normalize=0:dropout_transition=0[amixed]`,
  );
  statements.push(`[amixed]alimiter=limit=${dbToLinear(audio.limiterTruePeakDb)}[aout]`);

  return { statements, outLabel: '[aout]' };
}
