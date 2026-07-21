import { describe, it, expect } from 'vitest';
import { compile } from '../src/pipeline/compiler.js';
import { toRemotionProps } from '../src/renderer/remotion/index.js';
import { parseEditPlan } from '../src/schema/validate.js';
import { fixtureProbe, fixtureReport, fixtureTranscript } from './helpers.js';

describe('toRemotionProps', () => {
  it('serialises the overlay slice of the graph, frame-locked to the export fps', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const probe = fixtureProbe({ durationSec: report.durationSec });
    const plan = parseEditPlan({
      captions: { enabled: true, style: 'hormozi' },
      progressBar: { enabled: true },
      lowerThirds: [{ at: { t: 0.5 }, title: 'Jane', durationSec: 2 }],
      outro: { enabled: true, cta: 'Follow' },
    });
    const graph = compile({ plan, probe, transcript, report });
    const props = toRemotionProps(graph) as Record<string, unknown>;

    expect(props.fps).toBe(graph.export.fps);
    expect(props.width).toBe(1080);
    expect(props.height).toBe(1920);
    expect(props.durationInFrames).toBe(Math.round(graph.outputDurationSec * graph.export.fps));
    expect(props.captions).not.toBeNull();
    expect(Array.isArray(props.lowerThirds)).toBe(true);
    expect((props.lowerThirds as unknown[]).length).toBe(1);
    expect(props.progressBar).toMatchObject({ enabled: true });
    expect(props.outro).toMatchObject({ enabled: true, cta: 'Follow' });
  });
});
