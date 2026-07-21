# Test fixtures

Fixture media is git-ignored (kept out of the repo to stay lean). Regenerate a
synthetic talking-head-ish clip with silences + a filler-friendly tone track:

```bash
ffmpeg -y \
  -f lavfi -i "testsrc2=size=1280x720:rate=30:duration=8" \
  -f lavfi -i "sine=frequency=300:duration=8" \
  -af "volume=enable='between(t,2,3)+between(t,5,6)':volume=0" \
  -shortest -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac \
  test/fixtures/sample.mp4
```

Then run the pipeline end-to-end without needing Python/Whisper:

```bash
vide edit test/fixtures/sample.mp4 --mock --preset creator -o out.mp4
```

The unit test suite (`pnpm test`) does **not** need this file — it uses the
mock transcriber and hand-built fixtures, so it runs with no ffmpeg.
