import { describe, it, expect } from 'vitest';
import { compile } from '../src/pipeline/compiler.js';
import { buildFilterGraph } from '../src/renderer/ffmpeg/filtergraph.js';
import { buildColorFilters } from '../src/color/filter.js';
import { buildAssDocument } from '../src/captions/ass.js';
import { parseEditPlan } from '../src/schema/validate.js';
import { fixtureProbe, fixtureReport, fixtureTranscript } from './helpers.js';

describe('color filters', () => {
  it('emits eq for a preset and nothing for "none"', () => {
    expect(buildColorFilters(parseEditPlan({}).colorGrade)).toContainEqual(expect.stringContaining('eq='));
    expect(buildColorFilters({ preset: 'none', lut: null, intensity: 1 })).toEqual([]);
  });

  it('scales grade toward neutral at low intensity', () => {
    const full = buildColorFilters({ preset: 'high-contrast', lut: null, intensity: 1 })[0]!;
    const weak = buildColorFilters({ preset: 'high-contrast', lut: null, intensity: 0.1 })[0]!;
    expect(full).not.toEqual(weak);
  });
});

describe('ASS captions', () => {
  it('produces a well-formed ASS document with karaoke timing', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const graph = compile({ plan: parseEditPlan({ captions: { enabled: true } }), probe, transcript, report });
    const ass = buildAssDocument(graph.captions!, graph.export);
    expect(ass).toContain('[Script Info]');
    expect(ass).toContain('PlayResX: 1080');
    expect(ass).toContain('Dialogue:');
    expect(ass).toMatch(/\\kf\d+/); // karaoke fill tags
  });
});

const NO_ASSETS = { assPath: null, musicPath: null, sfx: [], emojis: [], broll: [] };

describe('filtergraph', () => {
  it('builds a single-pass concat graph with reframe + subtitles + audio chain', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const plan = parseEditPlan({
      cuts: [
        { keep: { from: { t: 0 }, to: { t: 2 } } },
        { keep: { from: { t: 5 }, to: { t: 7 } } },
      ],
      captions: { enabled: true },
    });
    const graph = compile({ plan, probe, transcript, report });
    const fg = buildFilterGraph(graph, { ...NO_ASSETS, assPath: '/tmp/cap.ass' });
    expect(fg.filterComplex).toContain('concat=n=2');
    expect(fg.filterComplex).toContain('scale=1080:1920:force_original_aspect_ratio=increase');
    expect(fg.filterComplex).toContain('subtitles=');
    expect(fg.filterComplex).toContain('[aout]'); // voice-only chain
    expect(fg.videoOut).toMatch(/^\[.+\]$/);
    expect(fg.extraInputs).toHaveLength(0);
  });

  it('adds a silent lavfi input when the source has no audio track', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec, hasAudio: false, acodec: null });
    const graph = compile({ plan: parseEditPlan({}), probe, transcript, report });
    const fg = buildFilterGraph(graph, NO_ASSETS);
    expect(fg.filterComplex).toContain('concat=n=1:v=1:a=0');
    expect(fg.extraInputs.flat().join(' ')).toContain('anullsrc');
  });

  it('wires music (ducked) + SFX + emoji as extra inputs with matching indices', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const plan = parseEditPlan({
      music: { track: 'bed', duck: { enabled: true } },
      soundEffects: [{ at: { moment: 'm_1' }, sfx: 'whoosh' }],
      emojiOverlays: [{ at: { moment: 'm_1' }, emoji: '🔥' }],
    });
    const graph = compile({ plan, probe, transcript, report });
    const fg = buildFilterGraph(graph, {
      assPath: null,
      musicPath: '/music/bed.mp3',
      sfx: [{ path: '/sfx/whoosh.wav', at: 2.5, gainDb: -6 }],
      emojis: [{ path: '/emoji/1f525.png', start: 2.5, end: 3.5, position: 'auto' }],
      broll: [],
    });
    // source + music + sfx + emoji = 3 extra inputs
    expect(fg.extraInputs).toHaveLength(3);
    expect(fg.filterComplex).toContain('sidechaincompress');
    expect(fg.filterComplex).toContain('adelay=2500:all=1');
    expect(fg.filterComplex).toContain('overlay=');
    expect(fg.filterComplex).toContain('amix=inputs=3');
  });

  it('wires a b-roll cutaway as a looped input overlaid full-frame during its interval', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const plan = parseEditPlan({ bRoll: [{ at: { moment: 'm_1' }, query: 'city', durationSec: 2 }] });
    const graph = compile({ plan, probe, transcript, report });
    const fg = buildFilterGraph(graph, { ...NO_ASSETS, broll: [{ path: '/broll/city.mp4', start: 1, end: 3 }] });
    expect(fg.extraInputs.flat().join(' ')).toContain('-stream_loop -1 -i /broll/city.mp4');
    expect(fg.filterComplex).toContain('overlay=0:0:enable=');
  });

  it('emits shake, progress bar, callout and outro filters when requested', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const plan = parseEditPlan({
      cameraShake: [{ at: { moment: 'm_1' }, intensity: 0.5, durationSec: 0.4 }],
      progressBar: { enabled: true },
      callouts: [{ at: { moment: 'm_1' }, text: '3 steps' }],
      outro: { enabled: true, cta: 'Follow' },
    });
    const graph = compile({ plan, probe, transcript, report });
    const fg = buildFilterGraph(graph, NO_ASSETS);
    expect(fg.filterComplex).toContain('crop=1080:1920:x=');
    expect(fg.filterComplex).toContain('drawbox');
    expect(fg.filterComplex).toContain('drawtext');
    expect(fg.filterComplex).toContain('3 steps');
  });
});
