import { RuleBasedDirector } from './ruleDirector.js';
import { LLMDirector } from './llmDirector.js';
import { LLMMetadata, RuleBasedMetadata, type MetadataAgent } from './metadataAgent.js';
import { createProvider } from '../providers/index.js';
import type { Director } from './types.js';
import type { VideConfig } from '../schema/config.js';

export * from './types.js';
export { RuleBasedDirector } from './ruleDirector.js';
export { LLMDirector, extractJson } from './llmDirector.js';
export {
  RuleBasedMetadata,
  LLMMetadata,
  extractKeywords,
  type MetadataAgent,
  type MetadataInput,
} from './metadataAgent.js';

/** Build the metadata agent: LLM (via OpenRouter) when the director is 'llm', else rule-based. */
export function createMetadataAgent(config: VideConfig): MetadataAgent {
  if (config.provider.director === 'llm') {
    const provider = createProvider('openrouter', config.provider.model);
    return new LLMMetadata(provider, { model: config.provider.model, temperature: 0.7 });
  }
  return new RuleBasedMetadata();
}

/**
 * Build the director the config asks for. `rule` is fully offline; `llm` wires the
 * OpenRouter provider. The caller decides whether to fall back on failure.
 */
export function createDirector(config: VideConfig): Director {
  if (config.provider.director === 'llm') {
    const provider = createProvider('openrouter', config.provider.model);
    return new LLMDirector(provider, {
      model: config.provider.model,
      temperature: config.provider.temperature,
      maxTokens: config.provider.maxTokens,
    });
  }
  return new RuleBasedDirector();
}
