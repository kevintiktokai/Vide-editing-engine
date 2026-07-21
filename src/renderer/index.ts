export { composite, type CompositeOptions } from './compositor.js';
export { renderBase } from './ffmpeg/render.js';
export { buildFilterGraph } from './ffmpeg/filtergraph.js';
export { EXPORT_PRESETS, normalizeExport, loudnessTargetFor } from './export.js';
export { toRemotionProps, type RemotionOverlayRenderer } from './remotion/index.js';
export type { RenderResult, RenderStrategy } from './types.js';
