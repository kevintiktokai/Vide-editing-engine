import { describe, it, expect } from 'vitest';
import { compile } from '../src/pipeline/compiler.js';
import { parseEditPlan } from '../src/schema/validate.js';
import { VideError } from '../src/utils/errors.js';
import { fixtureProbe, fixtureReport, fixtureTranscript } from './helpers.js';

describe('compiler', () => {
  it('keeps the whole clip when there are no cuts', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const graph = compile({ plan: parseEditPlan({}), probe, transcript, report });
    expect(graph.segments).toHaveLength(1);
    expect(graph.outputDurationSec).toBeCloseTo(report.durationSec, 1);
  });

  it('builds an output timeline from cuts (offsets are cumulative, non-overlapping)', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const plan = parseEditPlan({
      cuts: [
        { keep: { from: { t: 0 }, to: { t: 2 } } },
        { keep: { from: { t: 5 }, to: { t: 7 } } },
      ],
    });
    const graph = compile({ plan, probe, transcript, report });
    expect(graph.segments).toHaveLength(2);
    expect(graph.segments[0]!.outputStart).toBe(0);
    expect(graph.segments[1]!.outputStart).toBeCloseTo(2, 5);
    expect(graph.outputDurationSec).toBeCloseTo(4, 5);
  });

  it('resolves a moment anchor and maps a zoom onto the output timeline', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const plan = parseEditPlan({
      zoomEffects: [{ at: { moment: 'm_1' }, scale: 1.2, durationSec: 1 }],
    });
    const graph = compile({ plan, probe, transcript, report });
    expect(graph.zooms).toHaveLength(1);
    expect(graph.zooms[0]!.scale).toBe(1.2);
    expect(graph.zooms[0]!.start).toBeCloseTo(2.5, 5); // m_1.t = 2.5, no cuts => same time
  });

  it('throws E_PLAN_UNRENDERABLE on an unresolvable anchor', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const plan = parseEditPlan({ zoomEffects: [{ at: { moment: 'm_999' } }] });
    expect(() => compile({ plan, probe, transcript, report })).toThrowError(VideError);
  });

  it('maps captions onto the output timeline within bounds', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const graph = compile({ plan: parseEditPlan({ captions: { enabled: true } }), probe, transcript, report });
    expect(graph.captions).not.toBeNull();
    expect(graph.captions!.cards.length).toBeGreaterThan(0);
    for (const card of graph.captions!.cards) {
      expect(card.start).toBeGreaterThanOrEqual(0);
      expect(card.end).toBeLessThanOrEqual(graph.outputDurationSec + 0.01);
    }
  });
});
