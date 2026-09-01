/**
 * A compact, human-readable description of the Edit Plan the model must emit.
 * We deliberately hand-write this rather than dumping the full JSON Schema: it is
 * shorter, cheaper in tokens, and easier for the model to follow. The real zod
 * schema is still the enforcement layer — anything off-spec is rejected/repaired.
 */
export const EDIT_PLAN_INSTRUCTION = `Return a JSON object with this shape (all fields optional; omit what you don't need):

{
  "version": "1.0",
  "meta": { "director": "llm", "seed": <int> },
  "cuts": [ { "keep": { "from": <ANCHOR>, "to": <ANCHOR> }, "reason": "remove-silence|filler|weak-sentence|manual|trim" } ],
  "zoomEffects": [ { "at": <ANCHOR>, "kind": "punch-in|slow-zoom", "scale": 1.0-2.0, "durationSec": <num>, "ease": "linear|easeIn|easeOut|easeInOut" } ],
  "cameraShake": [ { "at": <ANCHOR>, "intensity": 0-1, "durationSec": <num> } ],
  "captions": {
    "enabled": true, "style": "hormozi|clean|minimal|karaoke", "font": "<name>",
    "position": "upper|center|lower-third", "uppercase": <bool>,
    "activeWordHighlight": { "color": "#RRGGBB", "scale": 1.0-2.0 },
    "maxWordsPerCard": 1-12,
    "emphasis": [ { "word": "w_<n>", "effect": "pop|shake|color" } ]
  },
  "callouts": [ { "at": <ANCHOR>, "text": "<short>", "style": "badge|banner|arrow", "position": "upper|center|lower-third", "durationSec": <num> } ],
  "emojiOverlays": [ { "at": <ANCHOR>, "emoji": "🔥", "durationSec": <num> } ],
  "soundEffects": [ { "at": <ANCHOR>, "sfx": "whoosh|pop|ding|swoosh|riser|impact", "gainDb": <num> } ],
  "music": { "track": "<name>|null", "gainDb": <num>, "duck": { "enabled": <bool> } },
  "colorGrade": {
    "preset": "warm-cinematic|modern-tech|high-contrast|soft|natural|creator|none", "intensity": 0-1,
    "shots": [ { "from": <ANCHOR>, "to": <ANCHOR>, "preset": "<as above>", "intensity": 0-1, "note": "<why>" } ]
  },
  "progressBar": { "enabled": <bool>, "position": "top|bottom" },
  "lowerThirds": [ { "at": <ANCHOR>, "title": "<name>", "subtitle": "<role>", "durationSec": <num> } ],
  "outro": { "enabled": <bool>, "durationSec": <num>, "cta": "<text>" }
}

An ANCHOR is one of:
  { "word": "w_12" }   -> a transcript word's timing
  { "moment": "m_3" }  -> a detected moment
  { "silence": "s_5" } -> a detected silence region
  { "shot": "sh_2" }   -> a detected shot (camera footage or a screen recording)
  { "t": 12.4 }        -> raw seconds (use sparingly)

colorGrade.shots scope a look to one span; inside it the base grade does not apply.
Use it when the clip mixes footage kinds: a creative grade flatters skin but tints a
screen recording's neutral UI, so give "screen" shots a near-neutral look instead.

CUTS define the segments to KEEP (everything outside them is dropped). If you want
the whole clip minus silences/fillers, emit keep-ranges around the good words.`;
