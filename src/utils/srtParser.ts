import type { LyricCue } from "../types/studio";

/**
 * Convierte un timestamp SRT/VTT (HH:MM:SS,mmm o MM:SS.mmm) a segundos.
 */
export function parseTimestampToSeconds(ts: string): number {
  const cleaned = ts.trim().replace(",", ".");
  const parts = cleaned.split(":");
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return 0;
}

/**
 * Parsea un texto en formato .SRT o .VTT a una lista ordenada de cues.
 */
export function parseSRT(rawText: string): LyricCue[] {
  const text = rawText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const blocks = text.split(/\n\s*\n/);
  const cues: LyricCue[] = [];

  for (const block of blocks) {
    const lines = block
      .trim()
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx === -1) continue;

    const timeParts = lines[timeIdx].split("-->");
    if (timeParts.length < 2) continue;

    const start = parseTimestampToSeconds(timeParts[0]);
    const endToken = timeParts[1].trim().split(/\s+/)[0];
    const end = parseTimestampToSeconds(endToken);

    const textLines = lines
      .slice(timeIdx + 1)
      .map((l) => l.replace(/<[^>]*>/g, "").trim())
      .filter(Boolean);

    if (
      textLines.length > 0 &&
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      end > start
    ) {
      cues.push({ start, end, lines: textLines });
    }
  }

  cues.sort((a, b) => a.start - b.start);
  return cues;
}

const DEMO_SRT = `1
00:00:01,000 --> 00:00:06,200
Los lyrics se ven así

2
00:00:06,800 --> 00:00:12,500
Los lyrics se ven así

3
00:00:13,000 --> 00:00:18,500
Sincronizados con tu música

4
00:00:19,000 --> 00:00:24,200
Carga tu archivo .SRT o .VTT

5
00:00:24,800 --> 00:00:29,500
Y exporta en 1080p o 4K`;

/**
 * Devuelve las letras de demostración pre-sincronizadas (30s).
 */
export function getDemoLyrics(): LyricCue[] {
  return parseSRT(DEMO_SRT);
}
