import type { AnalysisReport } from '../schema/analysis.js';
import type { Transcript } from '../schema/transcript.js';
import type { VideConfig } from '../schema/config.js';

/**
 * Compact the Signals + transcript into a token-efficient context block for the
 * director. We surface anchors (ids) alongside just enough text for editorial
 * judgement — the model decides, the analysis measured (ARCHITECTURE.md §9).
 */
export function buildDirectorContext(
  transcript: Transcript,
  report: AnalysisReport,
  config: VideConfig,
): string {
  const lines: string[] = [];

  lines.push(`## Video`);
  lines.push(`duration=${report.durationSec.toFixed(1)}s wpm=${Math.round(report.wordsPerMinute)} hookScore=${report.hookScore.toFixed(2)}`);
  lines.push('');

  lines.push(`## Preferences`);
  lines.push(
    `captionStyle=${config.captionStyle} colorPreset=${config.colorPreset} target=${config.exportTarget} ` +
      `removeSilence=${config.removeSilence} removeFillers=${config.removeFillers} captions=${config.addCaptions}`,
  );
  lines.push('');

  lines.push(`## Transcript (segments)`);
  for (const seg of transcript.segments) {
    const first = seg.wordIds[0] ?? '';
    const last = seg.wordIds[seg.wordIds.length - 1] ?? '';
    lines.push(`[${seg.id} ${first}..${last} ${seg.start.toFixed(1)}-${seg.end.toFixed(1)}s] ${seg.text}`);
  }
  lines.push('');

  if (report.moments.length) {
    lines.push(`## Moments`);
    for (const m of report.moments) {
      lines.push(`${m.id} ${m.kind} t=${m.t.toFixed(1)}s score=${m.score.toFixed(2)}${m.note ? ` (${m.note})` : ''}`);
    }
    lines.push('');
  }

  if (report.silences.length) {
    lines.push(`## Silences`);
    lines.push(
      report.silences
        .map((s) => `${s.id}=${s.start.toFixed(1)}-${s.end.toFixed(1)}s`)
        .join('  '),
    );
    lines.push('');
  }

  if (report.shots.length > 1) {
    lines.push(`## Shots (footage kind)`);
    lines.push(
      report.shots
        .map((sh) => `${sh.id}=${sh.kind} ${sh.start.toFixed(1)}-${sh.end.toFixed(1)}s`)
        .join('  '),
    );
    lines.push('');
  }

  if (report.fillers.length) {
    lines.push(`## Fillers (wordId:text)`);
    lines.push(report.fillers.map((f) => `${f.wordId}:${f.text}`).join('  '));
    lines.push('');
  }

  return lines.join('\n');
}
