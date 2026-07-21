# Vide — AI Video Editing Engine · Architecture

> Status: **DESIGN — awaiting approval.** No implementation code has been written yet.
> This document is the contract we build against. Sibling docs: [`ROADMAP.md`](./ROADMAP.md) (milestones, complexity, risks) and [`EDIT_PLAN.md`](./EDIT_PLAN.md) (the Edit Plan schema).

---

## 0. Table of contents

1. [What we are building (and not building)](#1-what-we-are-building-and-not-building)
2. [The one architectural decision that matters](#2-the-one-architectural-decision-that-matters)
3. [System overview & data flow](#3-system-overview--data-flow)
4. [Layered architecture](#4-layered-architecture)
5. [The data contracts (the spine)](#5-the-data-contracts-the-spine)
6. [Module catalogue — what each exists for](#6-module-catalogue--what-each-exists-for)
7. [Project structure](#7-project-structure)
8. [The rendering strategy (FFmpeg + Remotion)](#8-the-rendering-strategy-ffmpeg--remotion)
9. [The AI Director](#9-the-ai-director)
10. [Configuration & presets](#10-configuration--presets)
11. [Bottlenecks & how we defuse them](#11-bottlenecks--how-we-defuse-them)
12. [Improvements beyond the brief](#12-improvements-beyond-the-brief)
13. [Recommended libraries (and why)](#13-recommended-libraries-and-why)
14. [Extensibility — how future features slot in](#14-extensibility--how-future-features-slot-in)

---

## 1. What we are building (and not building)

**Building:** an opinionated, mostly-local pipeline that turns a raw talking-head vertical clip
(`raw.mp4`) into a polished short-form video (`final.mp4`) with captions, cuts, zooms, color,
music, and motion graphics — driven by an AI "editing director" that decides *what* to do, with a
deterministic engine that decides *how* to do it.

**Not building:** a general-purpose non-linear editor, a timeline UI (yet), a cloud service (yet),
or anything that depends on paid cloud rendering. Those are explicitly deferred (see §14) and the
architecture is shaped so they can be added without a rewrite.

**Design constraints from the brief, treated as hard requirements:**

| Constraint | Consequence for the design |
|---|---|
| Runs locally, FOSS, no cloud render, no paid APIs unless essential | Renderer is FFmpeg + Remotion (local). LLM is the *only* optional network hop, behind a provider interface, and can be replaced by a local model or a rule-based fallback. |
| Modular — every feature its own module | Feature modules are pure "plan → filtergraph/composition fragment" contributors with no knowledge of each other. |
| **AI never edits video directly — it emits an Edit Plan; the renderer executes it** | Hard wall between *intelligence* (produces JSON) and *execution* (consumes JSON). This is the spine of the whole system (§2). |

---

## 2. The one architectural decision that matters

Everything hinges on this separation:

```
        ┌─────────────────────────┐        ┌──────────────────────────┐
        │      INTELLIGENCE        │        │        EXECUTION         │
        │  (non-deterministic)     │  JSON  │     (deterministic)      │
        │  analysis + LLM director │ ─────▶ │  validate → compile →    │
        │  → EditPlan (declarative)│  only  │  render → encode         │
        └─────────────────────────┘        └──────────────────────────┘
```

The AI's *only* output is a **declarative Edit Plan** (versioned JSON). The renderer consumes
**only** that JSON. Nothing else crosses the wall. Why this is worth protecting religiously:

- **Determinism & reproducibility.** Same plan + same inputs → byte-comparable* output. Randomness
  (e.g. camera shake) is seeded and the seed lives *in the plan*. (\*modulo encoder non-determinism,
  which we pin — see ROADMAP risks.)
- **Testability without rendering.** We can unit-test that "silence removal" produces the right
  cuts by asserting on the plan, in milliseconds, with zero FFmpeg.
- **Provider independence.** Claude, OpenAI, Gemini, Ollama, or a hand-written rule engine all
  produce the same artifact. Swapping the brain never touches the renderer.
- **Human-in-the-loop.** A creator (or a future timeline UI) can open the plan, nudge a caption,
  delete a cut, change the color preset, and re-render — no AI round-trip.
- **Cheap iteration.** Analysis is expensive and cacheable; rendering from a tweaked plan is cheap.
- **Safety.** The renderer trusts nothing. Every plan is validated against a schema and a semantic
  linter *before* a single frame is touched. A hallucinated or malformed plan fails fast and loud,
  never mid-encode.

**Rule we never break:** the LLM is not allowed to invent raw timestamps or pixel coordinates from
nothing. It references *analysis-derived anchors* (segment IDs, word indices, detected moments). The
compiler resolves those anchors to exact frames. This is what keeps AI creativity from producing
un-renderable garbage (see §9).

---

## 3. System overview & data flow

```
 raw.mp4
   │
   ▼
┌──────────────┐   probe (ffprobe): resolution, fps, duration, codecs
│  INGESTION   │   normalize → workspace, build fast-seek proxy (optional)
└──────┬───────┘   extract audio (wav 16k mono for ASR; wav 48k for mixing)
       │  MediaProbe, audio.wav
       ▼
┌──────────────┐   Faster-Whisper → word-level transcript
│ TRANSCRIPTION│   VAD + alignment → confident word timings
└──────┬───────┘
       │  Transcript (words, segments, confidence)
       ▼
┌──────────────┐   audio: silence regions, LUFS loudness, energy curve
│   ANALYSIS   │   text: filler words, repetition, sentence strength, sentiment, hook score
│  (Signals)   │   video (optional/OpenCV): scene cuts, face box, motion energy
└──────┬───────┘
       │  AnalysisReport (Signals — a bag of typed, ID'd anchors)
       ▼
┌──────────────┐   prompt = config + Signals (compacted)   ┌───────────────┐
│  AI DIRECTOR │ ─────────────────────────────────────────▶│ LLM PROVIDER  │
│   (agents)   │ ◀─────────────────────────────────────────│ (or rule-based│
└──────┬───────┘   EditPlan JSON  (validated + repaired)    │  fallback)    │
       │  EditPlan  (declarative, versioned)                └───────────────┘
       ▼
┌──────────────┐   schema validation (zod) + semantic lint (no overlaps,
│  COMPILER    │   anchors resolvable, captions in-bounds) → resolve anchors
│ (plan → IR)  │   to frames → lower intents into a RenderGraph / Timeline
└──────┬───────┘
       │  RenderGraph (concrete, frame-accurate IR)
       ▼
┌──────────────┐   FFmpeg backend  : cut/concat, color, audio DSP, encode
│   RENDERER   │   Remotion backend: animated captions & motion-graphics layer
│ (compositor) │   compositor      : base (ffmpeg) ⊕ overlay (remotion) → mux
└──────┬───────┘
       │
       ▼
┌──────────────┐   export preset (TikTok / Reels / Shorts): 1080×1920,
│    EXPORT    │   H.264/AAC, bitrate, faststart
└──────┬───────┘
       ▼
   final.mp4  (+ sidecars: edit-plan.json, transcript.json, report.json)
```

Every arrow is a **typed artifact written to the run workspace**, so any stage can be resumed,
inspected, cached, or replaced. The pipeline is a sequence of pure-ish stages over these artifacts,
not a monolith.

---

## 4. Layered architecture

Five layers, each depending only on the layer(s) below via typed contracts. No feature module ever
reaches sideways into another feature module.

| Layer | Responsibility | Key modules |
|---|---|---|
| **L1 Ingestion** | Probe, normalize, workspace, extract audio, proxy | `analysis/probe`, `utils/ffmpeg`, `pipeline/workspace` |
| **L2 Analysis** | Turn media into typed *Signals* | `analysis/*`, `captions/transcript` |
| **L3 Intelligence** | Signals + config → validated **EditPlan** | `agents/*`, `providers/*`, `prompts/*` |
| **L4 Compilation** | EditPlan → frame-accurate **RenderGraph** | `pipeline/compiler`, feature-module "planners" |
| **L5 Render/Export** | RenderGraph → pixels → `final.mp4` | `renderer/*`, feature-module "renderers" |

**Feature modules are two-faced by design.** Each feature (captions, color, zoom, music…) exposes:

- a **planner** side (L4): "given the plan fragment + signals, emit concrete timeline ops", and
- a **renderer** side (L5): "given concrete ops, emit an FFmpeg filter fragment *or* a Remotion
  component/props".

This is the seam that keeps the system modular: adding a feature means adding one folder with those
two faces plus a plan-schema fragment. Nothing else changes.

---

## 5. The data contracts (the spine)

These TypeScript types (mirrored by zod schemas) are the *only* coupling between modules. Get these
right and the rest is mechanical. Summarised here; the Edit Plan gets its own doc ([`EDIT_PLAN.md`](./EDIT_PLAN.md)).

```
MediaProbe        // width,height,fps,duration,vcodec,acodec,channels,rotation,hasAudio
Transcript        // words:[{ id,text,start,end,confidence }], segments:[…], language
AnalysisReport    // the "Signals" bag — every entry is an addressable ANCHOR:
  ├─ silences:   [{ id, start, end }]
  ├─ loudness:   { integratedLUFS, truePeak, range, energyCurve:[{t,rms}] }
  ├─ fillers:    [{ id, wordId, text }]                 // "um", "uh", "like"…
  ├─ repetitions:[{ id, span, note }]
  ├─ sentences:  [{ id, span, strength, sentiment }]
  ├─ moments:    [{ id, t, kind:'hook'|'strong'|'cta'|'weak', score }]
  ├─ scenes:     [{ id, start, end }]                   // optional (video)
  └─ face:       [{ t, box:[x,y,w,h] }]                 // optional (OpenCV)
EditPlan          // the AI's declarative output — see EDIT_PLAN.md (versioned)
RenderGraph       // compiled IR: ordered timeline of concrete, frame-resolved ops
RenderResult      // { outputPath, durationMs, stageTimings, warnings }
```

Design rules for contracts:

- **Anchors, not raw numbers.** Plan entries point at `moments[…]`, `silences[…]`, `words[…]` IDs
  wherever possible. The compiler is the *only* place that turns an anchor into a frame number, so
  frame math lives in exactly one place.
- **Everything is versioned.** `EditPlan.version` gates a migration table. Old plans keep rendering.
- **Time is unambiguous.** All times are seconds (float) in the contracts; the compiler converts to
  frames using `MediaProbe.fps` once, centrally. No module does its own `time*fps` rounding.

---

## 6. Module catalogue — what each exists for

Grouped by layer. "Why it exists" is the justification the brief asked for; each also lists its
public contract (in → out).

### Intelligence

- **`providers/`** — *Why:* isolate the LLM behind one `LLMProvider` interface
  (`complete(messages, {json, schema}) → text`). **All hosted models are reached through a single
  OpenRouter gateway** (OpenAI-compatible API at `https://openrouter.ai/api/v1`): Claude, GPT, and
  Gemini are just model IDs (`anthropic/…`, `openai/…`, `google/…`) passed to one
  `OpenRouterProvider`, so there is exactly one HTTP client, one auth key (`OPENROUTER_API_KEY`), and
  one JSON-mode path — no per-vendor SDKs. The interface still lets a local `OllamaProvider` (and a
  `MockProvider` for tests) slot in later without touching the director. Handles auth, retries,
  timeouts, JSON-mode/`response_format`, and token accounting.
- **`prompts/`** — *Why:* prompts are assets, not code. Versioned templates + few-shot examples +
  the JSON-schema instruction block, composable per style (default/cinematic/hormozi). Keeping them
  out of `agents/` lets us A/B and tune prompts without touching orchestration.
- **`agents/`** — *Why:* the editing *director*. Orchestrates: compact the Signals → build the prompt
  → call provider → validate/repair JSON → return `EditPlan`. Optionally decomposes into sub-analyst
  passes (hook, pacing, CTA) for long videos (map-reduce). Also hosts the **rule-based director**
  fallback so the pipeline runs end-to-end with zero API keys.

### Analysis

- **`analysis/probe`** — *Why:* nothing downstream is safe without ground-truth media facts (fps,
  rotation, sample rate). One `ffprobe` wrapper → `MediaProbe`.
- **`analysis/transcribe` + `captions/transcript`** — *Why:* word-level timing is the single most
  important signal; captions, filler removal, and cut boundaries all depend on it. Wraps
  Faster-Whisper behind a `Transcriber` interface (subprocess sidecar; see §13).
- **`analysis/audio`** — *Why:* silence, loudness (EBU R128), and an energy curve drive silence
  removal, normalization, ducking, and the "energy" the director reasons about. Pure FFmpeg
  measurement (`silencedetect`, `ebur128`), no ML.
- **`analysis/text`** — *Why:* filler detection, repetition, sentence strength, sentiment, hook
  scoring. Lexicon/heuristic first (fast, local, free); pluggable to a small model later.
- **`analysis/video` (optional, OpenCV)** — *Why:* scene cuts and face box enable auto-reframe and
  smart punch-ins. Gated behind a capability flag because native CV is a build-risk (§11).

### Feature modules (each: plan fragment + planner + renderer)

- **`captions/`** — *Why:* the headline feature. Word-level animated captions, active-word highlight,
  Alex-Hormozi style, multiple styles, custom fonts, stroke, shadow, positioning. Rendered via
  Remotion (typography + animation is its home turf).
- **`audio/`** — *Why:* normalize (loudnorm), remove silence, noise reduction (`arnndn`/`afftdn`),
  limiter, music ducking (sidechain compress). Talking-head audio quality is make-or-break.
- **`color/`** — *Why:* the six presets (Warm Cinematic, Modern Tech, High Contrast, Soft, Natural,
  Creator) + LUT support. Pure FFmpeg (`eq`, `curves`, `lut3d`). Deterministic and cheap.
- **`transitions/`** — *Why:* jump cuts, crossfades, whip pans between kept segments.
- **`effects/`** — *Why:* zoom / punch-in (`zoompan`/`scale+crop`), camera shake (seeded), emoji
  overlays, callouts, progress bar, lower thirds, CTA/outro screen, logo animation. Split by render
  home: geometric/color effects → FFmpeg; animated graphics → Remotion.

### Execution

- **`renderer/ffmpeg`** — *Why:* the fast path. Builds and executes filtergraphs for cut/concat,
  scale/crop, color, audio DSP, overlay, and final encode. Owns hardware-accel detection.
- **`renderer/remotion`** — *Why:* the motion-graphics path. Bundles a Remotion project, renders the
  (usually transparent) overlay layer or a caption-composited layer.
- **`renderer/compositor`** — *Why:* decides the strategy per plan (base-only, base⊕overlay, or
  full-Remotion) and orchestrates both backends + the final mux.
- **`renderer/export`** — *Why:* platform presets (TikTok/Reels/Shorts) — geometry, codec, bitrate,
  `+faststart`, loudness target.

### Cross-cutting

- **`pipeline/`** — *Why:* the conductor. Runs stages, manages the run **workspace**, the
  content-addressed **cache**, resume, progress events, and the **compiler** (EditPlan → RenderGraph).
- **`config/`** — *Why:* JSON config loading, defaults, the **preset registry** (style + color +
  export bundles), and schema validation of user config.
- **`schema/`** — *Why:* the zod definitions for `EditPlan`, `AnalysisReport`, config — single source
  of truth for both TS types and runtime validation; can emit JSON Schema for external tools.
- **`utils/`** — *Why:* the boring load-bearing stuff: `execa`-based FFmpeg runner with progress
  parsing, structured logging (`pino`), temp/workspace helpers, error taxonomy, hashing.
- **`cli/`** — *Why:* the user's front door. `edit input.mp4 [--preset …] [--style …]`, folder batch,
  `--dry-run` (plan only), `--from <stage>` resume.

---

## 7. Project structure

```
vide/
├─ package.json                 # pnpm, type: module, bin: vide
├─ tsconfig.json
├─ remotion/                    # standalone Remotion project (its own entry)
│  ├─ Root.tsx                  #   registered compositions
│  └─ compositions/            #   Captions, Callout, ProgressBar, LowerThird, Outro…
├─ assets/
│  ├─ fonts/                    # bundled open-license fonts
│  ├─ luts/                     # .cube LUTs per color preset
│  ├─ sfx/                      # royalty-free sound effects
│  └─ emoji/                    # twemoji set
├─ presets/                     # JSON: styles, color grades, export targets
├─ src/
│  ├─ index.ts
│  ├─ cli/                      # commander entry, arg parsing, folder batch
│  ├─ pipeline/
│  │  ├─ orchestrator.ts        # runs the stage graph
│  │  ├─ compiler.ts            # EditPlan → RenderGraph (anchor→frame resolution)
│  │  ├─ workspace.ts           # per-run temp dirs + sidecar artifacts
│  │  └─ cache.ts               # content-addressed stage cache
│  ├─ schema/                   # zod: editPlan, analysis, config  (+ JSON-schema export)
│  ├─ agents/                   # director + sub-analysts + rule-based fallback
│  ├─ providers/                # LLMProvider iface + claude/openai/gemini/mock (ollama later)
│  ├─ prompts/                  # templates, few-shots, schema-instruction block
│  ├─ analysis/                 # probe, transcribe, audio, text, video(opencv, optional)
│  ├─ captions/                 # transcript model, styles, font handling, planner+renderer
│  ├─ audio/                    # normalize, silence, denoise, limiter, ducking
│  ├─ color/                    # presets, LUT, filter builders
│  ├─ transitions/              # jump cut, crossfade, whip pan
│  ├─ effects/                  # zoom/punch-in, shake, emoji, callout, progressbar, lowerthird, outro, logo
│  ├─ renderer/
│  │  ├─ ffmpeg/                # filtergraph builder + runner + hwaccel detect
│  │  ├─ remotion/              # bundler + renderer wrapper
│  │  ├─ compositor.ts          # strategy selection + orchestration
│  │  └─ export/                # platform presets, encoder settings
│  ├─ config/                   # load, defaults, preset registry
│  └─ utils/                    # ffmpeg exec, logger, hashing, errors, time
├─ scripts/
│  └─ whisper_worker.py         # faster-whisper sidecar (JSON in/out)
├─ test/
│  ├─ fixtures/                 # tiny clips + golden plans/frames
│  └─ …
└─ docs/                        # this design set
```

---

## 8. The rendering strategy (FFmpeg + Remotion)

The single trickiest engineering choice. FFmpeg and Remotion are both "renderers" but they are good
at *opposite* things:

| | FFmpeg | Remotion |
|---|---|---|
| Cut / concat / trim | ✅ excellent | ⚠️ possible, wasteful |
| Scale / crop / reframe | ✅ | ⚠️ |
| Color grade / LUT | ✅ (`lut3d`, `curves`) | ⚠️ |
| Audio DSP (loudnorm, denoise, ducking) | ✅ the only sane option | ❌ |
| Encode / hardware accel | ✅ | ⚠️ (delegates to ffmpeg anyway) |
| Animated word-by-word captions | ⚠️ painful (`drawtext`/ASS) | ✅ its whole reason to exist |
| Callouts, progress bars, lower thirds, outro, logo motion | ⚠️ | ✅ |
| Speed on a full clip | ✅ fast | ❌ slow (headless Chromium, per-frame) |

**Decision: a two-backend compositor with per-plan strategy selection.**

- **Base render (FFmpeg):** apply cuts → reframe → color → audio mix/normalize/duck → encode a clean
  base video. Fast, hardware-accelerated, deterministic.
- **Overlay render (Remotion):** render *only* the motion-graphics layer — captions + callouts +
  progress bar + lower thirds — onto a **transparent** canvas (or over the base as a `<Video>`),
  frame-locked to the base's fps and duration.
- **Composite (FFmpeg):** `overlay` the Remotion layer onto the base and mux final audio → export.

Strategies the compositor picks between:

1. **`base-only`** — no animated graphics requested (e.g. cinematic B-roll with static color). Pure
   FFmpeg. Fastest.
2. **`base + overlay`** *(default for caption videos)* — FFmpeg base, Remotion transparent overlay,
   FFmpeg composite. Best speed/quality trade for talking-head + captions.
3. **`full-remotion`** — only when an effect genuinely needs the base *inside* the React tree
   (e.g. a warp/transition that samples video pixels). Base is passed to Remotion as `<Video>`.

Why this beats "just use Remotion for everything": rendering a 60s 1080×1920 clip end-to-end through
headless Chromium is minutes; rendering only a transparent caption layer, or better, only the frames
where captions exist, is a fraction of that — and all the heavy lifting (cutting, color, audio,
encode) stays in FFmpeg where it's fast and battle-tested.

**Frame-sync discipline:** the compiler stamps the base's exact `fps` and integer `durationInFrames`
into the Remotion render props, so the two layers can never drift. Audio lives on the FFmpeg base
only; Remotion output is video-only (or muxed silent) to avoid double audio.

---

## 9. The AI Director

The director is a *function* `(AnalysisReport, DirectorConfig) → EditPlan`, with two implementations
behind one interface:

- **`RuleBasedDirector`** — deterministic heuristics (remove silences > threshold, strip fillers,
  punch-in on top-N energy moments, captions on, color = preset, CTA at end). Ships in **M3** so the
  entire pipeline is provable end-to-end with **no API key and no network**. Also the golden baseline
  the LLM is compared against.
- **`LLMDirector`** — builds a compacted prompt from the Signals, calls the provider in JSON mode,
  validates the returned plan, and runs a bounded **repair loop** (on schema failure, feed the error
  back once or twice). Long transcripts use **map-reduce**: analyse per-segment, then a reduce pass
  composes the global plan (outro, music, overall pacing).

**Guardrails that keep AI creativity renderable:**

1. **Constrained vocabulary.** The plan schema is closed. The LLM can only choose from known effect
   types, known presets, and known anchor IDs. It cannot emit an effect the renderer doesn't have.
2. **Anchors over numbers.** Cuts/zooms/callouts reference `moments[id]` / `silences[id]` / word
   spans, not free-floating timestamps. The compiler resolves them; an unresolvable anchor is a
   validation error, not a broken render.
3. **Validate → lint → repair.** zod schema check, then a **semantic linter** (no overlapping cuts,
   captions inside video bounds, total kept duration > 0, zoom factors sane), then one repair round,
   then hard-fail with a readable reason.
4. **Determinism knob.** Temperature/seed are config; the chosen plan is cached by
   `hash(signals + prompt + model)` so re-runs are free and reproducible.

The director analyses exactly what the brief lists — hook strength, energy, long pauses, repetition,
weak sentences, strong moments, CTA, emotion, pacing — but note: most of those are computed as
**Signals in L2** and merely *surfaced* to the LLM. The LLM's job is editorial judgement
(*which* strong moment deserves a punch-in, *where* the CTA lands, *what* caption emphasis), not
raw detection. This keeps the expensive/creative LLM focused and the cheap/deterministic analysis
doing the measuring.

---

## 10. Configuration & presets

Everything user-facing is JSON, layered: **built-in defaults → preset → project config → CLI flags**
(later wins). Three preset dimensions compose independently:

- **Style presets** (`--style hormozi|clean|minimal`) — caption look, effect intensity, pacing bias.
- **Color presets** (`--preset cinematic|creator|tech|…`) — the six grades + LUT reference.
- **Export presets** (`--target tiktok|reels|shorts`) — geometry (1080×1920), codec, bitrate, loudness.

A single `--preset creator` can be a *bundle* that sets all three. The preset registry lives in
`presets/*.json` so users add their own without code — the extensibility the brief demands.

---

## 11. Bottlenecks & how we defuse them

| # | Bottleneck | Why it hurts | Mitigation |
|---|---|---|---|
| 1 | **Whisper transcription** | CPU-bound; large models are slow on long clips | Faster-Whisper (CTranslate2, 4× faster than reference); model size is config; VAD to skip silence; GPU if present; **cache by audio hash** so re-runs are instant |
| 2 | **Remotion rendering** | Headless Chromium is per-frame slow | Render *only* the overlay layer, not the whole video (§8); cap overlay resolution; concurrency (`--concurrency`); only invoke when animated effects are actually in the plan |
| 3 | **Frame-accurate cutting** | Cutting on non-keyframes forces re-encode | Do all cuts in **one** filtergraph pass (`trim`/`select` + `concat`), re-encode once; avoid N stream-copies with drift |
| 4 | **Big FFmpeg filtergraphs** | Long chains = memory + CPU spikes | Split into staged passes with intermediate files where a graph gets pathological; hardware accel; keep each feature's fragment small and composable |
| 5 | **LLM latency / cost / bad JSON** | Network round-trips; malformed output stalls the run | JSON mode + zod + repair loop; **cache plans**; map-reduce long transcripts; rule-based fallback means the LLM is never on the critical path for "does it work at all" |
| 6 | **OpenCV native bindings** | `opencv4nodejs` build friction across platforms | CV is **optional**, capability-gated. Prefer FFmpeg scene detection first; run heavier CV as a **Python sidecar** (same pattern as Whisper), not an in-process native dep |
| 7 | **Long-video memory** | Loading whole video/audio into memory OOMs | Stream everything; segment-process; never buffer full media; work off the proxy for analysis |
| 8 | **Disk / temp artifact bloat** | Intermediates are large; many runs fill disk | Per-run workspace with explicit cleanup; content-addressed cache with size caps; `--keep-temp` opt-in only |
| 9 | **Encoder non-determinism** | Breaks reproducibility/golden tests | Pin encoder + preset + threads for test renders; assert on plan/graph (deterministic) for most tests, frame-hash only a few golden renders |

---

## 12. Improvements beyond the brief

Things worth building in early because retrofitting them is painful:

- **Proxy workflow** — analyse and preview against a low-res, fast-seek proxy; only the *final* pass
  hits full resolution. Massive iteration-speed win.
- **`--dry-run` / storyboard** — emit the Edit Plan + a lightweight visual storyboard (thumbnails at
  each cut/effect) *without* a full render, so the creator approves the edit decisions before paying
  for the render.
- **Content-addressed cache across stages** — key each stage on `hash(inputs + params)`; changing the
  color preset shouldn't re-transcribe.
- **Plan diffing & re-render** — persist the plan; a human edits it; re-render only the affected
  spans. Foundation for the future timeline UI.
- **Regression harness** — tiny fixture clips + golden plans; frame-hash a couple of golden renders.
  This is how we edit "thousands of videos" without fear.
- **Structured, staged telemetry** — per-stage timings and a progress event stream (the CLI shows a
  spinner; a future server streams it to a UI).
- **Capability detection** — probe for NVENC/VAAPI/VideoToolbox, GPU, OpenCV, python, and degrade
  gracefully with clear warnings instead of hard crashes.

---

## 13. Recommended libraries (and why)

| Concern | Pick | Why this over alternatives |
|---|---|---|
| Language/build | **TypeScript**, `tsup` (build), `tsx` (dev) | Brief-mandated TS; `tsup`/`tsx` are the low-config esbuild-based standard |
| CLI | **commander** + `picocolors` + `ora` | Mature, typed, tiny; yargs is heavier for no gain here |
| Validation / types | **zod** | One source of truth → TS types *and* runtime validation *and* JSON-Schema export. Non-negotiable for the plan contract |
| FFmpeg invocation | **`execa`** (spawn ffmpeg/ffprobe directly) | Complex filtergraphs outgrow `fluent-ffmpeg`'s abstraction fast; direct args + a thin builder is clearer and debuggable. Parse `-progress` for events |
| FFmpeg binary | **system ffmpeg** (documented install), `ffmpeg-static` as fallback | System build unlocks hardware accel + full filter set; static binary guarantees it *runs* everywhere |
| Transcription | **Faster-Whisper** via a **Python sidecar** (`scripts/whisper_worker.py`, JSON I/O) | Best speed/accuracy/word-timestamps locally, free. Sidecar keeps native ML out of the Node process. Alt adapter: `whisper.cpp` bindings for pure-Node installs — both behind one `Transcriber` interface |
| Motion graphics | **Remotion** (`@remotion/bundler`, `@remotion/renderer`) | React-driven, frame-accurate typography/animation; the right tool for animated captions & graphics |
| Fonts (in Remotion) | `@remotion/google-fonts` + bundled open fonts | Deterministic, offline, licensable |
| LLM gateway | **OpenRouter** via the `openai` SDK (`baseURL=https://openrouter.ai/api/v1`); `ollama` later | One OpenAI-compatible endpoint fronts Claude/GPT/Gemini/etc. — model is just a string ID. One client, one key, one JSON-mode path; unified behind our `LLMProvider`. Local Ollama added later as a second provider |
| Loudness / silence / denoise | **FFmpeg filters** (`loudnorm`, `ebur128`, `silencedetect`, `afftdn`/`arnndn`) | EBU R128 done right, local, free — no ML needed for audio cleanup |
| Text analysis | lexicon + light libs (`sentiment`, `compromise` if needed) | Filler/repetition are heuristic; keep the dependency surface small and offline |
| Concurrency | `p-queue`, `p-limit` | Bound Remotion/FFmpeg parallelism to core count |
| Logging | **pino** | Fast structured logs; pretty-print in dev |
| Testing | **vitest** + `execa` integration + frame hashing | Fast, ESM-native; plan-level tests dominate, render tests are few |
| Video CV (optional) | **Python sidecar (OpenCV)**, or FFmpeg scene detect first | Avoid `opencv4nodejs` build pain on the default path |

---

## 14. Extensibility — how future features slot in

The brief's "future features" map cleanly onto the existing seams — none requires re-architecting:

| Future feature | Where it plugs in | Notes |
|---|---|---|
| Face tracking / auto-reframe | `analysis/video` (Signal) + `effects` reframe planner | Face box already in the contract; reframe becomes a crop keyframe track |
| Eye-contact correction | new `effects` renderer (model sidecar) | Sidecar pattern; opt-in capability |
| Auto B-roll | `agents` emits `bRoll[]` (already in plan) + an asset resolver module | Needs an asset source; renderer overlays via FFmpeg |
| AI thumbnails / titles / hashtags / descriptions | new `agents` post-pass over transcript + a render target | Reuse providers + prompts; output sidecars, not video |
| Brand kits / template system | `config` preset bundles + `presets/` JSON | Already the mechanism; add fonts/logo/color as a named kit |
| Batch rendering | `cli` folder mode + `p-queue` (M9) | Already scoped |
| GPU acceleration | `renderer/ffmpeg` hwaccel detection + Remotion concurrency | Capability-gated |
| Cloud rendering | swap `renderer` orchestration for a job queue; plan is already portable JSON | The plan/renderer split is exactly what makes this a config change, not a rewrite |
| Timeline editor | a UI over the persisted **EditPlan** + re-render | The plan *is* the editable timeline model |

The recurring pattern: **new intelligence → extend the plan schema + a prompt; new capability →
add a feature module (planner + renderer) + assets; new scale/target → swap orchestration, not
contracts.** That is the entire point of the plan/renderer wall.
