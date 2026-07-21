import OpenAI from 'openai';
import { VideError } from '../utils/errors.js';
import { stageLogger } from '../utils/logger.js';
import type { CompleteOptions, CompleteResult, LLMMessage, LLMProvider } from './types.js';

const log = stageLogger('openrouter');

export interface OpenRouterOptions {
  apiKey?: string;
  defaultModel?: string;
  baseURL?: string;
  maxRetries?: number;
}

/**
 * Single gateway for every hosted LLM. OpenRouter speaks the OpenAI API, so we
 * reuse the `openai` SDK pointed at openrouter.ai and select Claude/GPT/Gemini/...
 * purely by model id ("anthropic/…", "openai/…", "google/…").
 */
export class OpenRouterProvider implements LLMProvider {
  readonly name = 'openrouter';
  private readonly client: OpenAI;
  private readonly defaultModel: string;

  constructor(opts: OpenRouterOptions = {}) {
    const apiKey = opts.apiKey ?? process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      throw new VideError('E_PROVIDER_FAILED', 'OPENROUTER_API_KEY is not set', {
        hint:
          'Set OPENROUTER_API_KEY (https://openrouter.ai/keys), or use the offline ' +
          'rule-based director with `--director rule`.',
      });
    }
    this.defaultModel = opts.defaultModel ?? process.env.VIDE_MODEL ?? 'anthropic/claude-sonnet-4';
    this.client = new OpenAI({
      apiKey,
      baseURL: opts.baseURL ?? 'https://openrouter.ai/api/v1',
      maxRetries: opts.maxRetries ?? 3,
      defaultHeaders: {
        'HTTP-Referer': process.env.OPENROUTER_SITE_URL ?? 'https://github.com/vide',
        'X-Title': process.env.OPENROUTER_APP_NAME ?? 'vide',
      },
    });
  }

  async complete(messages: LLMMessage[], options: CompleteOptions = {}): Promise<CompleteResult> {
    const model = options.model ?? this.defaultModel;
    log.debug({ model, json: options.json }, 'openrouter completion');
    try {
      const response = await this.client.chat.completions.create(
        {
          model,
          messages,
          temperature: options.temperature ?? 0.4,
          max_tokens: options.maxTokens ?? 8000,
          ...(options.json ? { response_format: { type: 'json_object' } } : {}),
        },
        { signal: options.signal },
      );
      const text = response.choices[0]?.message?.content ?? '';
      return {
        text,
        model,
        usage: {
          promptTokens: response.usage?.prompt_tokens,
          completionTokens: response.usage?.completion_tokens,
        },
      };
    } catch (cause) {
      throw new VideError('E_PROVIDER_FAILED', `OpenRouter request failed (${model})`, {
        cause,
        hint: 'Check the model id, your OpenRouter credits, and network access.',
      });
    }
  }
}
