import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { packageFile } from '../utils/paths.js';

/**
 * Resolve optional media assets (music beds, SFX, emoji PNGs). Everything degrades
 * gracefully: a missing asset returns null and the caller skips it with a warning,
 * so a plan referencing SFX/music/emoji still renders on a bare install.
 */

const AUDIO_EXTS = ['wav', 'mp3', 'm4a', 'ogg', 'aac', 'flac'];

function firstExisting(paths: string[]): string | null {
  return paths.find((p) => existsSync(p)) ?? null;
}

/** A user-supplied path (absolute or cwd-relative) if it points at a real file. */
function userPath(value: string): string | null {
  const p = isAbsolute(value) ? value : resolve(value);
  return existsSync(p) ? p : null;
}

export function resolveMusicAsset(track: string): string | null {
  return (
    userPath(track) ??
    firstExisting(AUDIO_EXTS.map((ext) => packageFile('assets', 'music', `${track}.${ext}`)))
  );
}

export function resolveSfxAsset(name: string): string | null {
  return (
    userPath(name) ??
    firstExisting(AUDIO_EXTS.map((ext) => packageFile('assets', 'sfx', `${name}.${ext}`)))
  );
}

/** Emoji char -> twemoji-style codepoint filename (e.g. "🔥" -> "1f525.png"). */
export function resolveEmojiAsset(emoji: string): string | null {
  const codepoints = [...emoji]
    .map((ch) => ch.codePointAt(0)?.toString(16))
    .filter((c): c is string => Boolean(c) && c !== 'fe0f') // strip variation selector
    .join('-');
  if (!codepoints) return null;
  return firstExisting([
    packageFile('assets', 'emoji', `${codepoints}.png`),
    packageFile('assets', 'emoji', `${codepoints}.svg`),
  ]);
}
