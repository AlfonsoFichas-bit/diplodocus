/**
 * Adelanto fijo aplicado a los subtítulos **solo al exportar**.
 *
 * 20 ms (dos centésimas de segundo) es un adelanto representable y perceptible
 * en el formato ASS que usa la exportación nativa. Mantener este valor
 * sincronizado con `EXPORT_SUBTITLE_LEAD_SEC` en
 * `src-tauri/src/ass_generator.rs`.
 *
 * ESPECIFICACIÓN DE DISEÑO: no modificar ni eliminar este valor sin instrucción
 * explícita del usuario. Ver `AGENTS.md`.
 */
export const EXPORT_SUBTITLE_LEAD_SEC = 0.02;

/**
 * Tiempo efectivo de letra para un fotograma. El lead solo debe ser distinto de
 * cero durante la exportación por MediaRecorder; la vista previa usa 0.
 */
export function resolveLyricTime(
  currentTimeSec: number,
  lyricsOffset: number,
  lyricLeadSec = 0,
): number {
  return currentTimeSec + lyricsOffset + lyricLeadSec;
}
