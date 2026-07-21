import { VideError } from '../utils/errors.js';
import { stageLogger } from '../utils/logger.js';
import { tryParseEditPlan } from '../schema/validate.js';
import type { EditPlan } from '../schema/editPlan.js';
import { DIRECTOR_SYSTEM_PROMPT, EDIT_PLAN_INSTRUCTION, buildDirectorContext } from '../prompts/index.js';
import type { LLMMessage, LLMProvider } from '../providers/types.js';
import type { Director, DirectorInput } from './types.js';

const log = stageLogger('llm-director');

export interface LLMDirectorOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** How many schema-repair round-trips to attempt before giving up. */
  maxRepairs?: number;
}

/**
 * The real editing director. Compacts Signals into a prompt, asks the model (via
 * OpenRouter) for an Edit Plan in JSON mode, then validates with a bounded repair
 * loop. On unrecoverable failure it throws — the caller can fall back to the rule
 * director (ARCHITECTURE.md §9).
 */
export class LLMDirector implements Director {
  readonly name = 'llm';
  private readonly provider: LLMProvider;
  private readonly opts: Required<Omit<LLMDirectorOptions, 'model'>> & { model?: string };

  constructor(provider: LLMProvider, options: LLMDirectorOptions = {}) {
    this.provider = provider;
    this.opts = {
      model: options.model,
      temperature: options.temperature ?? 0.4,
      maxTokens: options.maxTokens ?? 8000,
      maxRepairs: options.maxRepairs ?? 2,
    };
  }

  async direct(input: DirectorInput): Promise<EditPlan> {
    const context = buildDirectorContext(input.transcript, input.report, input.config);
    const messages: LLMMessage[] = [
      { role: 'system', content: DIRECTOR_SYSTEM_PROMPT },
      { role: 'user', content: `${EDIT_PLAN_INSTRUCTION}\n\n---\n\n${context}\n\nProduce the Edit Plan JSON now.` },
    ];

    let lastErrors = '';
    for (let attempt = 0; attempt <= this.opts.maxRepairs; attempt++) {
      const { text, model } = await this.provider.complete(messages, {
        json: true,
        temperature: this.opts.temperature,
        maxTokens: this.opts.maxTokens,
        model: this.opts.model,
        signal: input.signal,
      });

      const parsedJson = extractJson(text);
      if (parsedJson !== undefined) {
        const result = tryParseEditPlan(patchPlan(parsedJson, model));
        if (result.ok) {
          log.info({ attempt, model }, 'LLM plan validated');
          return result.plan;
        }
        lastErrors = result.errors;
      } else {
        lastErrors = 'Response was not valid JSON.';
      }

      log.warn({ attempt }, 'plan invalid, requesting repair');
      messages.push({ role: 'assistant', content: text });
      messages.push({
        role: 'user',
        content: `That Edit Plan was invalid:\n${lastErrors}\n\nReturn a corrected JSON object that fixes exactly these problems. JSON only.`,
      });
    }

    throw new VideError('E_PLAN_INVALID', 'LLM failed to produce a valid Edit Plan', {
      detail: lastErrors,
      hint: 'Try a stronger model with --model, or fall back to --director rule.',
    });
  }
}

/** Stamp director/model metadata so provenance survives into the sidecar. */
function patchPlan(plan: unknown, model: string): unknown {
  if (plan && typeof plan === 'object') {
    const p = plan as Record<string, unknown>;
    const meta = (p.meta && typeof p.meta === 'object' ? p.meta : {}) as Record<string, unknown>;
    p.meta = { ...meta, director: 'llm', model };
  }
  return plan;
}

/** Pull the first balanced JSON object out of a model response (tolerates fences/prose). */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced?.[1] ?? trimmed;
  const start = candidate.indexOf('{');
  if (start === -1) return undefined;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < candidate.length; i++) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(candidate.slice(start, i + 1));
        } catch {
          return undefined;
        }
      }
    }
  }
  return undefined;
}
