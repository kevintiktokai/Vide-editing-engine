# B-roll library

Drop your own royalty-free b-roll clips here (`.mp4`/`.mov`/…). Auto b-roll
(`--broll`) inserts a full-frame cutaway at strong moments, resolving a clip by:

1. an explicit `asset` path in the Edit Plan, else
2. a `manifest.json` mapping filename → keywords, else
3. a filename keyword match.

`manifest.json` format:

```json
{
  "city-skyline.mp4": ["city", "urban", "growth", "business"],
  "typing.mp4": ["work", "laptop", "code", "focus"]
}
```

Clips are cover-cropped to the export size and looped to fill the cutaway, so any
resolution works. Nothing here is committed — the library is yours to populate.
No stock-footage API or network is used.
