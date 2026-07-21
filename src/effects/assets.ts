import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, extname, isAbsolute, join, resolve } from 'node:path';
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

const VIDEO_EXTS = ['mp4', 'mov', 'mkv', 'webm', 'm4v'];

/**
 * Resolve a b-roll clip from the local library (`assets/broll/`). Order:
 *   1. an explicit `asset` path from the plan,
 *   2. an optional `manifest.json` mapping filename -> keyword list,
 *   3. filename keyword match against the library.
 * Returns null (skip-with-warning) if nothing matches — no stock-footage API needed.
 */
export function resolveBRollAsset(query: string, asset: string | null): string | null {
  if (asset) {
    const p = userPath(asset);
    if (p) return p;
  }
  const dir = packageFile('assets', 'broll');
  if (!existsSync(dir)) return null;

  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => VIDEO_EXTS.includes(extname(f).slice(1).toLowerCase()));
  } catch {
    return null;
  }

  // Optional manifest: { "city.mp4": ["city", "urban", "skyline"], ... }
  const manifestPath = join(dir, 'manifest.json');
  if (existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, string[]>;
      const scored = Object.entries(manifest)
        .map(([file, keywords]) => ({
          file,
          score: keywords.filter((k) => terms.includes(k.toLowerCase())).length,
        }))
        .filter((e) => e.score > 0 && files.includes(e.file))
        .sort((a, b) => b.score - a.score);
      if (scored[0]) return join(dir, scored[0].file);
    } catch {
      /* fall through to filename match */
    }
  }

  // Filename keyword match.
  const match = files.find((f) => {
    const stem = basename(f, extname(f)).toLowerCase();
    return terms.some((t) => stem.includes(t));
  });
  return match ? join(dir, match) : null;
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
