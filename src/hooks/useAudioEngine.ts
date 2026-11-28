import { useCallback, useEffect, useRef } from "react";

interface AudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  monitorGain: GainNode;
  recordDest: MediaStreamAudioDestinationNode;
}

export interface UseAudioEngineOptions {
  volume: number;
  isMuted: boolean;
  isRecording: boolean;
  muteDuringRecord: boolean;
}

/**
 * Encapsula el elemento <audio> y el grafo de Web Audio API (sin duplicar nodos).
 * El volumen y silencio de monitoreo se controlan exclusivamente con monitorGain
 * para no silenciar la pista enviada a recordDest durante la exportación.
 */
export function useAudioEngine({
  volume,
  isMuted,
  isRecording,
  muteDuringRecord,
}: UseAudioEngineOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const graphRef = useRef<AudioGraph | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const applyMonitorGain = useCallback(
    (forceMute?: boolean) => {
      const graph = graphRef.current;
      if (!graph) return;
      const shouldMute =
        forceMute ?? (isMuted || (isRecording && muteDuringRecord));
      graph.monitorGain.gain.value = shouldMute ? 0 : volume;
    },
    [isMuted, isRecording, muteDuringRecord, volume],
  );

  useEffect(() => {
    applyMonitorGain();
  }, [applyMonitorGain]);

  const initAudioGraph = useCallback(
    async (options?: { forceMuteMonitor?: boolean }) => {
      const audioEl = audioRef.current;
      if (!audioEl) return null;

      try {
        if (!graphRef.current) {
          const AudioContextClass =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          const ctx = new AudioContextClass();
          const source = ctx.createMediaElementSource(audioEl);
          const monitorGain = ctx.createGain();
          const recordDest = ctx.createMediaStreamDestination();

          // Mantener el elemento <audio> sin mute para que recordDest reciba señal siempre
          audioEl.volume = 1;
          audioEl.muted = false;

          source.connect(monitorGain);
          monitorGain.connect(ctx.destination);
          source.connect(recordDest);

          graphRef.current = { ctx, source, monitorGain, recordDest };
        }

        if (graphRef.current.ctx.state === "suspended") {
          await graphRef.current.ctx.resume();
        }

        const shouldMute =
          options?.forceMuteMonitor ??
          (isMuted || (isRecording && muteDuringRecord));
        graphRef.current.monitorGain.gain.value = shouldMute ? 0 : volume;

        return graphRef.current;
      } catch (err) {
        console.error("Error iniciando AudioContext:", err);
        return null;
      }
    },
    [isMuted, isRecording, muteDuringRecord, volume],
  );

  const loadAudioFile = useCallback((file: File) => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    audioEl.src = url;
    audioEl.load();
  }, []);

  const clearAudioFile = useCallback(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    audioEl.pause();
    audioEl.removeAttribute("src");
    audioEl.load();

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      if (graphRef.current) {
        graphRef.current.ctx.close().catch(() => {});
      }
    };
  }, []);

  const getAudioLatency = useCallback((): number => {
    const graph = graphRef.current;
    if (!graph) return 0;
    // baseLatency = latencia inherente del pipeline de procesamiento de
    // audio (típicamente 1-3 render quanta, ~2.9-8.7 ms a 44.1 kHz).
    // outputLatency = latencia hasta la salida de hardware (no aplica
    // directamente a recordDest, pero la incluimos como margen de
    // seguridad conservador).
    return (graph.ctx.baseLatency || 0) + (graph.ctx.outputLatency || 0);
  }, []);

  return {
    audioRef,
    initAudioGraph,
    loadAudioFile,
    clearAudioFile,
    getAudioLatency,
  };
}
