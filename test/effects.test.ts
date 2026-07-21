import { describe, it, expect } from 'vitest';
import { buildAudioMix } from '../src/audio/mix.js';
import { buildShakeFilters } from '../src/effects/cameraShake.js';
import { buildProgressBarFilters } from '../src/effects/progressBar.js';
import { hexToFfColor } from '../src/effects/color.js';
import { parseEditPlan } from '../src/schema/validate.js';

const audio = parseEditPlan({}).audio;
const music = parseEditPlan({ music: { track: 'bed' } }).music;

describe('buildAudioMix', () => {
  it('collapses to a plain voice chain with no music/SFX', () => {
    const { statements, outLabel } = buildAudioMix('ca', audio, { music: null, sfx: [] }, 10);
    expect(outLabel).toBe('[aout]');
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('loudnorm');
    expect(statements[0]).toContain('alimiter');
  });

  it('ducks music against the voice and mixes SFX', () => {
    const { statements } = buildAudioMix(
      'ca',
      audio,
      { music: { inputIndex: 1, music }, sfx: [{ inputIndex: 2, at: 3, gainDb: -6 }] },
      10,
    );
    const joined = statements.join(';');
    expect(joined).toContain('asplit=2[vmain][vkey]');
    expect(joined).toContain('sidechaincompress');
    expect(joined).toContain('adelay=3000:all=1');
    expect(joined).toContain('amix=inputs=3');
  });
});

describe('camera shake', () => {
  it('returns nothing without shakes, and a scale+crop pair with shakes', () => {
    expect(buildShakeFilters([], 1080, 1920)).toEqual([]);
    const f = buildShakeFilters([{ start: 1, end: 1.4, intensity: 0.5 }], 1080, 1920);
    expect(f).toHaveLength(2);
    expect(f[0]).toMatch(/^scale=/);
    expect(f[1]).toContain('crop=1080:1920:x=');
  });
});

describe('progress bar + color', () => {
  it('builds a time-driven drawbox when enabled', () => {
    const on = buildProgressBarFilters({ enabled: true, position: 'top', color: '#FFE600', heightPx: 8 }, 10, 1920);
    expect(on[0]).toContain("w='iw*t/10'");
    expect(buildProgressBarFilters({ enabled: false, position: 'top', color: '#FFE600', heightPx: 8 }, 10, 1920)).toEqual([]);
  });

  it('converts hex to an ffmpeg 0x color', () => {
    expect(hexToFfColor('#FFE600')).toBe('0xFFE600');
    expect(hexToFfColor('000')).toBe('0x000000');
  });
});
