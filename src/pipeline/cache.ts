import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { stageLogger } from '../utils/logger.js';

const log = stageLogger('cache');

/**
 * Content-addressed stage cache (ARCHITECTURE.md §12). Expensive stages
 * (transcription, analysis) are keyed on a hash of their inputs+params, so
 * changing a downstream option (e.g. color preset) never re-transcribes.
 */
export class StageCache {
  private readonly dir: string;
  private readonly enabled: boolean;

  constructor(baseDir: string, enabled = true) {
    this.dir = join(baseDir, '.cache');
    this.enabled = enabled;
  }

  async getOrCompute<T>(key: string, compute: () => Promise<T>): Promise<T> {
    if (!this.enabled) return compute();
    const file = join(this.dir, `${key}.json`);
    if (existsSync(file)) {
      try {
        const cached = JSON.parse(await readFile(file, 'utf8')) as T;
        log.debug({ key }, 'cache hit');
        return cached;
      } catch {
        log.debug({ key }, 'cache read failed; recomputing');
      }
    }
    const value = await compute();
    try {
      await mkdir(this.dir, { recursive: true });
      await writeFile(file, JSON.stringify(value), 'utf8');
    } catch (err) {
      log.debug({ key, err }, 'cache write failed (non-fatal)');
    }
    return value;
  }
}
