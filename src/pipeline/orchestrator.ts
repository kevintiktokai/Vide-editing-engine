import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { stageLogger } from '../utils/logger.js';
import { humanDuration } from '../utils/time.js';
import { hashFile, hashJson } from '../utils/hash.js';
import { VideError } from '../utils/errors.js';
import type { VideConfig } from '../schema/config.js';
import type { Cut, EditPlan } from '../schema/editPlan.js';
import type { Transcript } from '../schema/transcript.js';
import type { AnalysisReport } from '../schema/analysis.js';
import { probeMedia } from '../analysis/probe.js';
import { extractAudio } from '../analysis/audioExtract.js';
import { selectTranscriber, type TranscriberKind } from '../analysis/transcribe/index.js';
import { applyCorrections } from '../analysis/corrections.js';
import { analyze } from '../analysis/report.js';
import { createDirector, createMetadataAgent, RuleBasedDirector } from '../agents/index.js';
import type { VideoMetadata } from '../schema/metadata.js';
import { normalizeExport } from '../renderer/export.js';
import { EditPlanSchema } from '../schema/editPlan.js';
import { compile } from './compiler.js';
import { composite } from '../renderer/compositor.js';
import { Workspace } from './workspace.js';
import { StageCache } from './cache.js';
import type { RenderResult } from '../renderer/types.js';
import type { FfmpegProgress } from '../utils/ffmpeg.js';

const log = stageLogger('pipeline');

export interface EditOptions {
  config: VideConfig;
  /** Output file path (defaults to <stem>.final.mp4 next to the input). */
  outputPath?: string;
  /** Stop after producing the Edit Plan; write plan + no render. */
  dryRun?: boolean;
  /** Force a specific transcriber (else auto). */
  transcriber?: TranscriberKind;
  /** If the LLM director fails, silently fall back to the rule director. */
  fallbackToRule?: boolean;
  onProgress?: (p: FfmpegProgress) => void;
  signal?: AbortSignal;
}

export interface EditOutcome {
  outputPath: string | null;
  plan: EditPlan;
  transcript: Transcript;
  report: AnalysisReport;
  metadata: VideoMetadata | null;
  render: RenderResult | null;
  workspaceRoot: string;
  sidecars: Record<string, string>;
}

/**
 * The conductor. Runs the full pipeline for a single input:
 * probe -> extract audio -> transcribe -> analyze -> direct -> compile -> render,
 * writing an inspectable sidecar at every stage (ARCHITECTURE.md §3).
 */
export async function edit(inputPath: string, options: EditOptions): Promise<EditOutcome> {
  const { config } = options;
  const started = Date.now();
  const abs = resolve(inputPath);

  const probe = await probeMedia(abs);
  log.info({ w: probe.width, h: probe.height, fps: probe.fps.toFixed(2), dur: probe.durationSec.toFixed(1) }, 'probed input');

  const ws = await Workspace.create(abs, { baseDir: config.workDir });
  const cache = new StageCache(config.workDir);
  const sidecars: Record<string, string> = {};

  // 1. Audio extraction.
  const audio = await extractAudio(abs, (n) => ws.path(n));

  // 2. Transcription (cached by audio content + whisper config).
  const inputHash = await hashFile(abs);
  const transcriber = await selectTranscriber(options.transcriber ?? 'auto');
  const transcriptKey = `transcript-${inputHash}-${hashJson({ e: transcriber.name, w: config.whisper })}`;
  let transcript = await cache.getOrCompute(transcriptKey, () =>
    transcriber.transcribe(audio.asrWav, { config: config.whisper, signal: options.signal }),
  );
  // User phrase corrections (product names, ASR mishears) before anything reads the text.
  transcript = applyCorrections(transcript, config.corrections);
  sidecars.transcript = await ws.writeJson('transcript.json', transcript);
  log.info({ words: transcript.words.length, engine: transcript.engine }, 'transcribed');

  // 3. Analysis (face detection only when auto-reframe is requested).
  const report = await analyze({
    transcript,
    asrWavPath: audio.asrWav,
    videoPath: abs,
    videoSize: { width: probe.width, height: probe.height },
    detectFaces: config.reframe !== 'static',
    signal: options.signal,
  });
  sidecars.report = await ws.writeJson('report.json', report);

  // 4. Direct -> Edit Plan (with optional fallback to the offline rule director).
  let plan = await directWithFallback(config, { transcript, report, signal: options.signal }, options.fallbackToRule ?? true);
  // Resolve export geometry/bitrate from the chosen target + encode quality, and
  // enforce config-level feature switches over whatever the director chose.
  plan = EditPlanSchema.parse({
    ...plan,
    cuts: applyTrim(plan.cuts, config.trim, probe.durationSec),
    outro: config.addOutro ? plan.outro : { ...plan.outro, enabled: false },
    export: { ...normalizeExport(plan.export), quality: config.quality },
  });
  sidecars.plan = await ws.writeJson('edit-plan.json', plan);

  // 5. Metadata (title / hashtags / description) sidecar.
  let metadata: VideoMetadata | null = null;
  if (config.generateMetadata) {
    metadata = await createMetadataAgent(config).generate({ transcript, report, signal: options.signal });
    sidecars.metadata = await ws.writeJson('metadata.json', metadata);
    log.info({ title: metadata.title, tags: metadata.hashtags.length }, 'metadata generated');
  }

  // 6. Compile -> RenderGraph.
  const graph = compile({ plan, probe, transcript, report });
  sidecars.graph = await ws.writeJson('render-graph.json', graph);
  for (const w of graph.warnings) log.warn(w);

  if (options.dryRun) {
    log.info({ elapsed: humanDuration(Date.now() - started) }, 'dry-run complete (no render)');
    return { outputPath: null, plan, transcript, report, metadata, render: null, workspaceRoot: ws.root, sidecars };
  }

  // 6. Render.
  const outputPath = options.outputPath ?? resolve(`${ws.inputStem}.final.mp4`);
  const render = await composite(graph, {
    outputPath,
    workDir: (n) => ws.path(n),
    overlayEngine: config.overlayEngine,
    onProgress: options.onProgress,
    signal: options.signal,
  });

  // Persist metadata next to the final video (survives workspace cleanup).
  if (metadata) {
    const metaOut = `${outputPath.replace(/\.[^.]+$/, '')}.metadata.json`;
    await writeFile(metaOut, `${JSON.stringify(metadata, null, 2)}\n`, 'utf8');
    sidecars.metadata = metaOut;
  }

  if (!config.keepTemp) await ws.cleanup();
  log.info({ out: outputPath, elapsed: humanDuration(Date.now() - started) }, 'edit complete');

  return { outputPath, plan, transcript, report, metadata, render, workspaceRoot: ws.root, sidecars };
}

async function directWithFallback(
  config: VideConfig,
  input: { transcript: Transcript; report: AnalysisReport; signal?: AbortSignal },
  fallback: boolean,
): Promise<EditPlan> {
  const director = createDirector(config);
  try {
    return await director.direct({ ...input, config });
  } catch (err) {
    if (director.name === 'llm' && fallback) {
      log.warn({ err: err instanceof VideError ? err.code : String(err) }, 'LLM director failed; falling back to rule director');
      return new RuleBasedDirector().direct({ ...input, config });
    }
    throw err;
  }
}

/**
 * Clamp the plan's keep-ranges to the configured source window. Anchored cuts are
 * resolved by the compiler, so only raw-time keeps can be trimmed here; a plan that
 * anchors its cuts to words is left alone and the window is applied as a single keep.
 */
function applyTrim(cuts: Cut[], trim: VideConfig['trim'], durationSec: number): Cut[] {
  const start = trim.startSec;
  const end = trim.endSec ?? durationSec;
  if (start <= 0 && end >= durationSec) return cuts;

  const clamped: Cut[] = [];
  for (const c of cuts) {
    if (!('t' in c.keep.from) || !('t' in c.keep.to)) return [{ keep: { from: { t: start }, to: { t: end } }, reason: 'trim' }];
    const from = Math.max(c.keep.from.t, start);
    const to = Math.min(c.keep.to.t, end);
    if (to - from > 0.05) clamped.push({ ...c, keep: { from: { t: from }, to: { t: to } } });
  }
  if (clamped.length === 0) return [{ keep: { from: { t: start }, to: { t: end } }, reason: 'trim' }];
  log.info({ startSec: start, endSec: end, kept: clamped.length }, 'trimmed plan to source window');
  return clamped;
}
