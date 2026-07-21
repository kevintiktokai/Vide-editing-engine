# Assets

Local, offline assets the renderer draws from. Kept out of the repo binary-wise so
licensing stays clean — add your own (or run the fetch script, TBD) into these dirs:

| Dir | Purpose | Notes |
|---|---|---|
| `fonts/` | Caption fonts referenced by name (e.g. `Montserrat`) | The ffmpeg `subtitles` filter resolves fonts via fontconfig; install the font or place a `.ttf`/`.otf` here and register it. Bundle only open-license fonts (SIL OFL / Apache). |
| `luts/` | `.cube` 3D LUTs for color grades | Referenced by `colorGrade.lut`. Overrides the numeric preset. |
| `sfx/` | Royalty-free sound effects | Keyed by name in `soundEffects[].sfx` (whoosh, pop, ding, …). |
| `emoji/` | Emoji PNGs (e.g. twemoji) | For `emojiOverlays`. |
| `music/` | Background music beds | Referenced by `music.track`. |

Nothing here is required for a basic render: cuts, reframe, color grading, and
burned-in captions all work with a system font. SFX / music / emoji overlays are
no-ops until their assets exist (M8).
