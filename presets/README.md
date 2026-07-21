# Presets

A **preset bundle** sets the three independent style dimensions at once
(caption style + color grade + export target). Built-in bundles live in
`src/config/presets.ts`; drop a `<name>.json` here to add your own — it is picked
up automatically by `--preset <name>` (a file here overrides a built-in of the
same name).

```json
{
  "captionStyle": "hormozi | clean | minimal | karaoke",
  "colorPreset": "warm-cinematic | modern-tech | high-contrast | soft | natural | creator | none",
  "exportTarget": "tiktok | reels | shorts"
}
```

Example: [`podcast.json`](./podcast.json). Run `vide presets` to list built-ins.
