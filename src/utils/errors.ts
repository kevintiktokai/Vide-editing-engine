/**
 * Error taxonomy for the pipeline. Every failure carries a stable `code` so the
 * CLI can print an actionable message and callers can branch without string-matching.
 */

export type VideErrorCode =
  | 'E_INPUT_NOT_FOUND'
  | 'E_PROBE_FAILED'
  | 'E_NO_AUDIO'
  | 'E_TRANSCRIBE_FAILED'
  | 'E_ANALYSIS_FAILED'
  | 'E_PROVIDER_FAILED'
  | 'E_PLAN_INVALID' // schema validation failed
  | 'E_PLAN_UNRENDERABLE' // semantic lint failed
  | 'E_COMPILE_FAILED'
  | 'E_RENDER_FAILED'
  | 'E_FFMPEG'
  | 'E_CAPABILITY_MISSING'
  | 'E_CONFIG_INVALID'
  | 'E_UNSUPPORTED';

export class VideError extends Error {
  readonly code: VideErrorCode;
  /** Human-facing hint on how to fix it, printed by the CLI. */
  readonly hint?: string;
  /** Structured detail for logs (validator issues, ffmpeg stderr tail, ...). */
  readonly detail?: unknown;

  constructor(
    code: VideErrorCode,
    message: string,
    options: { hint?: string; detail?: unknown; cause?: unknown } = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'VideError';
    this.code = code;
    this.hint = options.hint;
    this.detail = options.detail;
  }
}

export function isVideError(err: unknown): err is VideError {
  return err instanceof VideError;
}

/** Narrow an unknown thrown value into a readable message. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}
