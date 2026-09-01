import { z } from 'zod';

/**
 * The Edit Plan — the ONLY contract between the AI/director and the renderer.
 * Declarative, versioned, closed-vocabulary. See docs/EDIT_PLAN.md.
 *
 * Anywhere a time is needed we prefer an Anchor (a reference into the analysis
 * output) over a raw number, so the compiler — not the LLM — owns frame math.
 */

export const EDIT_PLAN_VERSION = '1.0';

/** A reference the compiler resolves to an exact time/frame. */
export const AnchorSchema = z.union([
  z.object({ word: z.string() }),
  z.object({ moment: z.string() }),
  z.object({ silence: z.string() }),
  z.object({ scene: z.string() }),
  z.object({ shot: z.string() }),
  z.object({ t: z.number().nonnegative() }),
]);
export type Anchor = z.infer<typeof AnchorSchema>;

const Ease = z.enum(['linear', 'easeIn', 'easeOut', 'easeInOut']);
const Position = z.enum(['upper', 'center', 'lower-third', 'auto']);

export const CutSchema = z.object({
  keep: z.object({ from: AnchorSchema, to: AnchorSchema }),
  reason: z.enum(['remove-silence', 'filler', 'weak-sentence', 'manual', 'trim']).default('manual'),
});
export type Cut = z.infer<typeof CutSchema>;

export const ReframeSchema = z.object({
  mode: z.enum(['static', 'face', 'keyframes']).default('static'),
  keyframes: z
    .array(
      z.object({
        at: AnchorSchema,
        /** normalised crop rect [x, y, w, h] in 0..1 of the source frame. */
        crop: z.tuple([z.number(), z.number(), z.number(), z.number()]),
      }),
    )
    .default([]),
});

export const ZoomEffectSchema = z.object({
  at: AnchorSchema,
  kind: z.enum(['punch-in', 'slow-zoom']).default('punch-in'),
  scale: z.number().min(1).max(2).default(1.15),
  durationSec: z.number().positive().max(10).default(1.2),
  ease: Ease.default('easeOut'),
});
export type ZoomEffect = z.infer<typeof ZoomEffectSchema>;

export const CameraShakeSchema = z.object({
  at: AnchorSchema,
  intensity: z.number().min(0).max(1).default(0.3),
  durationSec: z.number().positive().max(5).default(0.4),
});
export type CameraShake = z.infer<typeof CameraShakeSchema>;

export const CaptionStyle = z.enum(['hormozi', 'clean', 'minimal', 'karaoke']);
export type CaptionStyleT = z.infer<typeof CaptionStyle>;

export const CaptionsSchema = z.object({
  enabled: z.boolean().default(true),
  style: CaptionStyle.default('clean'),
  font: z.string().default('Montserrat'),
  // House rule: captions sit ABOVE the speaker's head, never over the face.
  position: Position.default('upper'),
  fontSizePx: z.number().int().positive().default(90),
  color: z.string().default('#FFFFFF'),
  activeWordHighlight: z
    .object({ color: z.string().default('#FFE600'), scale: z.number().min(1).max(2).default(1.1) })
    .default({ color: '#FFE600', scale: 1.1 }),
  stroke: z
    .object({ color: z.string().default('#000000'), widthPx: z.number().nonnegative().default(8) })
    .default({ color: '#000000', widthPx: 8 }),
  shadow: z
    .object({
      color: z.string().default('#000000'),
      blur: z.number().nonnegative().default(12),
      opacity: z.number().min(0).max(1).default(0.6),
    })
    .default({ color: '#000000', blur: 12, opacity: 0.6 }),
  maxWordsPerCard: z.number().int().positive().max(12).default(4),
  uppercase: z.boolean().default(false),
  emphasis: z
    .array(z.object({ word: z.string(), effect: z.enum(['pop', 'shake', 'color']).default('pop') }))
    .default([]),
});
export type Captions = z.infer<typeof CaptionsSchema>;

export const CalloutSchema = z.object({
  at: AnchorSchema,
  text: z.string(),
  style: z.enum(['badge', 'banner', 'arrow']).default('badge'),
  position: Position.default('upper'),
  durationSec: z.number().positive().max(15).default(2),
});
export type Callout = z.infer<typeof CalloutSchema>;

export const EmojiOverlaySchema = z.object({
  at: AnchorSchema,
  emoji: z.string(),
  durationSec: z.number().positive().max(10).default(1),
  position: Position.default('auto'),
});
export type EmojiOverlay = z.infer<typeof EmojiOverlaySchema>;

export const SoundEffectSchema = z.object({
  at: AnchorSchema,
  sfx: z.enum(['whoosh', 'pop', 'ding', 'swoosh', 'riser', 'impact']),
  gainDb: z.number().default(-6),
});
export type SoundEffect = z.infer<typeof SoundEffectSchema>;

export const MusicSchema = z.object({
  track: z.string().nullable().default(null),
  gainDb: z.number().default(-18),
  duck: z
    .object({
      enabled: z.boolean().default(true),
      underVoiceDb: z.number().default(-12),
      attackMs: z.number().nonnegative().default(80),
      releaseMs: z.number().nonnegative().default(400),
    })
    .default({ enabled: true, underVoiceDb: -12, attackMs: 80, releaseMs: 400 }),
  fadeInSec: z.number().nonnegative().default(0.5),
  fadeOutSec: z.number().nonnegative().default(1),
});
export type Music = z.infer<typeof MusicSchema>;

export const ColorPreset = z.enum([
  'warm-cinematic',
  'modern-tech',
  'high-contrast',
  'soft',
  'natural',
  'creator',
  'none',
]);
export type ColorPresetT = z.infer<typeof ColorPreset>;

/**
 * Technical CORRECTION applied before the creative grade (neutralise, don't stylise):
 * exposure in stops, white balance (target Kelvin) and green/magenta tint. Neutral by
 * default, so correction is a no-op unless the AI or user dials it in.
 */
export const ColorCorrectionSchema = z.object({
  exposure: z.number().min(-3).max(3).default(0), // stops
  temperatureK: z.number().min(2000).max(12000).default(6500), // 6500 = neutral
  tint: z.number().min(-1).max(1).default(0), // + magenta / - green
});
export type ColorCorrection = z.infer<typeof ColorCorrectionSchema>;

/**
 * A grade scoped to one span of the timeline — a "shot" in colourist terms. Inside
 * its window the shot's look REPLACES the base grade entirely (it does not stack),
 * so a screen recording can stay neutral while the talking head gets the full look.
 *
 * LUTs stay a base-grade concern: a LUT is the film stock for the whole piece, and
 * blending one per-shot needs a compositing branch the timeline gate can't express.
 */
export const ColorShotSchema = z.object({
  from: AnchorSchema,
  to: AnchorSchema,
  preset: ColorPreset.default('natural'),
  intensity: z.number().min(0).max(1).default(0.85),
  correction: ColorCorrectionSchema.default({ exposure: 0, temperatureK: 6500, tint: 0 }),
  /** Free-text note for the plan reader, e.g. "screen recording — keep UI neutral". */
  note: z.string().optional(),
});
export type ColorShot = z.infer<typeof ColorShotSchema>;

export const ColorGradeSchema = z.object({
  preset: ColorPreset.default('natural'),
  /** Optional path to a .cube LUT; overrides the preset's built-in creative look. */
  lut: z.string().nullable().default(null),
  intensity: z.number().min(0).max(1).default(0.85),
  correction: ColorCorrectionSchema.default({ exposure: 0, temperatureK: 6500, tint: 0 }),
  /** Per-shot overrides. Where a shot applies, the base grade above is suppressed. */
  shots: z.array(ColorShotSchema).default([]),
});
export type ColorGrade = z.infer<typeof ColorGradeSchema>;

export const ProgressBarSchema = z.object({
  enabled: z.boolean().default(false),
  position: z.enum(['top', 'bottom']).default('top'),
  color: z.string().default('#FFE600'),
  heightPx: z.number().int().positive().default(8),
});
export type ProgressBar = z.infer<typeof ProgressBarSchema>;

export const LowerThirdSchema = z.object({
  at: AnchorSchema,
  title: z.string(),
  subtitle: z.string().optional(),
  durationSec: z.number().positive().max(20).default(3),
});
export type LowerThird = z.infer<typeof LowerThirdSchema>;

export const BRollSchema = z.object({
  at: AnchorSchema,
  query: z.string(),
  durationSec: z.number().positive().max(15).default(2.5),
  asset: z.string().nullable().default(null),
});
export type BRoll = z.infer<typeof BRollSchema>;

export const OutroSchema = z.object({
  enabled: z.boolean().default(false),
  durationSec: z.number().positive().max(15).default(3),
  cta: z.string().default('Follow for more'),
  logo: z
    .object({ asset: z.string(), animate: z.enum(['pop', 'fade', 'slide', 'none']).default('pop') })
    .nullable()
    .default(null),
});
export type Outro = z.infer<typeof OutroSchema>;

export const AudioTreatmentSchema = z.object({
  normalizeLUFS: z.number().default(-14),
  denoise: z.boolean().default(true),
  limiterTruePeakDb: z.number().default(-1),
});
export type AudioTreatment = z.infer<typeof AudioTreatmentSchema>;

export const ExportTarget = z.enum(['tiktok', 'reels', 'shorts', 'custom']);
export type ExportTargetT = z.infer<typeof ExportTarget>;

export const ExportSchema = z.object({
  target: ExportTarget.default('tiktok'),
  width: z.number().int().positive().default(1080),
  height: z.number().int().positive().default(1920),
  fps: z.number().positive().default(30),
  vcodec: z.enum(['h264', 'hevc']).default('h264'),
  bitrateKbps: z.number().int().positive().default(8000),
  faststart: z.boolean().default(true),
  /** Encode quality/speed: 'high' = slow preset + visually-lossless CRF (premium default). */
  quality: z.enum(['fast', 'balanced', 'high']).default('high'),
});
export type ExportSettings = z.infer<typeof ExportSchema>;

export const PlanMetaSchema = z.object({
  director: z.enum(['rule', 'llm']).default('rule'),
  model: z.string().optional(),
  sourceDurationSec: z.number().nonnegative().optional(),
  /** Seeds ALL randomness in the render (shake jitter, etc.) for reproducibility. */
  seed: z.number().int().default(1),
});

export const EditPlanSchema = z.object({
  version: z.literal(EDIT_PLAN_VERSION).default(EDIT_PLAN_VERSION),
  meta: PlanMetaSchema.default({ director: 'rule', seed: 1 }),
  cuts: z.array(CutSchema).default([]),
  reframe: ReframeSchema.optional(),
  zoomEffects: z.array(ZoomEffectSchema).default([]),
  cameraShake: z.array(CameraShakeSchema).default([]),
  captions: CaptionsSchema.default({}),
  callouts: z.array(CalloutSchema).default([]),
  emojiOverlays: z.array(EmojiOverlaySchema).default([]),
  soundEffects: z.array(SoundEffectSchema).default([]),
  music: MusicSchema.default({}),
  colorGrade: ColorGradeSchema.default({}),
  progressBar: ProgressBarSchema.default({}),
  lowerThirds: z.array(LowerThirdSchema).default([]),
  bRoll: z.array(BRollSchema).default([]),
  outro: OutroSchema.default({}),
  audio: AudioTreatmentSchema.default({}),
  export: ExportSchema.default({}),
});
export type EditPlan = z.infer<typeof EditPlanSchema>;

/** The plan as an author may write it — every field optional, defaults fill in. */
export type EditPlanInput = z.input<typeof EditPlanSchema>;
