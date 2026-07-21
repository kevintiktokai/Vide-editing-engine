import { describe, it, expect } from 'vitest';
import { buildReframeFilters } from '../src/effects/reframe.js';
import { compile } from '../src/pipeline/compiler.js';
import { parseEditPlan } from '../src/schema/validate.js';
import { fixtureProbe, fixtureReport, fixtureTranscript } from './helpers.js';

describe('reframe filters', () => {
  it('emits a static cover-crop when not tracking', () => {
    const f = buildReframeFilters({ mode: 'static', track: [] }, 1280, 720, 1080, 1920);
    expect(f.join(',')).toContain('force_original_aspect_ratio=increase');
    expect(f.join(',')).toContain('crop=1080:1920');
  });

  it('emits a face-following crop with a time-varying x expression (wide source)', () => {
    const f = buildReframeFilters(
      { mode: 'face', track: [{ t: 0, cx: 0.2, cy: 0.5 }, { t: 2, cx: 0.8, cy: 0.5 }] },
      1280,
      720,
      1080,
      1920,
    );
    const joined = f.join(',');
    // 9:16 window of a 720-tall source => 405 wide crop, rounded up to even (406).
    expect(joined).toContain('crop=406:720');
    expect(joined).toMatch(/x='clip\(/);
    expect(joined).toMatch(/gte\(t,0\)\*lt\(t,2\)/); // piecewise half-open segment
  });
});

describe('compiler reframe track', () => {
  it('builds a smoothed face track (output timeline) when reframe.mode=face', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript, {
      faces: [
        { t: 0.2, box: [0.1, 0.2, 0.2, 0.3] },
        { t: 0.5, box: [0.3, 0.2, 0.2, 0.3] },
        { t: 1.0, box: [0.5, 0.2, 0.2, 0.3] },
      ],
    });
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const graph = compile({ plan: parseEditPlan({ reframe: { mode: 'face' } }), probe, transcript, report });
    expect(graph.reframe.mode).toBe('face');
    expect(graph.reframe.track.length).toBeGreaterThan(0);
    // centre x increases as the face moves right (box.x + w/2).
    expect(graph.reframe.track[graph.reframe.track.length - 1]!.cx).toBeGreaterThan(graph.reframe.track[0]!.cx);
  });

  it('falls back to static when reframe.mode=face but no faces were detected', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript, { faces: [] });
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const graph = compile({ plan: parseEditPlan({ reframe: { mode: 'face' } }), probe, transcript, report });
    expect(graph.reframe.mode).toBe('static');
  });
});
