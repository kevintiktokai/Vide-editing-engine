import { describe, it, expect } from 'vitest';
import { compile } from '../src/pipeline/compiler.js';
import { buildFilterGraph } from '../src/renderer/ffmpeg/filtergraph.js';
import { buildColorStage } from '../src/color/filter.js';
import { buildAssDocument } from '../src/captions/ass.js';
import { parseEditPlan } from '../src/schema/validate.js';
import { fixtureProbe, fixtureReport, fixtureTranscript } from './helpers.js';

const grade = (o: Record<string, unknown>) => parseEditPlan({ colorGrade: o }).colorGrade;

describe('premium color stage', () => {
  it('grades in a high-bit working space and returns a labeled fragment; null for none', () => {
    const stage = buildColorStage(grade({ preset: 'creator' }), 'in', 'out');
    expect(stage).toContain('format=yuv444p10le'); // high-bit, no banding
    expect(stage).toContain('eq=');
    expect(stage).toMatch(/^\[in\].*\[out\]$/);
    expect(buildColorStage(grade({ preset: 'none' }), 'in', 'out')).toBeNull();
  });

  it('applies three-way split-toning and skin-safe vibrance', () => {
    const stage = buildColorStage(grade({ preset: 'warm-cinematic' }), 'in', 'out')!;
    expect(stage).toContain('colorbalance=');
    expect(stage).toContain('rs='); // shadow tone
    expect(stage).toContain('rh='); // highlight tone
    expect(stage).toContain('vibrance=');
  });

  it('applies correction (exposure / white balance / tint) before the creative grade', () => {
    const stage = buildColorStage(
      grade({ preset: 'natural', correction: { exposure: 1, temperatureK: 5000, tint: 0.2 } }),
      'in',
      'out',
    )!;
    expect(stage).toContain('exposure=exposure=1');
    expect(stage).toContain('colortemperature=temperature=5000');
    expect(stage.indexOf('exposure=')).toBeLessThan(stage.indexOf('eq=')); // correction precedes grade
  });

  it('applies a LUT with tetrahedral interpolation and an intensity blend', () => {
    // buildColorStage only checks the LUT file exists; any real file works for the string test.
    const stage = buildColorStage(grade({ lut: 'package.json', intensity: 0.5 }), 'in', 'out')!;
    expect(stage).toContain('lut3d=');
    expect(stage).toContain('interp=tetrahedral');
    expect(stage).toContain('blend='); // intensity < 1 => blend with source
  });

  it('scales the look toward neutral at low intensity', () => {
    const full = buildColorStage(grade({ preset: 'high-contrast', intensity: 1 }), 'in', 'out');
    const weak = buildColorStage(grade({ preset: 'high-contrast', intensity: 0.1 }), 'in', 'out');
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

describe('shot-scoped color grading', () => {
  const shot = (start: number, end: number, o: Record<string, unknown> = {}) => ({
    start,
    end,
    grade: grade({ preset: 'natural', intensity: 0.3, ...o }),
  });

  it('gates each shot look to its window and suppresses the base grade there', () => {
    const stage = buildColorStage(grade({ preset: 'warm-cinematic' }), 'in', 'out', [
      shot(10, 20),
    ])!;
    // base grade runs everywhere EXCEPT the shot window
    expect(stage).toContain("enable='not(between(t,10,20))'");
    // the shot's own look runs only inside it
    expect(stage).toContain("enable='between(t,10,20)'");
    expect(stage).toMatch(/^\[in\].*\[out\]$/);
    // one pass: no split/overlay branch
    expect(stage).not.toContain('split');
    expect(stage).not.toContain('overlay');
  });

  it('excludes every shot window from the base grade', () => {
    const stage = buildColorStage(grade({ preset: 'creator' }), 'in', 'out', [
      shot(1, 2),
      shot(5, 6),
    ])!;
    expect(stage).toContain("enable='not(between(t,1,2)+between(t,5,6))'");
  });

  it('keeps a neutral shot free of colour casts while the base grade is toned', () => {
    const stage = buildColorStage(grade({ preset: 'warm-cinematic' }), 'in', 'out', [
      shot(0, 5, { preset: 'natural' }),
    ])!;
    const gated = splitFilters(stage).filter((f) => f.includes("enable='between(t,0,5)'"));
    // 'natural' has no split-tone and no temperature bias: the shot must not tint.
    expect(gated.some((f) => f.startsWith('colorbalance='))).toBe(false);
    expect(gated.some((f) => f.startsWith('colortemperature='))).toBe(false);
    expect(gated.some((f) => f.startsWith('eq='))).toBe(true);
  });

  it('still emits a stage when the base is none but a shot grades', () => {
    const stage = buildColorStage(grade({ preset: 'none' }), 'in', 'out', [shot(2, 4)]);
    expect(stage).toContain('format=yuv444p10le');
    expect(stage).toContain("enable='between(t,2,4)'");
  });
});

/** Split a filter chain on top-level commas (an enable= expression has its own). */
function splitFilters(chain: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (const ch of chain.replace(/^\[[^\]]+\]/, '').replace(/\[[^\]]+\]$/, '')) {
    if (ch === "'") quoted = !quoted;
    if (ch === ',' && !quoted) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
