import { describe, it, expect } from 'vitest';
import { applyCorrections } from '../src/analysis/corrections.js';
import { fixtureTranscript } from './helpers.js';

describe('transcript corrections', () => {
  it('replaces a single misheard word, preserving timing bounds', async () => {
    const t = await fixtureTranscript('we built leasing AI together');
    const fixed = applyCorrections(t, { leasing: 'Layersync' });
    const texts = fixed.words.map((w) => w.text);
    expect(texts).toContain('Layersync');
    expect(texts).not.toContain('leasing');
    // Timing bounds of the replaced span are preserved.
    const orig = t.words.find((w) => w.text === 'leasing')!;
    const repl = fixed.words.find((w) => w.text === 'Layersync')!;
    expect(repl.start).toBeCloseTo(orig.start, 5);
    expect(repl.end).toBeCloseTo(orig.end, 5);
  });

  it('replaces a multi-word phrase with a different word count and redistributes timing', async () => {
    const t = await fixtureTranscript('so well layer saying AI builds systems');
    const fixed = applyCorrections(t, { 'layer saying': 'Layersync' });
    const texts = fixed.words.map((w) => w.text);
    expect(texts).toContain('Layersync');
    expect(texts).not.toContain('layer');
    expect(fixed.words.length).toBe(t.words.length - 1); // two words became one
    // Words stay monotonic.
    for (let i = 1; i < fixed.words.length; i++) {
      expect(fixed.words[i]!.start).toBeGreaterThanOrEqual(fixed.words[i - 1]!.start);
    }
  });

  it('matches case- and punctuation-insensitively (hyphenated ASR tokens)', async () => {
    const t = await fixtureTranscript('my co -founder and I started this');
    const fixed = applyCorrections(t, { 'co founder and i': 'cofounders and I' });
    expect(fixed.segments.map((s) => s.text).join(' ')).toContain('cofounders and I');
  });

  it('rebuilds segment text and word ids after corrections', async () => {
    const t = await fixtureTranscript('businesses have come fucking to us. That failed.');
    const fixed = applyCorrections(t, { 'have come fucking': 'would come flocking' });
    expect(fixed.segments[0]!.text).toContain('would come flocking');
    fixed.words.forEach((w, i) => expect(w.id).toBe(`w_${i}`));
    // Every segment wordId resolves.
    const ids = new Set(fixed.words.map((w) => w.id));
    for (const seg of fixed.segments) for (const id of seg.wordIds) expect(ids.has(id)).toBe(true);
  });

  it('is a no-op when nothing matches', async () => {
    const t = await fixtureTranscript('hello world');
    const fixed = applyCorrections(t, { zebra: 'giraffe' });
    expect(fixed).toEqual(t);
  });
});
