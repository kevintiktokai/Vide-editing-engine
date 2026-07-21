import type { AnalysisReport } from '../schema/analysis.js';
import type { Transcript } from '../schema/transcript.js';
import type { VideConfig } from '../schema/config.js';
import type { EditPlan } from '../schema/editPlan.js';

export interface DirectorInput {
  transcript: Transcript;
  report: AnalysisReport;
  config: VideConfig;
  signal?: AbortSignal;
}

/**
 * A director turns Signals + config into an Edit Plan. Two impls share this seam:
 * the deterministic RuleBasedDirector (offline baseline) and the LLMDirector.
 */
export interface Director {
  readonly name: string;
  direct(input: DirectorInput): Promise<EditPlan>;
}
