# Vide — project conventions

## Editing house rules (from the owner)

- **Captions must always sit clear of the speaker's face** — above the head
  (`position: "upper"`), never centered over a talking head. This is enforced in
  three places and must stay consistent if any of them change:
  `src/schema/editPlan.ts` (CaptionsSchema position default), `src/captions/ass.ts`
  (alignment/margins — `auto` maps to upper), `remotion/Overlay.tsx`
  (positionStyle), and the director prompt hard rule in `src/prompts/system.ts`.
- The owner's company is **Layersync AI** (one word, "Layersync"). Whisper tends to
  mishear it ("leasing AI", "layer saying AI") — renders for the owner should pass
  transcript corrections, e.g.
  `--fix "leasing=Layersync" --fix "layer saying=Layersync"`.
- **Screen recordings stay colour-neutral.** These videos routinely cut between a
  talking head and a phone/app capture. The creative grade is for the *footage* — a
  split-tone that flatters skin tints a UI's neutral whites. Analysis classifies each
  span (`camera` / `screen`) and the director scopes the look via `colorGrade.shots`;
  don't replace that with a single whole-clip grade.
- **No dimmed CTA end screen** on the owner's videos — the video should end on the
  speaker, not a gray overlay with text. Pass `--no-outro` (config `addOutro: false`);
  the orchestrator strips any outro the director adds.

## Architecture invariant

The AI never edits video. Directors emit a declarative Edit Plan (zod-validated);
the deterministic FFmpeg/Remotion renderer consumes only the compiled RenderGraph.
Keep that wall: new intelligence = schema field + prompt; new capability = feature
module (planner + renderer fragment).

## Verification

`pnpm typecheck && pnpm test && pnpm build` must be green before pushing. Renders
are verified by extracting frames (`ffmpeg -ss <t> -frames:v 1`) and looking at
them, not by trusting exit codes.
