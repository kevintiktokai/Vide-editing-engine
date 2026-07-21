# Vide — AI Video Editing Engine

> **An AI editing *director* for talking-head vertical video.** You give it `raw.mp4`; it returns a
> polished Reel / TikTok / Short — cuts, captions, zooms, color, music, and motion graphics — with
> minimal human input. Local-first, FOSS, no cloud rendering, no paid APIs unless you choose one.

This is **not** a general-purpose video editor. It does one thing well: turn raw talking-head footage
into engaging short-form content, automatically.

---

## Status

🟡 **Design phase — awaiting architecture approval. No implementation code has been written yet.**

The complete design is in [`docs/`](./docs). Please review, then approve (or request changes) before
implementation begins.

| Document | What's in it |
|---|---|
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Full architecture: layers, modules, rendering strategy, bottlenecks, improvements, library picks, extensibility |
| [`docs/EDIT_PLAN.md`](./docs/EDIT_PLAN.md) | The Edit Plan JSON contract — the spine between the AI and the renderer |
| [`docs/ROADMAP.md`](./docs/ROADMAP.md) | Milestones (M0–M10+), per-module complexity, risks, and the open questions I need answered |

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

TypeScript · Node.js · FFmpeg · Remotion · Faster-Whisper · pluggable LLM providers
(Claude / OpenAI / Gemini, Ollama later) · optional OpenCV · JSON config · pnpm.

---

## Next step

Review the three design docs above. Once approved — and once the five
[open questions in the roadmap](./docs/ROADMAP.md#6-decisions-i-need-from-you-before-implementation)
are answered — implementation starts at **M0** and builds the spine up to a first real `final.mp4`
at **M4**.
