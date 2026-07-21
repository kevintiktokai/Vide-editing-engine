import { writeFile } from 'node:fs/promises';
import { buildAssDocument } from './ass.js';
import type { ResolvedCaptions } from '../pipeline/renderGraph.js';
import type { ExportSettings } from '../schema/editPlan.js';

export { buildAssDocument } from './ass.js';
export { CAPTION_STYLE_TUNING, type CaptionStyleTuning } from './styles.js';

/**
 * Planner side of the captions feature: turn resolved captions into a burned-in
 * ASS file on disk and return its path (or null if there are no captions).
 */
export async function writeCaptionFile(
  captions: ResolvedCaptions | null,
  exportSettings: ExportSettings,
  outPath: string,
): Promise<string | null> {
  if (!captions || captions.cards.length === 0) return null;
  const ass = buildAssDocument(captions, exportSettings);
  await writeFile(outPath, ass, 'utf8');
  return outPath;
}
