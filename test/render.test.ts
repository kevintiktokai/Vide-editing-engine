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
    const fg = buildFilterGraph(graph, '/tmp/cap.ass');
    expect(fg.filterComplex).toContain('concat=n=2');
    expect(fg.filterComplex).toContain('scale=1080:1920:force_original_aspect_ratio=increase');
    expect(fg.filterComplex).toContain('subtitles=');
    expect(fg.videoOut).toBe('[vout]');
    expect(fg.needsSilentAudio).toBe(false);
  });

  it('flags silent-audio need when the source has no audio track', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec, hasAudio: false, acodec: null });
    const graph = compile({ plan: parseEditPlan({}), probe, transcript, report });
    const fg = buildFilterGraph(graph, null);
    expect(fg.needsSilentAudio).toBe(true);
    expect(fg.filterComplex).toContain('concat=n=1:v=1:a=0');
  });
});
