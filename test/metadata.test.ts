import { describe, it, expect } from 'vitest';
import { RuleBasedMetadata, extractKeywords } from '../src/agents/metadataAgent.js';
import { scoreSentences } from '../src/analysis/text.js';
import { fixtureReport, fixtureTranscript } from './helpers.js';

describe('metadata (rule-based)', () => {
  it('extracts frequency keywords, skipping stopwords and short tokens', async () => {
    const transcript = await fixtureTranscript('growth growth growth the the and mindset mindset focus');
    const kw = extractKeywords(transcript, 5);
    expect(kw[0]).toBe('growth'); // most frequent content word
    expect(kw).toContain('mindset');
    expect(kw).not.toContain('the');
    expect(kw).not.toContain('and');
  });

  it('produces a title, hashtags and description', async () => {
    const transcript = await fixtureTranscript();
    const sentences = scoreSentences(transcript);
    const report = fixtureReport(transcript, { sentences });
    const meta = await new RuleBasedMetadata().generate({ transcript, report });

    expect(meta.source).toBe('rule');
    expect(meta.title.length).toBeGreaterThan(0);
    expect(meta.title.length).toBeLessThanOrEqual(80);
    expect(meta.hashtags.length).toBeGreaterThan(0);
    expect(meta.hashtags.every((h) => !h.startsWith('#'))).toBe(true); // stored without '#'
    expect(meta.description.length).toBeGreaterThan(0);
  });
});
