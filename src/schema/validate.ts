import type { z } from 'zod';
import { VideError } from '../utils/errors.js';
import { EditPlanSchema, type EditPlan, type EditPlanInput } from './editPlan.js';
import { VideConfigSchema, type VideConfig, type VideConfigInput } from './config.js';

/** Turn a ZodError into a compact, human-readable multi-line string. */
export function formatZodError(err: z.ZodError): string {
  return err.issues
    .map((i) => {
      const path = i.path.length ? i.path.join('.') : '(root)';
      return `  • ${path}: ${i.message}`;
    })
    .join('\n');
}

/**
 * Pass 1 of plan validation (schema). Fills defaults, enforces enums/ranges.
 * Throws E_PLAN_INVALID with a readable report on failure (semantic lint is pass 2,
 * in the compiler).
 */
export function parseEditPlan(input: unknown): EditPlan {
  const result = EditPlanSchema.safeParse(input);
  if (!result.success) {
    throw new VideError('E_PLAN_INVALID', 'Edit Plan failed schema validation', {
      detail: result.error.issues,
      hint: formatZodError(result.error),
    });
  }
  return result.data;
}

/** Non-throwing variant for the LLM repair loop. */
export function tryParseEditPlan(
  input: unknown,
): { ok: true; plan: EditPlan } | { ok: false; errors: string } {
  const result = EditPlanSchema.safeParse(input);
  if (result.success) return { ok: true, plan: result.data };
  return { ok: false, errors: formatZodError(result.error) };
}

export function parseConfig(input: VideConfigInput | unknown): VideConfig {
  const result = VideConfigSchema.safeParse(input);
  if (!result.success) {
    throw new VideError('E_CONFIG_INVALID', 'Configuration failed validation', {
      detail: result.error.issues,
      hint: formatZodError(result.error),
    });
  }
  return result.data;
}

export type { EditPlan, EditPlanInput, VideConfig, VideConfigInput };
