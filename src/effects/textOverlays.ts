import type { OutputCallout, OutputLowerThird } from '../pipeline/renderGraph.js';
import type { Outro } from '../schema/editPlan.js';
import { resolveDefaultFontFile } from '../utils/fonts.js';
import { drawtextXY, enableBetween, escapeDrawtext, fmt } from './layout.js';

function fontArg(): string {
  const file = resolveDefaultFontFile();
  return file ? `fontfile='${file.replace(/\\/g, '/').replace(/:/g, '\\:')}'` : `font='Sans'`;
}

/** Callouts / badges: boxed text popped over an interval. In-place drawtext filters. */
export function buildCalloutFilters(callouts: OutputCallout[], height: number): string[] {
  const font = fontArg();
  const size = Math.round(height * 0.045);
  return callouts.map((c) => {
    const { x, y } = drawtextXY(c.position);
    const boxborder = c.style === 'banner' ? Math.round(size * 0.9) : Math.round(size * 0.5);
    return (
      `drawtext=${font}:text='${escapeDrawtext(c.text)}':x=${x}:y=${y}:` +
      `fontsize=${size}:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=${boxborder}:` +
      enableBetween(c.start, c.end)
    );
  });
}

/** Lower thirds: a title (and optional subtitle) at the lower third. In-place filters. */
export function buildLowerThirdFilters(thirds: OutputLowerThird[], height: number): string[] {
  const font = fontArg();
  const titleSize = Math.round(height * 0.04);
  const subSize = Math.round(height * 0.028);
  const filters: string[] = [];
  for (const l of thirds) {
    filters.push(
      `drawtext=${font}:text='${escapeDrawtext(l.title)}':x=(w-text_w)/2:y=h*0.80:` +
        `fontsize=${titleSize}:fontcolor=white:box=1:boxcolor=black@0.5:boxborderw=${Math.round(titleSize * 0.4)}:` +
        enableBetween(l.start, l.end),
    );
    if (l.subtitle) {
      filters.push(
        `drawtext=${font}:text='${escapeDrawtext(l.subtitle)}':x=(w-text_w)/2:y=h*0.80+${Math.round(titleSize * 1.4)}:` +
          `fontsize=${subSize}:fontcolor=white@0.85:box=1:boxcolor=black@0.4:boxborderw=${Math.round(subSize * 0.4)}:` +
          enableBetween(l.start, l.end),
      );
    }
  }
  return filters;
}

/**
 * Outro / CTA end screen rendered as a dimmed overlay + large centered CTA over
 * the final `durationSec` of the clip (a true appended end-card is a later upgrade).
 */
export function buildOutroFilters(outro: Outro, outputDurationSec: number, height: number): string[] {
  if (!outro.enabled || outputDurationSec <= 0) return [];
  const start = Math.max(0, outputDurationSec - outro.durationSec);
  const end = outputDurationSec;
  const font = fontArg();
  const size = Math.round(height * 0.06);
  return [
    `drawbox=x=0:y=0:w=iw:h=ih:color=black@0.55:t=fill:${enableBetween(start, end)}`,
    `drawtext=${font}:text='${escapeDrawtext(outro.cta)}':x=(w-text_w)/2:y=(h-text_h)/2:` +
      `fontsize=${size}:fontcolor=white:box=0:${enableBetween(start, end)}`,
  ];
}

export { fmt };
