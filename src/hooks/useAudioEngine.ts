import { useCallback, useEffect, useRef } from "react";
import type { MediaAssetSource } from "../types/studio";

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
 * Soporta tanto URLs `asset://` directas de Tauri como archivos `File` del navegador.
 */
export function useAudioEngine({
  volume,
  isMuted,
  isRecording,
  muteDuringRecord,
}: UseAudioEngineOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const graphRef = useRef<AudioGraph | null>(null);
  const ownedObjectUrlRef = useRef<string | null>(null);

  const revokeOwnedUrl = useCallback(() => {
    if (ownedObjectUrlRef.current) {
      URL.revokeObjectURL(ownedObjectUrlRef.current);
      ownedObjectUrlRef.current = null;
    }
  }, []);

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

  const loadAudioAsset = useCallback(
    (source: MediaAssetSource) => {
      const audioEl = audioRef.current;
      if (!audioEl) return;

      revokeOwnedUrl();
      if (source.revokeOnCleanup) {
        ownedObjectUrlRef.current = source.previewUrl;
      }
      audioEl.src = source.previewUrl;
      audioEl.load();
    },
    [revokeOwnedUrl],
  );

  const clearAudioFile = useCallback(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    audioEl.pause();
    audioEl.removeAttribute("src");
    audioEl.load();
    revokeOwnedUrl();
  }, [revokeOwnedUrl]);

  useEffect(() => {
    return () => {
      revokeOwnedUrl();
      if (graphRef.current) {
        graphRef.current.ctx.close().catch(() => {});
      }
    };
  }, [revokeOwnedUrl]);

  const getAudioLatency = useCallback((): number => {
    const graph = graphRef.current;
    if (!graph) return 0;
    return (graph.ctx.baseLatency || 0) + (graph.ctx.outputLatency || 0);
  }, []);

  return {
    audioRef,
    initAudioGraph,
    loadAudioAsset,
    clearAudioFile,
    getAudioLatency,
  };
}
