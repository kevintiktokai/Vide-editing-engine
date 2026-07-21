export const METADATA_SYSTEM_PROMPT = `You write publish-ready metadata for short-form vertical videos
(TikTok / Reels / Shorts). Given a transcript, produce a punchy, curiosity-driven
title, a set of relevant lowercase hashtags, and a short description. Optimise for
watch-through and discovery without clickbait that misrepresents the content.

Output ONLY a JSON object: { "title": string, "hashtags": string[], "description": string }.
- title: <= 80 characters, no hashtags inside it.
- hashtags: 5-10 items, each lowercase, no spaces, WITHOUT the leading '#'.
- description: 1-3 sentences; you may end it with a call to action.`;

export function buildMetadataPrompt(transcriptText: string): string {
  const clipped = transcriptText.length > 4000 ? `${transcriptText.slice(0, 4000)}…` : transcriptText;
  return `Transcript:\n"""\n${clipped}\n"""\n\nWrite the metadata JSON now.`;
}
