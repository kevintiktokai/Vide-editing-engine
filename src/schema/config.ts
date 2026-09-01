import { z } from 'zod';
import { CaptionStyle, ColorPreset, ExportTarget } from './editPlan.js';

/**
 * User-facing configuration. Resolved by layering:
 * built-in defaults -> preset bundle -> project config file -> CLI flags.
 */

export const WhisperConfigSchema = z.object({
  model: z.enum(['tiny', 'base', 'small', 'medium', 'large-v3']).default('base'),
  computeType: z.enum(['int8', 'int8_float16', 'float16', 'float32']).default('int8'),
  language: z.string().nullable().default(null), // null = autodetect
});

export const ProviderConfigSchema = z.object({
  /** Which director drives the edit. `rule` needs no network/key. */
  director: z.enum(['rule', 'llm']).default('rule'),
  /** OpenRouter model id, e.g. "anthropic/claude-sonnet-4". */
  model: z.string().default('anthropic/claude-sonnet-4'),
  temperature: z.number().min(0).max(2).default(0.4),
  maxTokens: z.number().int().positive().default(8000),
});

export const VideConfigSchema = z.object({
  /** Named bundle applying style+color+export together (e.g. "creator"). */
  preset: z.string().default('creator'),
  captionStyle: CaptionStyle.default('clean'),
  colorPreset: ColorPreset.default('natural'),
  exportTarget: ExportTarget.default('tiktok'),
  removeSilence: z.boolean().default(true),
  removeFillers: z.boolean().default(true),
  addCaptions: z.boolean().default(true),
  /** Allow the dimmed CTA end screen. When false the outro is stripped from any plan. */
  addOutro: z.boolean().default(true),
  /** Vertical reframing: 'static' centre-crop, 'face' always-track, 'auto' track when a face is found. */
  reframe: z.enum(['static', 'face', 'auto']).default('static'),
  /** Insert b-roll cutaways at strong moments (from the local assets/broll library). */
  autoBroll: z.boolean().default(false),
  /** Generate a title / hashtags / description sidecar (metadata.json). */
  generateMetadata: z.boolean().default(true),
  /** Encode quality/speed: 'high' (premium, slow), 'balanced', or 'fast' (previews). */
  quality: z.enum(['fast', 'balanced', 'high']).default('high'),
  /**
   * Restrict the edit to a source range, in seconds. Applied to whatever the director
   * plans, so slates and post-roll chatter never reach the cut regardless of director.
   */
  trim: z
    .object({ startSec: z.number().nonnegative().default(0), endSec: z.number().positive().nullable().default(null) })
    .default({ startSec: 0, endSec: null }),
  /** Transcript phrase corrections (ASR mishears): { "wrong phrase": "right phrase" }. */
  corrections: z.record(z.string()).default({}),
  /** How overlay graphics render: 'ffmpeg' (ASS + filters) or 'remotion' (animated). */
  overlayEngine: z.enum(['ffmpeg', 'remotion']).default('ffmpeg'),
  whisper: WhisperConfigSchema.default({}),
  provider: ProviderConfigSchema.default({}),
  /** Where run workspaces are created. */
  workDir: z.string().default('.vide'),
  /** Keep intermediate artifacts after a successful render. */
  keepTemp: z.boolean().default(false),
});
export type VideConfig = z.infer<typeof VideConfigSchema>;
export type VideConfigInput = z.input<typeof VideConfigSchema>;
