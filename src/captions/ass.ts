import type { ResolvedCaptions } from '../pipeline/renderGraph.js';
import type { ExportSettings } from '../schema/editPlan.js';
import { CAPTION_STYLE_TUNING } from './styles.js';

/**
 * Render resolved captions to an ASS subtitle document. We use ASS karaoke (`\kf`)
 * so each word's highlight sweeps in on-beat — real, synced, styled captions that
 * burn in via ffmpeg's `subtitles` filter (no Chromium needed). The Remotion path
 * (captions/remotion) is the richer-animation alternative for later.
 */
export function buildAssDocument(captions: ResolvedCaptions, exportSettings: ExportSettings): string {
  const tuning = CAPTION_STYLE_TUNING[captions.style];
  const fontSize = Math.round(captions.fontSizePx * tuning.sizeScale);
  const outline = Math.max(0, Math.round(captions.stroke.widthPx * tuning.outlineScale));
  const shadow = Math.max(0, Math.round(captions.shadow.blur / 4));

  const primary = hexToAss(captions.activeWordHighlight.color); // "sung" / highlighted
  const secondary = hexToAss(captions.color); // base / not-yet-spoken
  const outlineColour = hexToAss(captions.stroke.color);
  const backColour = hexToAssWithAlpha(captions.shadow.color, captions.shadow.opacity);

  const alignment = alignmentFor(captions.position);
  const marginV = marginVFor(captions.position, exportSettings.height);
  const bold = tuning.bold ? -1 : 0;

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${exportSettings.width}`,
    `PlayResY: ${exportSettings.height}`,
    'WrapStyle: 0', // smart wrapping: big caption cards break into lines instead of clipping
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, ' +
      'Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, ' +
      'Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${captions.font},${fontSize},${primary},${secondary},${outlineColour},${backColour},` +
      `${bold},0,0,0,100,100,0,0,1,${outline},${shadow},${alignment},80,80,${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = captions.cards.map((card) => {
    const parts = card.words.map((w) => {
      const durCs = Math.max(1, Math.round((w.end - w.start) * 100));
      return `{\\kf${durCs}}${escapeAssText(w.text)} `;
    });
    return `Dialogue: 0,${assTime(card.start)},${assTime(card.end)},Default,,0,0,0,,${parts.join('').trimEnd()}`;
  });

  return [...header, ...events, ''].join('\n');
}

/** #RRGGBB -> ASS &HAABBGGRR (alpha 00 = fully opaque). */
function hexToAss(hex: string): string {
  const { r, g, b } = parseHex(hex);
  return `&H00${byte(b)}${byte(g)}${byte(r)}`;
}

function hexToAssWithAlpha(hex: string, opacity: number): string {
  const { r, g, b } = parseHex(hex);
  const alpha = Math.round((1 - Math.max(0, Math.min(1, opacity))) * 255);
  return `&H${byte(alpha)}${byte(b)}${byte(g)}${byte(r)}`;
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return {
    r: parseInt(full.slice(0, 2), 16) || 0,
    g: parseInt(full.slice(2, 4), 16) || 0,
    b: parseInt(full.slice(4, 6), 16) || 0,
  };
}

const byte = (n: number): string => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();

/** seconds -> ASS H:MM:SS.cc */
function assTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const cs = Math.round((s - Math.floor(s)) * 100);
  return `${h}:${pad2(m)}:${pad2(sec)}.${pad2(cs)}`;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

function alignmentFor(position: ResolvedCaptions['position']): number {
  switch (position) {
    case 'lower-third':
      return 2; // bottom-center
    case 'center':
      return 5; // middle-center (explicit opt-in only — covers the face on talking heads)
    case 'upper':
    case 'auto':
    default:
      return 8; // top-center: clear of the speaker's face (house rule)
  }
}

function marginVFor(position: ResolvedCaptions['position'], height: number): number {
  switch (position) {
    case 'lower-third':
      return Math.round(height * 0.22);
    case 'center':
      return 0;
    case 'upper':
    case 'auto':
    default:
      return Math.round(height * 0.07); // high enough that two wrapped lines clear the head
  }
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/\n/g, ' ');
}
