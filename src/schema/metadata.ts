import { z } from 'zod';

/** Publish-ready metadata the AI can generate from the transcript (no thumbnails). */
export const VideoMetadataSchema = z.object({
  title: z.string(),
  hashtags: z.array(z.string()),
  description: z.string(),
  /** How it was produced. */
  source: z.enum(['rule', 'llm']).default('rule'),
});
export type VideoMetadata = z.infer<typeof VideoMetadataSchema>;
