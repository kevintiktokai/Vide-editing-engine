# Vide — AI Video Editing Engine

> **An AI editing *director* for talking-head vertical video.** You give it `raw.mp4`; it returns a
> polished Reel / TikTok / Short — cuts, captions, zooms, color, music, and motion graphics — with
> minimal human input. Local-first, FOSS, no cloud rendering, no paid APIs unless you choose one.

This is **not** a general-purpose video editor. It does one thing well: turn raw talking-head footage
into engaging short-form content, automatically.

---

## Status

🟢 **Working end-to-end (M0–M4).** `raw.mp4 → final.mp4` runs today: probe → transcribe →
analyze → **Edit Plan** → compile → render, producing a polished 1080×1920 vertical with silences
removed, punch-in zooms, burned-in animated captions, and color grading — driven offline by the
rule-based director (no API key needed) or by an LLM via OpenRouter.

| Layer | State |
|---|---|
| Ingestion, transcription (Faster-Whisper sidecar + mock), analysis signals | ✅ implemented |
| Edit Plan schema + validation + semantic lint + compiler (anchor→frame) | ✅ implemented |
| Directors: rule-based (offline) + LLM (OpenRouter, repair loop, fallback) | ✅ implemented |
| Renderer: FFmpeg base (cuts, reframe, color, punch-ins, ASS captions, audio) + export presets | ✅ implemented |
| Effects (M8): background music + sidechain **ducking**, SFX, emoji overlays, callouts, lower-thirds, progress bar, camera shake, outro/CTA | ✅ implemented |
| **Premium color**: correction (exposure/WB/tint) → creative grade in a 10-bit working space (no banding), three-way split-toning + skin-safe vibrance, `.cube` LUTs (tetrahedral + intensity blend), Rec.709-tagged output, quality-tiered encode | ✅ implemented |
| **Shot-scoped grading**: analysis splits the source into `camera` / `screen` shots; the creative look is scoped to real footage so screen recordings keep neutral UI whites (one pass, via FFmpeg `enable=` gates) | ✅ implemented |
| Remotion overlay backend (M6): animated **word-pop** captions + graphics, transparent ProRes 4444 overlay composited over the FFmpeg base (`--remotion`) | ✅ implemented |
| Face tracking / **auto-reframe** (M10): OpenCV sidecar detects faces; the vertical crop follows the subject (`--reframe face\|auto`) | ✅ implemented |
| **Auto B-roll** (M10): full-frame cutaways at strong moments, resolved from a local library (`--broll`) | ✅ implemented |
| **AI titles / hashtags / descriptions** (M10): metadata sidecar via OpenRouter + offline rule-based fallback (`vide metadata`) | ✅ implemented |
| CLI (`edit`/`plan`/`analyze`/`metadata`/`doctor`/`presets`), batch, caching, config/presets | ✅ implemented |
| AI thumbnails, brand kits, timeline editor, cloud rendering | 🟡 scaffolded / future (see roadmap M10+) |

The design docs the code was built against:

| Document | What's in it |
|---|---|
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Full architecture: layers, modules, rendering strategy, bottlenecks, improvements, library picks, extensibility |
| [`docs/EDIT_PLAN.md`](./docs/EDIT_PLAN.md) | The Edit Plan JSON contract — the spine between the AI and the renderer |
| [`docs/ROADMAP.md`](./docs/ROADMAP.md) | Milestones (M0–M10+), per-module complexity, risks |

## Quickstart

```bash
pnpm install
pnpm build
node dist/cli/index.js doctor          # check ffmpeg / python / whisper / GPU / OpenRouter

# offline, no API key, no Python needed (mock transcript):
node dist/cli/index.js edit input.mp4 --mock --preset creator -o out.mp4

# real transcription (needs `pip install faster-whisper`):
node dist/cli/index.js edit input.mp4 --preset hormozi

# let an LLM direct the edit (needs OPENROUTER_API_KEY):
node dist/cli/index.js edit input.mp4 --director llm --model anthropic/claude-sonnet-4

# just see the plan, no render:
node dist/cli/index.js plan input.mp4 --mock

# animated word-pop captions via the Remotion overlay backend:
node dist/cli/index.js edit input.mp4 --preset hormozi --remotion

# face-tracking auto-reframe + auto b-roll cutaways:
node dist/cli/index.js edit input.mp4 --reframe auto --broll

# just the title / hashtags / description:
node dist/cli/index.js metadata input.mp4

# drop a slate or post-roll chatter without touching the director:
node dist/cli/index.js edit input.mp4 --trim "0-70.6"
```

**Mixed footage.** When a clip cuts between a talking head and a screen recording, a
creative grade is scoped automatically: analysis classifies each span as `camera` or
`screen`, and the director gives screen shots a near-neutral look so a warm split-tone
never tints the UI. Inspect it under `colorGrade.shots` in `edit-plan.json`.

Auto-reframe needs `pip install 'opencv-python-headless<5'` (a frontal-face cascade is
bundled in `assets/models`). Auto b-roll draws from your own clips in `assets/broll`
(see its README). Both degrade gracefully — no face or no clip just falls back.

Two caption engines: the default **FFmpeg** path burns word-synced ASS captions (fast,
zero extra deps); `--remotion` renders an animated transparent overlay (word-pop, springs)
and composites it over the base. Remotion needs the optional deps (installed by default) and
a **chrome-headless-shell** (auto-detected from `PLAYWRIGHT_BROWSERS_PATH`, or set `VIDE_CHROME`);
if unavailable it falls back to the FFmpeg path with a warning.

Every run writes inspectable sidecars (`transcript.json`, `report.json`, `edit-plan.json`,
`render-graph.json`, `captions.ass`) into the run workspace — pass `--keep-temp` to retain them.

---

## The core idea

```
        INTELLIGENCE                                 EXECUTION
   analysis + AI director   ── Edit Plan (JSON) ──▶   validate → compile → render → encode
   (non-deterministic)          the ONLY contract     (deterministic, FFmpeg + Remotion)
```

**The AI never touches pixels.** It produces a declarative **Edit Plan** (JSON). A deterministic
engine executes that plan. This one wall is what makes the system reproducible, testable,
provider-independent, human-editable, and cheap to iterate on. See
[`ARCHITECTURE.md` §2](./docs/ARCHITECTURE.md#2-the-one-architectural-decision-that-matters).

## Pipeline at a glance

```
raw.mp4 → extract audio → Faster-Whisper transcript → analyze (Signals)
        → AI Director → Edit Plan (JSON) → compile → render (FFmpeg ⊕ Remotion) → final.mp4
```

## Intended CLI

```bash
vide edit input.mp4                     # sensible defaults
vide edit input.mp4 --preset creator    # style + color + export bundle
vide edit input.mp4 --preset cinematic
vide edit input.mp4 --style hormozi     # caption style
vide edit folder/                       # batch
vide edit input.mp4 --dry-run           # Edit Plan + storyboard, no render
vide edit input.mp4 --director rule     # offline, no LLM key required
vide doctor                             # detect ffmpeg / python / GPU capabilities
```

## Tech stack

TypeScript · Node.js · FFmpeg · Remotion · Faster-Whisper · LLMs via **OpenRouter**
(one gateway for Claude / GPT / Gemini; local Ollama later) · optional OpenCV · JSON config · pnpm.

---

## Project layout

```
src/
  cli/         commander entry + commands           schema/    zod contracts (EditPlan, Analysis, config)
  pipeline/    orchestrator, compiler, cache, ws    agents/    rule + LLM directors
  analysis/    probe, transcribe, audio, text       providers/ OpenRouter gateway + mock
  renderer/    ffmpeg base, compositor, export      prompts/   director prompt + schema instruction
  captions/    ASS generator + styles               color/     grade presets + filters
  audio/       normalize/limiter filters            config/    layered loader + preset bundles
  utils/       ffmpeg exec, intervals, time, ...
scripts/whisper_worker.py   presets/*.json   assets/{fonts,luts,sfx,emoji,music}
```

## What's next (roadmap)

Implemented through M10: the full FFmpeg effects suite (M8), the Remotion overlay backend (M6),
face-tracking auto-reframe, auto B-roll, and AI titles/hashtags/descriptions. Still open: AI
thumbnails, brand kits, a timeline editor over the persisted Edit Plan, and batch/cloud scale —
see [`docs/ROADMAP.md`](./docs/ROADMAP.md). The plan/renderer wall means new intelligence extends
the schema + a prompt, and new capability adds a feature module — never a rewrite.

`scripts/whisper_worker.py` (transcription) and `scripts/face_worker.py` (face detection) are the
two Python sidecars; everything else is TypeScript. `assets/{models,broll,fonts,luts,sfx,music,emoji}`
hold the optional local assets.
