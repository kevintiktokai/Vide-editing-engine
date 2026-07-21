import type { CompleteOptions, CompleteResult, LLMMessage, LLMProvider } from './types.js';

/**
 * Deterministic provider for tests. Either returns a fixed canned response, or
 * calls a supplied responder so a test can assert on the exact prompt it received.
 */
export class MockProvider implements LLMProvider {
  readonly name = 'mock';
  readonly calls: LLMMessage[][] = [];
  private readonly responder: (messages: LLMMessage[], options: CompleteOptions) => string;

  constructor(
    responseOrFn:
      | string
      | ((messages: LLMMessage[], options: CompleteOptions) => string) = '{}',
  ) {
    this.responder =
      typeof responseOrFn === 'function' ? responseOrFn : () => responseOrFn;
  }

  async complete(messages: LLMMessage[], options: CompleteOptions = {}): Promise<CompleteResult> {
    this.calls.push(messages);
    return { text: this.responder(messages, options), model: 'mock', usage: {} };
  }
}
