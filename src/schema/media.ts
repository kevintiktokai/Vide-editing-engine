import { z } from 'zod';

/** Ground-truth media facts from ffprobe. Every downstream stage trusts these. */
export const MediaProbeSchema = z.object({
  path: z.string(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** Frames per second as a decimal (e.g. 29.97). */
  fps: z.number().positive(),
  /** Container duration in seconds. */
  durationSec: z.number().nonnegative(),
  vcodec: z.string(),
  acodec: z.string().nullable(),
  hasAudio: z.boolean(),
  audioChannels: z.number().int().nonnegative(),
  audioSampleRate: z.number().int().nonnegative(),
  /** Display rotation in degrees (0/90/180/270); already-applied rotations report 0. */
  rotation: z.number().int(),
  bitRate: z.number().int().nonnegative().nullable(),
});

export type MediaProbe = z.infer<typeof MediaProbeSchema>;
