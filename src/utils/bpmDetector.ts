import { guess } from "web-audio-beat-detector";

export interface BpmDetectionResult {
  bpm: number;
  offset: number;
}

export const BEATS_PER_TURN_OPTIONS: { value: number; label: string }[] = [
  { value: 64, label: "16 compases (Muy suave)" },
  { value: 32, label: "8 compases (Estándar)" },
  { value: 16, label: "4 compases (Dinámico)" },
  { value: 8, label: "2 compases (Rápido)" },
  { value: 4, label: "1 compás (Intenso)" },
];

/**
 * Convierte un tempo en BPM a velocidad angular en grados/segundo
 * según cuántos beats tarda el anillo en completar una vuelta de 360°.
 */
export function calculateRotationSpeedFromBpm(
  bpm: number,
  beatsPerTurn: number,
): number {
  if (!Number.isFinite(bpm) || bpm <= 0) return 0;
  if (!Number.isFinite(beatsPerTurn) || beatsPerTurn <= 0) return 0;
  const degPerSec = (bpm / 60) * (360 / beatsPerTurn);
  return Math.round(degPerSec * 10) / 10;
}

/**
 * Decodifica un archivo de audio y detecta su BPM usando web-audio-beat-detector.
 */
export async function detectBpmFromFile(
  file: File,
): Promise<BpmDetectionResult> {
  const AudioContextClass =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  const audioCtx = new AudioContextClass();

  try {
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    const dur = audioBuffer.duration;
    // En pistas largas analizamos un tramo central de 75s para mantener velocidad y precisión
    if (dur > 90) {
      const offsetSec = Math.max(0, Math.floor(dur * 0.2));
      const windowSec = Math.min(75, dur - offsetSec);
      try {
        const result = await guess(audioBuffer, offsetSec, windowSec, {
          minTempo: 60,
          maxTempo: 190,
        });
        return { bpm: result.bpm, offset: result.offset };
      } catch {
        // Fallback al análisis del buffer completo con rango por defecto
      }
    }

    try {
      const result = await guess(audioBuffer, {
        minTempo: 60,
        maxTempo: 190,
      });
      return { bpm: result.bpm, offset: result.offset };
    } catch {
      const result = await guess(audioBuffer);
      return { bpm: result.bpm, offset: result.offset };
    }
  } finally {
    await audioCtx.close().catch(() => {});
  }
}
