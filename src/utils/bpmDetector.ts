import { guess } from "web-audio-beat-detector";
import type {
  BpmWorkerRequest,
  BpmWorkerResponse,
} from "../workers/bpmWorker";
import { estimateBpmFromMonoPcm } from "./bpmEstimator";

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

let sharedWorker: Worker | null = null;
let nextWorkerReqId = 1;

function extractAnalysisMonoWindow(audioBuffer: AudioBuffer): {
  samples: Float32Array;
  sampleRate: number;
} {
  const sr = audioBuffer.sampleRate;
  const dur = audioBuffer.duration;
  const startSec = dur > 90 ? Math.max(0, Math.floor(dur * 0.2)) : 0;
  const windowSec = dur > 90 ? Math.min(75, dur - startSec) : dur;

  const startSample = Math.min(
    audioBuffer.length,
    Math.floor(startSec * sr),
  );
  const count = Math.max(
    0,
    Math.min(audioBuffer.length - startSample, Math.floor(windowSec * sr)),
  );

  // Submuestrear a ~22.05 kHz mono para transferir 4x menos memoria al Web Worker
  const stride = sr >= 40000 ? 2 : 1;
  const outLen = Math.floor(count / stride);
  const mono = new Float32Array(outLen);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 =
    audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;

  if (ch1) {
    for (let i = 0; i < outLen; i++) {
      const idx = startSample + i * stride;
      mono[i] = (ch0[idx] + ch1[idx]) * 0.5;
    }
  } else {
    for (let i = 0; i < outLen; i++) {
      mono[i] = ch0[startSample + i * stride];
    }
  }

  return { samples: mono, sampleRate: sr / stride };
}

function runBpmWorker(
  samples: Float32Array,
  sampleRate: number,
): Promise<BpmDetectionResult> {
  if (typeof Worker === "undefined") {
    return Promise.resolve(estimateBpmFromMonoPcm(samples, sampleRate));
  }

  if (!sharedWorker) {
    sharedWorker = new Worker(
      new URL("../workers/bpmWorker.ts", import.meta.url),
      { type: "module" },
    );
  }

  const worker = sharedWorker;
  const id = nextWorkerReqId++;

  return new Promise<BpmDetectionResult>((resolve, reject) => {
    const onMessage = (ev: MessageEvent<BpmWorkerResponse>) => {
      if (ev.data.id !== id) return;
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      if (ev.data.bpm !== undefined) {
        resolve({ bpm: ev.data.bpm, offset: ev.data.offset ?? 0 });
      } else {
        reject(new Error(ev.data.error || "No se pudo estimar el BPM."));
      }
    };
    const onError = (err: ErrorEvent) => {
      worker.removeEventListener("message", onMessage);
      worker.removeEventListener("error", onError);
      reject(err.error || new Error(err.message));
    };

    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", onError);

    const payload: BpmWorkerRequest = { id, samples, sampleRate };
    // Transferir el ArrayBuffer con cero copias al hilo del Worker
    worker.postMessage(payload, [samples.buffer]);
  });
}

/**
 * Decodifica un archivo de audio (File o URL asset:// de Tauri) con OfflineAudioContext
 * (sin abrir salida de hardware) y calcula su BPM en un Web Worker dedicado.
 */
export async function detectBpmFromFile(
  source: File | string,
): Promise<BpmDetectionResult> {
  const arrayBuffer =
    typeof source === "string"
      ? await fetch(source).then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.arrayBuffer();
        })
      : await source.arrayBuffer();

  let audioBuffer: AudioBuffer;
  if (typeof OfflineAudioContext !== "undefined") {
    const offlineCtx = new OfflineAudioContext(1, 1, 44100);
    audioBuffer = await offlineCtx.decodeAudioData(arrayBuffer);
  } else {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const audioCtx = new AudioContextClass();
    try {
      audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    } finally {
      await audioCtx.close().catch(() => {});
    }
  }

  try {
    const { samples, sampleRate } = extractAnalysisMonoWindow(audioBuffer);
    return await runBpmWorker(samples, sampleRate);
  } catch {
    const result = await guess(audioBuffer, { minTempo: 60, maxTempo: 190 });
    return { bpm: result.bpm, offset: result.offset };
  }
}
