# The Edit Plan — the contract between brain and renderer

> Status: **DESIGN — awaiting approval.** This is the single most important schema in the system.
> The AI produces exactly this; the renderer consumes exactly this. See [`ARCHITECTURE.md`](./ARCHITECTURE.md) §2, §9.

The Edit Plan is a **versioned, declarative JSON document**. It describes *what the edit should be*,
never *how to render it*. It contains no FFmpeg args, no filter strings, no pixel math — only intent,
expressed against **anchors** the analysis stage produced.

## Design rules (enforced by validation)

1. **Closed vocabulary.** Every `type`/`preset`/`style` is an enum the renderer knows. The AI cannot
   name an effect that doesn't exist.
2. **Anchors, not raw time, wherever possible.** `at: { moment: "m_07" }` beats `at: 12.4`. The
   compiler resolves anchors → frames. Raw seconds are allowed only for a few top-level fields
   (music offsets, outro duration) and are still range-checked.
3. **Everything optional degrades gracefully.** An empty plan (`{ version, cuts: [] }`) renders a
   clean pass-through. Each feature array is independent.
4. **Validated in three passes** before any render: zod schema → semantic lint → bounded LLM repair.

## Top-level shape

```jsonc
{
  "version": "1.0",                 // gates migrations
  "meta": {                          // provenance, non-authoritative
    "director": "llm" | "rule",
    "model": "claude-…",
    "sourceDurationSec": 62.4,
    "seed": 12345                    // seeds ALL randomness (shake, jitter)
  },

  "cuts": [                          // segments to KEEP (everything else dropped)
    { "keep": { "from": { "word": "w_0" }, "to": { "word": "w_88" } },
      "reason": "remove-silence" | "filler" | "weak-sentence" | "manual" }
  ],

  "reframe": {                       // vertical framing / auto-crop track (optional)
    "mode": "static" | "face" | "keyframes",
    "keyframes": [ { "at": { "t": 0 }, "crop": [0.1,0,0.8,1] } ]
  },

  "zoomEffects": [                   // punch-ins & slow zooms
    { "at": { "moment": "m_03" }, "kind": "punch-in" | "slow-zoom",
      "scale": 1.15, "durationSec": 1.2, "ease": "easeOut" }
  ],

  "cameraShake": [                   // seeded, subtle
    { "at": { "moment": "m_09" }, "intensity": 0.3, "durationSec": 0.4 }
  ],

  "captions": {                      // the headline feature
    "enabled": true,
    "style": "hormozi" | "clean" | "minimal" | "karaoke",
    "font": "Montserrat",            // must resolve in assets/fonts
    "position": "center" | "lower-third" | "upper",
    "activeWordHighlight": { "color": "#FFE600", "scale": 1.1 },
    "stroke": { "color": "#000000", "widthPx": 8 },
    "shadow": { "color": "#000000", "blur": 12, "opacity": 0.6 },
    "maxWordsPerCard": 4,
    "emphasis": [ { "word": "w_42", "effect": "pop" | "shake" | "color" } ]
  },

  "callouts": [                      // text/graphic pop-ups
    { "at": { "moment": "m_05" }, "text": "3 steps", "style": "badge",
      "position": "upper", "durationSec": 2.0 }
  ],

  "emojiOverlays": [
    { "at": { "word": "w_12" }, "emoji": "🔥", "durationSec": 1.0, "position": "auto" }
  ],

  "soundEffects": [
    { "at": { "moment": "m_03" }, "sfx": "whoosh" | "pop" | "ding", "gainDb": -6 }
  ],

  "music": {                         // background bed
    "track": "upbeat_01" | null,     // from assets/… or user lib
    "gainDb": -18,
    "duck": { "enabled": true, "underVoiceDb": -12, "attackMs": 80, "releaseMs": 400 },
    "fadeInSec": 0.5, "fadeOutSec": 1.0
  },

  "colorGrade": {                    // premium grade: correction -> creative look
    "preset": "warm-cinematic" | "modern-tech" | "high-contrast" | "soft" | "natural" | "creator",
    "lut": null,                     // optional path to .cube (tetrahedral interp); intensity blends it
    "intensity": 0.85,
    "correction": {                  // technical neutralisation before the creative grade
      "exposure": 0.0,               // stops
      "temperatureK": 6500,          // white balance (6500 = neutral)
      "tint": 0.0                    // + magenta / - green
    },
    "shots": [                       // grade scoped to one span; replaces the base there
      { "from": { "shot": "sh_1" }, "to": { "shot": "sh_1" },
        "preset": "natural", "intensity": 0.3,
        "note": "screen recording — keep UI colour neutral" }
    ]
  },
  // Presets grade in a 10-bit working space (no banding), apply three-way split-toning
  // + skin-safe vibrance, and the output is dithered to Rec.709-tagged 8-bit.
  // `shots` exist because a look that flatters skin tints a screen recording's neutral
  // UI. Analysis segments the source into `camera` / `screen` shots, and the director
  // scopes the creative grade to the footage it belongs on. Each shot's filters carry an
  // FFmpeg `enable=` gate, so scoping costs no extra pass. LUTs stay whole-clip.

  "progressBar": { "enabled": true, "position": "top", "color": "#FFE600", "heightPx": 8 },

  "lowerThirds": [
    { "at": { "t": 1.0 }, "title": "Jane Doe", "subtitle": "Founder", "durationSec": 3.0 }
  ],

  "bRoll": [                         // future-facing; empty until asset resolver exists
    { "at": { "moment": "m_06" }, "query": "city timelapse", "durationSec": 2.5 }
  ],

  "outro": {                         // CTA / end screen
    "enabled": true,
    "durationSec": 3.0,
    "cta": "Follow for more",
    "logo": { "asset": "brand/logo.png", "animate": "pop" }
  },

  "audio": {                         // global audio treatment
    "normalizeLUFS": -14,            // platform loudness target
    "denoise": true,
    "limiterTruePeakDb": -1.0
  },

  "export": {                        // resolved from --target, overridable
    "target": "tiktok" | "reels" | "shorts",
    "width": 1080, "height": 1920, "fps": 30,
    "vcodec": "h264", "bitrateKbps": 8000, "faststart": true
  }
}
```

## Anchor reference forms

The compiler accepts these anchor shapes and resolves each to a frame index using `MediaProbe.fps`:

```jsonc
{ "word":   "w_42" }   // start/end of a transcript word
{ "moment": "m_03" }   // a detected moment (hook/strong/cta/weak)
{ "silence":"s_08" }   // a detected silence region
{ "scene":  "sc_02" }  // a detected scene boundary (optional/video)
{ "shot":   "sh_1"  }  // a detected shot: camera footage or a screen recording
{ "t":      12.4   }   // raw seconds — allowed, range-checked against duration
```

## Validation pipeline (before any frame renders)

1. **Schema (zod).** Types, enums, required fields, numeric ranges. Unknown effect type → reject.
2. **Semantic lint.** Kept segments are ordered and non-overlapping; total kept duration > 0; every
   anchor ID exists in the `AnalysisReport`; caption cards fit on screen; zoom scale ∈ [1.0, 2.0];
   music/outro references resolve to real assets; export geometry is sane.
3. **Repair loop (LLM only).** On failure, the exact validator error is fed back to the provider once
   or twice; then hard-fail with a human-readable report. The rule-based director is constructed to
   pass by design and skips repair.

## Why this shape

- It mirrors the brief's example plan (`cuts`, `captions`, `zoomEffects`, `soundEffects`, `music`,
  `colorGrade`, `callouts`, `bRoll`, `cameraShake`, `outro`) and extends it only where the renderer
  genuinely needs more (`reframe`, `audio`, `export`, `progressBar`, `lowerThirds`, `emojiOverlays`).
- Each block maps 1:1 to a **feature module** (`captions` → `captions/`, `colorGrade` → `color/`,
  etc.), so "add a plan field" and "add a module" are the same act.
- `version` + a migration table means today's plans still render after the schema grows.
- Because it is pure data, it can be persisted, diffed, hand-edited, cached, and — later — driven by
  a timeline UI. The plan *is* the editable project file.
