export type LLMRole = 'system' | 'user' | 'assistant';

export interface LLMMessage {
  role: LLMRole;
  content: string;
}

export interface CompleteOptions {
  /** Ask for a strict JSON object response (response_format json_object). */
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  model?: string;
  signal?: AbortSignal;
}

export interface LLMUsage {
  promptTokens?: number;
  completionTokens?: number;
}

export interface CompleteResult {
  text: string;
  usage?: LLMUsage;
  model: string;
}

/**
 * The one seam every LLM lives behind. Concrete impls: OpenRouterProvider (the
 * gateway for all hosted models) and MockProvider (tests). A local OllamaProvider
 * slots in here later without the director noticing (ARCHITECTURE.md §6).
 */
export interface LLMProvider {
  readonly name: string;
  complete(messages: LLMMessage[], options?: CompleteOptions): Promise<CompleteResult>;
}
