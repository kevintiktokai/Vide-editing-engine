import { mkdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { stableStringify } from '../utils/hash.js';
import { stageLogger } from '../utils/logger.js';

const log = stageLogger('workspace');

/**
 * A per-run working directory. Every stage reads/writes typed artifacts here so
 * runs can be resumed, inspected, and cached (ARCHITECTURE.md §3). Sidecar files
 * (transcript.json, report.json, edit-plan.json) sit next to the intermediates.
 */
export class Workspace {
  readonly root: string;
  readonly runId: string;
  readonly inputPath: string;
  readonly inputStem: string;

  private constructor(root: string, runId: string, inputPath: string) {
    this.root = root;
    this.runId = runId;
    this.inputPath = inputPath;
    this.inputStem = basename(inputPath, extname(inputPath));
  }

  static async create(inputPath: string, opts: { baseDir?: string; runId?: string } = {}): Promise<Workspace> {
    const abs = resolve(inputPath);
    const runId = opts.runId ?? new Date().toISOString().replace(/[:.]/g, '-');
    const base = opts.baseDir ? resolve(opts.baseDir) : resolve('.vide');
    const root = join(base, `${basename(abs, extname(abs))}-${runId}`);
    await mkdir(root, { recursive: true });
    log.debug({ root }, 'workspace created');
    return new Workspace(root, runId, abs);
  }

  /** Path to an intermediate artifact inside the run dir. */
  path(name: string): string {
    return join(this.root, name);
  }

  has(name: string): boolean {
    return existsSync(this.path(name));
  }

  /** Write a JSON sidecar (stable key order for reproducible diffs). */
  async writeJson(name: string, value: unknown): Promise<string> {
    const p = this.path(name);
    await writeFile(p, `${JSON.stringify(JSON.parse(stableStringify(value)), null, 2)}\n`, 'utf8');
    log.debug({ artifact: name }, 'wrote sidecar');
    return p;
  }

  async cleanup(): Promise<void> {
    await rm(this.root, { recursive: true, force: true });
  }
}
