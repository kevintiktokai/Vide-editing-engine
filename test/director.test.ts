import { describe, it, expect } from 'vitest';
import { RuleBasedDirector } from '../src/agents/ruleDirector.js';
import { extractJson } from '../src/agents/llmDirector.js';
import { parseConfig } from '../src/schema/validate.js';
import { fixtureReport, fixtureTranscript } from './helpers.js';

describe('RuleBasedDirector', () => {
  it('produces a valid plan that removes silences and adds zooms', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript, {
      silences: [
        { id: 's_0', start: 1.0, end: 1.8 },
        { id: 's_1', start: 4.0, end: 4.9 },
      ],
    });
    const config = parseConfig({ removeSilence: true });
    const plan = await new RuleBasedDirector().direct({ transcript, report, config });

    expect(plan.meta.director).toBe('rule');
    // Cuts split the timeline around the two silences => at least 2 kept segments.
    expect(plan.cuts.length).toBeGreaterThanOrEqual(2);
    expect(plan.zoomEffects.length).toBeGreaterThan(0);
    expect(plan.captions.enabled).toBe(true);
  });

  it('keeps the whole clip when silence removal is disabled', async () => {
    const transcript = await fixtureTranscript();
    const report = fixtureReport(transcript);
    const config = parseConfig({ removeSilence: false, removeFillers: false });
    const plan = await new RuleBasedDirector().direct({ transcript, report, config });
    expect(plan.cuts).toHaveLength(1);
  });
});

describe('extractJson', () => {
  it('extracts a bare JSON object', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });
  it('extracts from a ```json fenced block', () => {
    expect(extractJson('here:\n```json\n{"x":true}\n```\nthanks')).toEqual({ x: true });
  });
  it('extracts the first balanced object amid prose', () => {
    expect(extractJson('sure! {"nested":{"k":[1,2]}} done')).toEqual({ nested: { k: [1, 2] } });
  });
  it('returns undefined for non-JSON', () => {
    expect(extractJson('no json here')).toBeUndefined();
  });
});

describe('shot-scoped grading from the rule director', () => {
  const shots = [
    { id: 'sh_0', start: 0, end: 10, kind: 'camera' as const, confidence: 0.9 },
    { id: 'sh_1', start: 10, end: 20, kind: 'screen' as const, confidence: 0.8 },
  ];

  it('scopes a neutral look to screen recordings and leaves camera on the base grade', async () => {
    const transcript = await fixtureTranscript();
    const report = { ...fixtureReport(transcript), shots };
    const plan = await new RuleBasedDirector().direct({
      transcript,
      report,
      config: parseConfig({ colorPreset: 'warm-cinematic' }),
    });
    expect(plan.colorGrade.preset).toBe('warm-cinematic');
    expect(plan.colorGrade.shots).toHaveLength(1);
    expect(plan.colorGrade.shots[0]!.from).toEqual({ shot: 'sh_1' });
    expect(plan.colorGrade.shots[0]!.preset).toBe('natural');
    expect(plan.colorGrade.shots[0]!.intensity).toBeLessThan(0.5);
  });

  it('adds no shot overrides when the clip is all one footage kind', async () => {
    const transcript = await fixtureTranscript();
    const allCamera = [{ id: 'sh_0', start: 0, end: 20, kind: 'camera' as const, confidence: 0.9 }];
    const plan = await new RuleBasedDirector().direct({
      transcript,
      report: { ...fixtureReport(transcript), shots: allCamera },
      config: parseConfig({}),
    });
    expect(plan.colorGrade.shots).toHaveLength(0);
  });
});
