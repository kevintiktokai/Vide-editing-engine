# Vide — Development Roadmap, Complexity & Risks

> Status: **DESIGN — awaiting approval.** Companion to [`ARCHITECTURE.md`](./ARCHITECTURE.md) and
> [`EDIT_PLAN.md`](./EDIT_PLAN.md). Complexity is relative sizing (S/M/L/XL), not calendar time.

---

## 1. Guiding sequencing principle

Build the **spine before the features**. The order is chosen so we reach a *working end-to-end
render as early as possible* (M4), with a **rule-based director** — so the whole pipeline is proven
and testable *before* any LLM, and every feature after that is added against a system that already
runs. The LLM is deliberately *not* on the critical path to "does it work at all."

```
M0 scaffold → M1 ingest+transcribe → M2 signals → M3 plan+rule-director
        → M4 FFmpeg render (FIRST final.mp4) → M5 LLM director
        → M6 captions → M7 color → M8 effects/audio/music → M9 batch+polish → M10+ future
```

---

## 2. Milestones

Each milestone ends with a concrete, demoable artifact and its own tests.

### M0 — Foundations `[S]`
- pnpm + TS + tsup/tsx + vitest + pino + commander skeleton; `vide --version`.
- `utils/ffmpeg` exec wrapper (execa + `-progress` parsing); capability probe (ffmpeg/ffprobe/python/hwaccel).
- `pipeline/workspace` (per-run temp dirs + sidecar artifact writing).
- **Exit:** `vide doctor` prints detected capabilities; CI green.

### M1 — Ingestion & Transcription `[M]`
- `analysis/probe` → `MediaProbe`; audio extraction (16k mono ASR + 48k mix).
- `scripts/whisper_worker.py` (Faster-Whisper, JSON I/O) behind a `Transcriber` interface; cache by audio hash.
- **Exit:** `vide transcribe raw.mp4` → `transcript.json` with word-level timings.

### M2 — Analysis / Signals `[M]`
- `analysis/audio`: silence (`silencedetect`), loudness (`ebur128`), energy curve.
- `analysis/text`: filler words, repetition, sentence strength, sentiment, hook & moment scoring.
- **Exit:** `vide analyze raw.mp4` → `report.json` (the `AnalysisReport` anchor bag).

### M3 — Edit Plan + Rule Director + Providers `[L]`
- `schema/` zod for `EditPlan` + `AnalysisReport` + config; JSON-Schema export.
- `providers/` `LLMProvider` interface + `MockProvider` (real vendors deferred to M5).
- `agents/RuleBasedDirector` → produces a valid plan from Signals with **no network**.
- `pipeline/compiler`: validate → lint → resolve anchors → `RenderGraph`.
- **Exit:** `vide plan raw.mp4 --director rule` → validated `edit-plan.json`; full validation/lint suite.

### M4 — FFmpeg Renderer → first `final.mp4` `[XL]` ⭐
- `renderer/ffmpeg` filtergraph builder + runner; single-pass cut/concat (silence + filler removal).
- `audio/` normalize (loudnorm) + limiter; `renderer/export` presets (1080×1920 tiktok/reels/shorts).
- **Exit:** `vide edit raw.mp4 --director rule` → a real polished `final.mp4` (cuts + normalized audio +
  correct geometry). **The pipeline is now end-to-end.**

### M5 — LLM Director `[L]`
- `providers/` single `OpenRouterProvider` (OpenAI SDK → `openrouter.ai/api/v1`, JSON mode); model
  selected by ID (`anthropic/…`, `openai/…`, `google/…`). `MockProvider` for tests.
- `prompts/` templates + few-shots + schema-instruction block; `agents/LLMDirector` with repair loop
  and map-reduce for long transcripts; plan caching.
- **Exit:** `vide edit raw.mp4 --model anthropic/claude-...` produces an LLM-authored plan that renders; A/B vs rule baseline.

### M6 — Captions (Remotion) `[XL]` ⭐
- `remotion/` project; `captions/` planner + Remotion compositions: word-level, active-word highlight,
  Hormozi/clean/karaoke styles, stroke/shadow/position, custom fonts.
- `renderer/compositor` `base + overlay` strategy + frame-sync + composite/mux.
- **Exit:** captioned `final.mp4` with animated, synced word-level captions.

### M7 — Color grading & LUT `[M]`
- `color/` six presets via FFmpeg (`eq`/`curves`), `.cube` LUT support (`lut3d`), intensity blend.
- **Exit:** `--preset cinematic|creator|…` visibly grades; LUT files honored.

### M8 — Effects, richer audio, music `[XL]`
- `effects/`: zoom/punch-in, seeded camera shake, callouts, emoji, progress bar, lower thirds, CTA/outro, logo.
- `audio/`: noise reduction (`afftdn`/`arnndn`), music bed + **sidechain ducking**, SFX placement.
- **Exit:** the full feature set from the brief renders from a single plan.

### M9 — Batch, caching, CLI polish, docs `[M]`
- `cli/` folder mode + `p-queue`; content-addressed cross-stage cache; `--dry-run` storyboard; `--from <stage>` resume.
- Preset registry bundles (`--preset creator` = style+color+export); user docs + examples.
- **Exit:** `vide edit folder/ --preset creator` batch-renders; docs complete.

### M10+ — Future (post-approval, separate track)
- Face tracking/auto-reframe, eye-contact, auto B-roll, AI thumbnails/titles/hashtags/descriptions,
  brand kits, template system, GPU accel hardening, cloud rendering, timeline editor.
- Each is additive against existing seams (ARCHITECTURE §14).

---

## 3. Complexity estimate per module

| Module | Complexity | Primary risk | Depends on |
|---|---|---|---|
| `utils/ffmpeg`, `utils/*` | **S–M** | progress parsing edge cases | — |
| `pipeline/workspace`, `cache` | **M** | cache-key correctness | utils |
| `analysis/probe` | **S** | rotation/vfr metadata quirks | utils |
| `analysis/transcribe` (+py sidecar) | **M–L** | word-timestamp accuracy, install UX | probe |
| `analysis/audio` | **M** | filter tuning (thresholds) | utils |
| `analysis/text` | **M** | heuristic quality (fillers/hook) | transcript |
| `analysis/video` (OpenCV) | **L** | native build friction (optional) | sidecar |
| `schema/` (zod) | **M** | getting the contract right first time | — |
| `pipeline/compiler` | **L** | anchor→frame correctness, lint completeness | schema, analysis |
| `providers/` | **M** | vendor JSON-mode differences | — |
| `prompts/` | **M** | prompt quality/consistency | providers |
| `agents/RuleBasedDirector` | **M** | heuristic sensibility | schema, analysis |
| `agents/LLMDirector` | **L** | repair loop, map-reduce, cost | providers, prompts |
| `renderer/ffmpeg` | **XL** | filtergraph complexity, hwaccel, determinism | compiler |
| `renderer/remotion` | **L–XL** | Chromium render, frame-sync | compositor |
| `renderer/compositor` | **L** | strategy selection, A/V drift | both backends |
| `renderer/export` | **S–M** | per-platform quirks | ffmpeg |
| `captions/` | **XL** | animation quality + sync (headline feature) | remotion, transcript |
| `audio/` | **M–L** | ducking/denoise tuning | analysis/audio |
| `color/` | **M** | LUT correctness | ffmpeg |
| `transitions/`, `effects/` | **M each** | seeded determinism, layering order | compiler, renderers |
| `config/` presets | **M** | layering precedence | schema |
| `cli/` | **M** | batch UX, error surfacing | pipeline |

**Heaviest lifts (watch these):** `renderer/ffmpeg`, `captions/`, `effects/`, `LLMDirector`,
`compiler`. Everything else is routine given the contracts.

---

## 4. Risks & mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| **Caption↔speech desync** (Whisper word timings drift) | Med | High (it's the flagship feature) | Faster-Whisper word timestamps + VAD; optional forced-alignment pass; validate captions against transcript in the linter; golden-sync fixture test |
| **Remotion/FFmpeg A/V drift or frame mismatch** | Med | High | Compiler stamps exact fps + integer `durationInFrames` into Remotion props; audio only on FFmpeg base; overlay is video-only; composite test asserts duration equality |
| **LLM emits unrenderable / hallucinated plans** | Med | Med | Closed vocabulary + anchors-not-numbers + zod + semantic lint + bounded repair; rule-based fallback always available |
| **Native install friction** (Whisper/OpenCV/ffmpeg across OSes) | High | Med | Sidecar pattern (python isolated), `ffmpeg-static` fallback, `vide doctor` diagnostics, optional/capability-gated CV |
| **Encoder non-determinism breaks golden tests** | Med | Low–Med | Pin encoder/preset/threads for test renders; assert mostly on plan/graph (deterministic); frame-hash only a few goldens |
| **Performance at "thousands of videos" scale** | Low (now) | High (later) | Plan/renderer split already makes each render a portable job; M9 batch queue; cloud/queue is a config swap, not a rewrite (ARCH §14) |
| **Asset licensing** (fonts, music, SFX, emoji, LUTs) | Med | Med | Bundle only open/royalty-free assets; document licenses in `assets/`; user-supplied libs stay user-owned |
| **LLM cost/latency on long videos** | Med | Med | Map-reduce; plan caching by signal hash; run against proxy-derived signals; rule fallback for cost-sensitive batch |
| **Hardware-accel variance** (NVENC/VAAPI/VideoToolbox) | Med | Low | Capability-detect and degrade to software encode with a warning; never hard-require GPU |
| **Scope creep from "future features"** | High | Med | Hard gate: M0–M9 is the committed scope; M10+ is a separate track, each item additive against existing seams |

---

## 5. Definition of done (for the committed scope, M0–M9)

- `vide edit raw.mp4 --preset creator` produces a polished 1080×1920 `final.mp4` with cuts, normalized
  audio, animated captions, color grade, and at least one motion-graphic effect — from a single
  validated Edit Plan.
- The same run with `--dry-run` emits the plan + storyboard without rendering.
- Both `--director rule` (offline, no key) and `--provider claude|openai|gemini` paths work.
- Every stage writes an inspectable sidecar; re-runs hit cache.
- Test suite: plan-level unit tests dominate; a handful of golden render fixtures; `vide doctor` green.

---

## 6. Decisions I need from you before implementation

1. **Runtime baseline** — target Node 20 LTS? Assume a system FFmpeg (best) or must we ship
   `ffmpeg-static` by default?
2. **Whisper delivery** — Python sidecar (best accuracy, needs Python) vs. `whisper.cpp` bindings
   (pure Node, slightly worse timings)? I recommend the sidecar with a whisper.cpp fallback adapter.
3. **First LLM provider to wire fully** — Claude, given the environment? (Others follow the same interface.)
4. **Repo shape** — single package (recommended for now) vs. pnpm workspace splitting `remotion/` out.
5. **Asset policy** — OK to bundle a small set of open fonts / royalty-free SFX / sample LUTs in-repo,
   or keep the repo asset-free and require users to supply their own?

Once you approve the architecture and answer the above, I'll begin at **M0** and build up the spine.
