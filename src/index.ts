/**
 * Vide — public programmatic API. The CLI (src/cli) is a thin wrapper over this.
 * The one rule: the AI produces an EditPlan; the renderer consumes only the plan.
 */
export { edit, compile, Workspace, StageCache } from './pipeline/index.js';
export type { EditOptions, EditOutcome } from './pipeline/index.js';
export type { RenderGraph } from './pipeline/renderGraph.js';

export { loadConfig, resolvePreset, listPresets, BUILTIN_PRESETS } from './config/index.js';
export type { ConfigOverrides, PresetBundle } from './config/index.js';

export { createDirector, RuleBasedDirector, LLMDirector } from './agents/index.js';
export { createMetadataAgent, RuleBasedMetadata, LLMMetadata, extractKeywords } from './agents/index.js';
export type { Director, DirectorInput } from './agents/types.js';
export type { MetadataAgent, MetadataInput } from './agents/index.js';

export { createProvider, OpenRouterProvider, MockProvider } from './providers/index.js';
export type { LLMProvider, LLMMessage, CompleteResult } from './providers/types.js';

export { probeMedia, analyze, selectTranscriber } from './analysis/index.js';
export { composite } from './renderer/index.js';

export * from './schema/index.js';
export { parseEditPlan, tryParseEditPlan, parseConfig } from './schema/validate.js';
export { VideError, isVideError, type VideErrorCode } from './utils/errors.js';
export { probeCapabilities } from './utils/capabilities.js';
