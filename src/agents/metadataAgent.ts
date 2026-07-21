import { stageLogger } from '../utils/logger.js';
import { VideoMetadataSchema, type VideoMetadata } from '../schema/metadata.js';
import type { AnalysisReport } from '../schema/analysis.js';
import type { Transcript } from '../schema/transcript.js';
import { NEGATIVE_WORDS, POSITIVE_WORDS } from '../analysis/lexicon.js';
import type { LLMProvider } from '../providers/types.js';
import { METADATA_SYSTEM_PROMPT, buildMetadataPrompt } from '../prompts/metadata.js';
import { extractJson } from './llmDirector.js';

const log = stageLogger('metadata');

export interface MetadataInput {
  transcript: Transcript;
  report: AnalysisReport;
  signal?: AbortSignal;
}

export interface MetadataAgent {
  readonly name: string;
  generate(input: MetadataInput): Promise<VideoMetadata>;
}

const STOPWORDS = new Set([
  'the', 'and', 'that', 'this', 'with', 'you', 'your', 'for', 'are', 'but', 'not', 'have', 'has',
  'was', 'what', 'they', 'from', 'will', 'about', 'just', 'them', 'then', 'when', 'here', 'there',
  'were', 'been', 'because', 'into', 'most', 'some', 'like', 'know', 'going', 'get', 'got', 'can',
  'out', 'now', 'how', 'why', 'who', 'she', 'his', 'her', 'him', 'our', 'their', 'its', 'all',
  'one', 'two', 'let', 'yeah', 'okay', 'right', 'gonna', 'want', 'need', 'really', 'very', 'more',
]);

/** Frequency-based keyword extraction (offline), for hashtags and description. */
export function extractKeywords(transcript: Transcript, n = 8): string[] {
  const counts = new Map<string, number>();
  for (const w of transcript.words) {
    const t = w.text.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (t.length < 4 || STOPWORDS.has(t)) continue;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, n)
    .map(([word]) => word);
}

/** Deterministic, offline metadata: strongest sentence as title, keyword hashtags. */
export class RuleBasedMetadata implements MetadataAgent {
  readonly name = 'rule';

  async generate(input: MetadataInput): Promise<VideoMetadata> {
    const { transcript, report } = input;
    const keywords = extractKeywords(transcript, 8);

    // Title: the highest-strength sentence's segment text (trimmed).
    const strongest = [...report.sentences].sort((a, b) => b.strength - a.strength)[0];
    const seg = strongest ? transcript.segments.find((s) => s.id === strongest.segmentId) : undefined;
    const titleSource = seg?.text ?? transcript.segments[0]?.text ?? 'Watch this';
    const title = truncate(capitalize(cleanSentence(titleSource)), 80);

    // Description: hook sentence + a sentiment-aware CTA.
    const hook = transcript.segments[0]?.text ?? title;
    const positivity = report.sentences.reduce((s, x) => s + x.sentiment, 0);
    const cta = positivity >= 0 ? 'Follow for more.' : 'Save this for later.';
    const description = `${truncate(cleanSentence(hook), 160)} ${cta}`.trim();

    return VideoMetadataSchema.parse({
      title,
      hashtags: keywords.length ? keywords : fallbackTags(report),
      description,
      source: 'rule',
    });
  }
}

/** LLM metadata via OpenRouter, with a rule-based fallback on any failure. */
export class LLMMetadata implements MetadataAgent {
  readonly name = 'llm';
  private readonly fallback = new RuleBasedMetadata();

  constructor(
    private readonly provider: LLMProvider,
    private readonly opts: { model?: string; temperature?: number } = {},
  ) {}

  async generate(input: MetadataInput): Promise<VideoMetadata> {
    const transcriptText = input.transcript.segments.map((s) => s.text).join(' ');
    try {
      const { text } = await this.provider.complete(
        [
          { role: 'system', content: METADATA_SYSTEM_PROMPT },
          { role: 'user', content: buildMetadataPrompt(transcriptText) },
        ],
        { json: true, temperature: this.opts.temperature ?? 0.7, model: this.opts.model, signal: input.signal },
      );
      const parsed = extractJson(text);
      const result = VideoMetadataSchema.partial().safeParse(parsed);
      if (result.success && result.data.title && result.data.hashtags) {
        return VideoMetadataSchema.parse({
          title: result.data.title,
          hashtags: result.data.hashtags.map((h) => h.replace(/^#/, '').toLowerCase()),
          description: result.data.description ?? '',
          source: 'llm',
        });
      }
      log.warn('LLM metadata invalid; falling back to rule-based');
    } catch (err) {
      log.warn({ err: String(err) }, 'LLM metadata failed; falling back to rule-based');
    }
    return this.fallback.generate(input);
  }
}

function fallbackTags(report: AnalysisReport): string[] {
  const mood = report.sentences.reduce((s, x) => s + x.sentiment, 0) >= 0 ? 'motivation' : 'realtalk';
  return ['fyp', 'shorts', 'reels', mood, 'tips'];
}

function cleanSentence(text: string): string {
  return text.trim().replace(/\s+/g, ' ').replace(/^[-–—\s]+/, '');
}
function capitalize(text: string): string {
  return text.length ? text[0]!.toUpperCase() + text.slice(1) : text;
}
function truncate(text: string, max: number): string {
  if (text.length <= max) return text.replace(/[.,;:]\s*$/, '');
  return `${text.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}
