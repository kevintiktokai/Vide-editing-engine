export * from './types.js';
export { OpenRouterProvider, type OpenRouterOptions } from './openrouter.js';
export { MockProvider } from './mock.js';

import { OpenRouterProvider } from './openrouter.js';
import type { LLMProvider } from './types.js';

export type ProviderKind = 'openrouter';

/** Construct the configured provider. Only OpenRouter today; Ollama slots in here later. */
export function createProvider(kind: ProviderKind = 'openrouter', model?: string): LLMProvider {
  switch (kind) {
    case 'openrouter':
      return new OpenRouterProvider(model ? { defaultModel: model } : {});
    default:
      return new OpenRouterProvider(model ? { defaultModel: model } : {});
  }
}
