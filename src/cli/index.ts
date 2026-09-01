#!/usr/bin/env node
import { Command } from 'commander';
import {
  runAnalyze,
  runDoctor,
  runEdit,
  runMetadata,
  runPlan,
  runPresets,
  type EditCliOptions,
} from './commands.js';
import { reportError } from './ui.js';

interface RawOptions {
  preset?: string;
  style?: EditCliOptions['captionStyle'];
  color?: EditCliOptions['colorPreset'];
  target?: EditCliOptions['exportTarget'];
  director?: 'rule' | 'llm';
  model?: string;
  removeSilence?: boolean; // --no-remove-silence => false
  removeFillers?: boolean; // --no-remove-fillers => false
  captions?: boolean; // --no-captions => false
  outro?: boolean; // --no-outro => false
  reframe?: EditCliOptions['reframe'];
  broll?: boolean; // --broll => autoBroll true
  quality?: EditCliOptions['quality'];
  trim?: string; // "start-end" in seconds
  fix?: string[]; // repeated --fix "wrong=right"
  remotion?: boolean; // --remotion => overlayEngine 'remotion'
  keepTemp?: boolean; // --keep-temp => true
  whisperModel?: EditCliOptions['whisperModel'];
  out?: string;
  dryRun?: boolean;
  mock?: boolean;
  verbose?: boolean;
  config?: string;
}

/** Parse repeated `--fix "wrong=right"` flags into a corrections record. */
function parseFixes(fixes: string[] | undefined): Record<string, string> | undefined {
  if (!fixes?.length) return undefined;
  const out: Record<string, string> = {};
  for (const f of fixes) {
    const eq = f.indexOf('=');
    if (eq <= 0) continue;
    out[f.slice(0, eq).trim()] = f.slice(eq + 1).trim();
  }
  return Object.keys(out).length ? out : undefined;
}

/** Parse `--trim <start>-<end>` (seconds; either side may be omitted). */
function parseTrim(spec: string | undefined): EditCliOptions['trim'] {
  if (!spec) return undefined;
  const m = /^(\d*\.?\d*)-(\d*\.?\d*)$/.exec(spec.trim());
  if (!m) return undefined;
  const startSec = m[1] ? Number(m[1]) : 0;
  const endSec = m[2] ? Number(m[2]) : null;
  if (Number.isNaN(startSec) || (endSec !== null && Number.isNaN(endSec))) return undefined;
  return { startSec, endSec };
}

function toCliOptions(raw: RawOptions): EditCliOptions {
  return {
    preset: raw.preset,
    captionStyle: raw.style,
    colorPreset: raw.color,
    exportTarget: raw.target,
    director: raw.director,
    model: raw.model,
    removeSilence: raw.removeSilence,
    removeFillers: raw.removeFillers,
    addCaptions: raw.captions,
    addOutro: raw.outro,
    reframe: raw.reframe,
    autoBroll: raw.broll,
    quality: raw.quality,
    trim: parseTrim(raw.trim),
    corrections: parseFixes(raw.fix),
    overlayEngine: raw.remotion ? 'remotion' : undefined,
    keepTemp: raw.keepTemp,
    whisperModel: raw.whisperModel,
    out: raw.out,
    dryRun: raw.dryRun,
    mock: raw.mock,
    verbose: raw.verbose,
    config: raw.config,
  };
}

/** Attach the shared editing/analysis options to a command. */
function withEditOptions(cmd: Command): Command {
  return cmd
    .option('-p, --preset <name>', 'preset bundle (creator, cinematic, hormozi, tech, natural, soft)')
    .option('-s, --style <style>', 'caption style: hormozi | clean | minimal | karaoke')
    .option('-c, --color <preset>', 'color grade: warm-cinematic | modern-tech | high-contrast | soft | natural | creator | none')
    .option('-t, --target <target>', 'export target: tiktok | reels | shorts')
    .option('--director <kind>', 'edit director: rule | llm', 'rule')
    .option('--model <id>', 'OpenRouter model id (with --director llm), e.g. anthropic/claude-sonnet-4')
    .option('--no-remove-silence', 'keep silences')
    .option('--no-remove-fillers', 'keep filler words')
    .option('--no-captions', 'disable captions')
    .option('--no-outro', 'no dimmed CTA end screen')
    .option('--reframe <mode>', 'vertical reframing: static | face | auto (face tracking via OpenCV)')
    .option('--broll', 'insert b-roll cutaways at strong moments (from assets/broll)')
    .option('--quality <level>', 'encode quality: fast (preview) | balanced | high (premium)')
    .option('--trim <start-end>', 'limit the edit to a source range in seconds, e.g. "0-70.6" or "3-"')
    .option(
      '--fix <wrong=right>',
      'correct a transcript phrase (repeatable), e.g. --fix "leasing AI=Layersync AI"',
      (v: string, acc: string[]) => [...acc, v],
      [] as string[],
    )
    .option('--whisper-model <size>', 'tiny | base | small | medium | large-v3')
    .option('--remotion', 'render animated captions/graphics via the Remotion overlay backend')
    .option('--mock', 'use the mock transcriber (no Python/Whisper needed)')
    .option('--keep-temp', 'keep the run workspace (sidecar artifacts) after rendering')
    .option('--config <path>', 'path to a vide.config.json')
    .option('-v, --verbose', 'verbose logging');
}

async function main(): Promise<void> {
  const program = new Command();
  program
    .name('vide')
    .description('AI editing director for talking-head vertical video')
    .version('0.1.0');

  withEditOptions(
    program
      .command('edit <inputs...>')
      .description('Edit one or more videos (or a folder) into polished verticals')
      .option('-o, --out <path>', 'output path (single input only)')
      .option('--dry-run', 'produce the Edit Plan only, no render'),
  ).action(async (inputs: string[], raw: RawOptions) => {
    process.exitCode = await runEdit(inputs, toCliOptions(raw));
  });

  withEditOptions(
    program.command('plan <input>').description('Generate and print the Edit Plan (no render)'),
  ).action(async (input: string, raw: RawOptions) => {
    process.exitCode = await runPlan(input, toCliOptions(raw));
  });

  withEditOptions(
    program.command('analyze <input>').description('Analyze a video and print the Signals summary'),
  ).action(async (input: string, raw: RawOptions) => {
    process.exitCode = await runAnalyze(input, toCliOptions(raw));
  });

  withEditOptions(
    program.command('metadata <input>').description('Generate a title, hashtags, and description'),
  ).action(async (input: string, raw: RawOptions) => {
    process.exitCode = await runMetadata(input, toCliOptions(raw));
  });

  program
    .command('doctor')
    .description('Check host capabilities (ffmpeg, python, whisper, GPU, OpenRouter)')
    .action(async () => {
      process.exitCode = await runDoctor();
    });

  program
    .command('presets')
    .description('List available preset bundles')
    .action(async () => {
      process.exitCode = await runPresets();
    });

  await program.parseAsync(process.argv);
}

main().catch((err) => {
  process.exitCode = reportError(err);
});
