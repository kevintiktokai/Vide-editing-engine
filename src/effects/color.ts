/** #RRGGBB -> ffmpeg "0xRRGGBB" color literal (filters don't accept a leading '#'). */
export function hexToFfColor(hex: string): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return `0x${full.slice(0, 6).toUpperCase()}`;
}
