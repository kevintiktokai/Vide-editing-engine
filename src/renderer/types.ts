export type RenderStrategy = 'base-only' | 'base+overlay' | 'full-remotion';

export interface RenderResult {
  outputPath: string;
  strategy: RenderStrategy;
  durationSec: number;
  renderMs: number;
  warnings: string[];
}
