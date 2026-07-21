import { describe, it, expect } from 'vitest';
import { parseEditPlan, tryParseEditPlan } from '../src/schema/validate.js';
import { EDIT_PLAN_VERSION } from '../src/schema/editPlan.js';

describe('EditPlan schema', () => {
  it('an empty plan fills defaults and renders a clean pass-through', () => {
    const plan = parseEditPlan({});
    expect(plan.version).toBe(EDIT_PLAN_VERSION);
    expect(plan.cuts).toEqual([]);
    expect(plan.captions.enabled).toBe(true);
    expect(plan.export.width).toBe(1080);
    expect(plan.export.height).toBe(1920);
    expect(plan.colorGrade.preset).toBe('natural');
  });

  it('rejects an unknown effect enum with a readable error', () => {
    const result = tryParseEditPlan({ colorGrade: { preset: 'neon-dreams' } });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toMatch(/colorGrade\.preset/);
  });

  it('clamps/validates zoom scale bounds', () => {
    const result = tryParseEditPlan({ zoomEffects: [{ at: { moment: 'm_0' }, scale: 5 }] });
    expect(result.ok).toBe(false);
  });

  it('accepts all anchor forms in cuts', () => {
    const plan = parseEditPlan({
      cuts: [
        { keep: { from: { t: 0 }, to: { t: 1 } } },
        { keep: { from: { word: 'w_0' }, to: { word: 'w_3' } } },
      ],
    });
    expect(plan.cuts).toHaveLength(2);
  });
});
