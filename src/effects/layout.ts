export type OverlayPosition = 'upper' | 'center' | 'lower-third' | 'auto';

/** drawtext x/y expressions (centered horizontally) for a screen position. */
export function drawtextXY(position: OverlayPosition): { x: string; y: string } {
  const x = '(w-text_w)/2';
  switch (position) {
    case 'upper':
      return { x, y: 'h*0.12' };
    case 'lower-third':
      return { x, y: 'h*0.78' };
    case 'center':
    case 'auto':
    default:
      return { x, y: '(h-text_h)/2' };
  }
}

/** overlay x/y expressions (main W/H, overlay w/h) for a screen position. */
export function overlayXY(position: OverlayPosition): { x: string; y: string } {
  const x = '(W-w)/2';
  switch (position) {
    case 'upper':
      return { x, y: 'H*0.14' };
    case 'lower-third':
      return { x, y: 'H*0.72' };
    case 'center':
    case 'auto':
    default:
      return { x, y: '(H-h)/2' };
  }
}

/** Escape user text for a drawtext `text='...'` argument. */
export function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "’") // curly apostrophe avoids quote-termination headaches
    .replace(/:/g, '\\:')
    .replace(/%/g, '\\%')
    .replace(/\n/g, ' ');
}

/** `between(t,a,b)` enable expression for a timed effect. */
export function enableBetween(start: number, end: number): string {
  return `enable='between(t,${fmt(start)},${fmt(end)})'`;
}

export const fmt = (n: number): string => Number(n.toFixed(3)).toString();
