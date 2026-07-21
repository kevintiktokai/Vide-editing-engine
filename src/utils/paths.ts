import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Walk up from this module until we find the package root (the dir containing
 * package.json). Works whether we run from `src/` (tsx) or bundled `dist/`.
 */
export function packageRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 10; i++) {
    if (existsSync(join(dir, 'package.json'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return resolve('.');
}

/** Resolve a path relative to the installed package (scripts/, assets/, presets/). */
export function packageFile(...segments: string[]): string {
  return join(packageRoot(), ...segments);
}
