import { readdir, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import pc from 'picocolors';
import { edit } from '../pipeline/orchestrator.js';
import { loadConfig, type ConfigOverrides } from '../config/load.js';
import { listPresets } from '../config/presets.js';
import { probeCapabilities } from '../utils/capabilities.js';
import { setLogLevel } from '../utils/logger.js';
import type { TranscriberKind } from '../analysis/transcribe/index.js';
import { ui, makeProgressPrinter, endProgress, reportError } from './ui.js';

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v', '.avi']);

export interface EditCliOptions extends ConfigOverrides {
  out?: string;
  dryRun?: boolean;
  mock?: boolean;
  verbose?: boolean;
  config?: string;
}

/** `vide edit <input...>` — single files and/or folders (batch). */
export async function runEdit(inputs: string[], opts: EditCliOptions): Promise<number> {
  if (opts.verbose) setLogLevel('debug');
  const config = loadConfig(overridesFrom(opts), opts.config);
  const targets = await expandInputs(inputs);

  if (targets.length === 0) {
    ui.warn('No video files found for the given input(s).');
    return 1;
  }

  ui.title(`vide · preset=${config.preset} director=${config.provider.director} target=${config.exportTarget}`);
  const transcriber: TranscriberKind | undefined = opts.mock ? 'mock' : undefined;
  let failures = 0;

  for (const input of targets) {
    ui.info(`Editing ${pc.bold(input)}`);
    const progress = makeProgressPrinter('render');
    try {
      const outcome = await edit(input, {
        config,
        outputPath: targets.length === 1 ? (opts.out ? resolve(opts.out) : undefined) : undefined,
        dryRun: opts.dryRun,
        transcriber,
        onProgress: progress,
      });
      endProgress();
      if (outcome.render) {
        ui.ok(
          `${pc.bold(outcome.render.outputPath)} ` +
            pc.dim(`(${outcome.render.durationSec.toFixed(1)}s, ${outcome.render.strategy}, ${Math.round(outcome.render.renderMs / 1000)}s render)`),
        );
      } else {
        ui.ok(`Plan written: ${pc.bold(outcome.sidecars.plan ?? 'edit-plan.json')} ${pc.dim('(dry-run, no render)')}`);
      }
      printPlanSummary(outcome.plan);
      if (outcome.metadata) printMetadata(outcome.metadata);
    } catch (err) {
      failures++;
      reportError(err);
    }
  }

  return failures > 0 ? 1 : 0;
}

/** `vide plan <input>` — produce and print the Edit Plan without rendering. */
export async function runPlan(input: string, opts: EditCliOptions): Promise<number> {
  return runEdit([input], { ...opts, dryRun: true });
}

/** `vide analyze <input>` — run analysis and print the Signals summary. */
export async function runAnalyze(input: string, opts: EditCliOptions): Promise<number> {
  if (opts.verbose) setLogLevel('debug');
  const config = loadConfig(overridesFrom(opts), opts.config);
  try {
    const outcome = await edit(input, {
      config,
      dryRun: true,
      transcriber: opts.mock ? 'mock' : undefined,
    });
    const r = outcome.report;
    ui.title(`Analysis · ${input}`);
    ui.step(`duration:   ${r.durationSec.toFixed(1)}s   wpm: ${Math.round(r.wordsPerMinute)}`);
    ui.step(`hook score: ${r.hookScore.toFixed(2)}`);
    ui.step(`silences:   ${r.silences.length}`);
    ui.step(`fillers:    ${r.fillers.length}`);
    ui.step(`moments:    ${r.moments.length} (${countByKind(r.moments)})`);
    ui.step(`loudness:   ${r.loudness.integratedLUFS.toFixed(1)} LUFS`);
    ui.ok(`report → ${outcome.sidecars.report}`);
    return 0;
  } catch (err) {
    return reportError(err);
  }
}

/** `vide metadata <input>` — generate title / hashtags / description and print them. */
export async function runMetadata(input: string, opts: EditCliOptions): Promise<number> {
  if (opts.verbose) setLogLevel('debug');
  const config = loadConfig(overridesFrom(opts), opts.config);
  try {
    const outcome = await edit(input, {
      config,
      dryRun: true,
      transcriber: opts.mock ? 'mock' : undefined,
    });
    if (!outcome.metadata) {
      ui.warn('Metadata generation is disabled in config.');
      return 1;
    }
    ui.title(`Metadata · ${input}`);
    printMetadata(outcome.metadata);
    if (outcome.sidecars.metadata) ui.ok(`metadata → ${outcome.sidecars.metadata}`);
    return 0;
  } catch (err) {
    return reportError(err);
  }
}

/** `vide doctor` — print host capabilities. */
export async function runDoctor(): Promise<number> {
  ui.title('vide doctor · host capabilities');
  const report = await probeCapabilities();
  for (const cap of report.capabilities) {
    const mark = cap.available ? pc.green('✓') : pc.red('✗');
    console.error(`  ${mark} ${cap.name.padEnd(16)} ${pc.dim(cap.detail)}`);
  }
  const ok = report.capabilities.find((c) => c.name === 'ffmpeg')?.available;
  if (!ok) ui.warn('ffmpeg is required to render. Install it or rely on the bundled ffmpeg-static.');
  return 0;
}

/** `vide presets` — list preset bundles. */
export async function runPresets(): Promise<number> {
  ui.title('Available presets');
  for (const p of listPresets()) ui.step(p);
  return 0;
}

// ---- helpers ----

function overridesFrom(opts: EditCliOptions): ConfigOverrides {
  return {
    preset: opts.preset,
    captionStyle: opts.captionStyle,
    colorPreset: opts.colorPreset,
    exportTarget: opts.exportTarget,
    director: opts.director,
    model: opts.model,
    removeSilence: opts.removeSilence,
    removeFillers: opts.removeFillers,
    addCaptions: opts.addCaptions,
    addOutro: opts.addOutro,
    reframe: opts.reframe,
    autoBroll: opts.autoBroll,
    quality: opts.quality,
    trim: opts.trim,
    corrections: opts.corrections,
    overlayEngine: opts.overlayEngine,
    keepTemp: opts.keepTemp,
    whisperModel: opts.whisperModel,
  };
}

async function expandInputs(inputs: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const input of inputs) {
    const abs = resolve(input);
    const info = await stat(abs).catch(() => null);
    if (!info) {
      ui.warn(`Not found: ${input}`);
      continue;
    }
    if (info.isDirectory()) {
      const entries = await readdir(abs);
      for (const e of entries.sort()) {
        if (VIDEO_EXTS.has(extname(e).toLowerCase())) out.push(join(abs, e));
      }
    } else if (VIDEO_EXTS.has(extname(abs).toLowerCase())) {
      out.push(abs);
    } else {
      ui.warn(`Skipping non-video file: ${input}`);
    }
  }
  return out;
}

function printPlanSummary(plan: { cuts: unknown[]; zoomEffects: unknown[]; captions: { enabled: boolean; style: string }; colorGrade: { preset: string } }): void {
  ui.step(
    `plan: ${plan.cuts.length} cuts · ${plan.zoomEffects.length} zooms · ` +
      `captions=${plan.captions.enabled ? plan.captions.style : 'off'} · color=${plan.colorGrade.preset}`,
  );
}

function printMetadata(meta: { title: string; hashtags: string[]; description: string; source: string }): void {
  ui.step(`title:  ${pc.bold(meta.title)}`);
  ui.step(`tags:   ${meta.hashtags.map((h) => `#${h}`).join(' ')}`);
  ui.step(`desc:   ${meta.description}`);
}

function countByKind(moments: Array<{ kind: string }>): string {
  const counts: Record<string, number> = {};
  for (const m of moments) counts[m.kind] = (counts[m.kind] ?? 0) + 1;
  return Object.entries(counts)
    .map(([k, v]) => `${k}:${v}`)
    .join(' ');
}
