import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import type {
  LyricCue,
  OverlaySettings,
  ToastType,
} from "../types/studio";
import { renderOverlayFrame } from "../utils/canvasRenderer";
import { EXPORT_SUBTITLE_LEAD_SEC } from "../utils/exportTiming";

export interface PlaybackClockSnapshot {
  progress: number;
  currentTime: number;
  duration: number;
}

export interface PlaybackClockStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => PlaybackClockSnapshot;
}

/**
 * Suscribe únicamente los componentes que muestran el reloj/scrubber (`PlaybackBar` y `REC`)
 * al estado efímero de tiempo, evitando re-renderizar `<App />`, `<Header />` y `<Sidebar />` a 60 FPS.
 */
export function usePlaybackClock(
  store: PlaybackClockStore,
): PlaybackClockSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

const INITIAL_DEMO_DURATION = 30;
const INITIAL_PROGRESS = 0.35;
const CLOCK_UI_THROTTLE_MS = 50; // ~20 Hz para React UI mientras el Canvas corre a 60+ FPS

export interface UsePlaybackControllerOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  audioRef: RefObject<HTMLAudioElement | null>;
  bgVideoRef: RefObject<HTMLVideoElement | null>;
  bgVideoReadyRef: RefObject<boolean>;
  logoImgRef: RefObject<HTMLImageElement | null>;
  bgImageRef: RefObject<HTMLImageElement | null>;
  lyricsCuesRef: RefObject<LyricCue[]>;
  settingsRef: RefObject<OverlaySettings>;
  isRecording: boolean;
  initAudioGraph: (options?: {
    forceMuteMonitor?: boolean;
  }) => Promise<unknown>;
  getAudioLatency: () => number;
  stopRecording: (cancel?: boolean) => void;
  showToast: (message: string, type?: ToastType) => void;
}

export function usePlaybackController({
  canvasRef,
  audioRef,
  bgVideoRef,
  bgVideoReadyRef,
  logoImgRef,
  bgImageRef,
  lyricsCuesRef,
  settingsRef,
  isRecording,
  initAudioGraph,
  getAudioLatency,
  stopRecording,
  showToast,
}: UsePlaybackControllerOptions) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [demoDuration, setDemoDuration] = useState(INITIAL_DEMO_DURATION);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeterministicExport, setIsDeterministicExport] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;

  useEffect(() => {
    if (!isRecording) {
      setExportProgress(0);
    }
  }, [isRecording]);

  const simRef = useRef({
    hasAudio: false,
    isPlaying: false,
    demoDuration: INITIAL_DEMO_DURATION,
    demoCurrentTime: INITIAL_DEMO_DURATION * INITIAL_PROGRESS,
    progress: INITIAL_PROGRESS,
    lastFrameTime: 0,
  });

  // Caché de CanvasRenderingContext2D para no invocar canvas.getContext("2d") a 60 FPS
  const cachedCanvasElRef = useRef<HTMLCanvasElement | null>(null);
  const cachedCtxRef = useRef<CanvasRenderingContext2D | null>(null);

  // Store externo suscribible para tiempo/progreso con limitación (~20 Hz) durante reproducción continua
  const clockInternalsRef = useRef<{
    snapshot: PlaybackClockSnapshot;
    listeners: Set<() => void>;
    lastNotifyMs: number;
    lastExportPct: number;
  }>({
    snapshot: {
      progress: INITIAL_PROGRESS,
      currentTime: INITIAL_DEMO_DURATION * INITIAL_PROGRESS,
      duration: INITIAL_DEMO_DURATION,
    },
    listeners: new Set(),
    lastNotifyMs: 0,
    lastExportPct: -1,
  });

  const publishClock = useCallback(
    (
      progress: number,
      currentTime: number,
      duration: number,
      immediate = false,
    ) => {
      const store = clockInternalsRef.current;
      const prev = store.snapshot;
      const unchanged =
        Math.abs(prev.progress - progress) < 1e-5 &&
        Math.abs(prev.currentTime - currentTime) < 1e-4 &&
        Math.abs(prev.duration - duration) < 1e-4;

      if (unchanged && !immediate) return;

      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      if (!immediate && now - store.lastNotifyMs < CLOCK_UI_THROTTLE_MS) {
        return;
      }

      store.lastNotifyMs = now;
      store.snapshot = { progress, currentTime, duration };
      store.listeners.forEach((fn) => fn());

      if (isRecordingRef.current) {
        const pct = Math.round(progress * 100);
        if (pct !== store.lastExportPct) {
          store.lastExportPct = pct;
          setExportProgress(progress);
        }
      } else if (store.lastExportPct !== -1) {
        store.lastExportPct = -1;
      }
    },
    [],
  );

  const playbackClockRef = useRef<PlaybackClockStore>({
    subscribe: (listener) => {
      const listeners = clockInternalsRef.current.listeners;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => clockInternalsRef.current.snapshot,
  });

  const syncPlaybackState = useCallback(
    (immediate = true) => {
      const audioEl = audioRef.current;
      const sim = simRef.current;

      if (sim.hasAudio && audioEl) {
        const dur = Number.isFinite(audioEl.duration) ? audioEl.duration : 0;
        const cur = audioEl.currentTime || 0;
        const ratio = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
        sim.progress = ratio;
        publishClock(ratio, cur, dur, immediate);
      } else {
        const dur = sim.demoDuration;
        const cur = sim.demoCurrentTime;
        const ratio = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
        sim.progress = ratio;
        publishClock(ratio, cur, dur, immediate);
      }
    },
    [audioRef, publishClock],
  );

  const setNativeExportProgress = useCallback(
    (progressRatio: number, timeSec: number, durSec: number) => {
      const clamped = Math.max(0, Math.min(1, progressRatio));
      simRef.current.progress = clamped;
      publishClock(clamped, timeSec, durSec, true);
    },
    [publishClock],
  );

  // Bucle principal de animación Canvas 2D: se detiene por completo durante exportación nativa FFmpeg
  useEffect(() => {
    if (isDeterministicExport) {
      simRef.current.lastFrameTime = 0;
      return;
    }

    let rafId = 0;

    const loop = (timestamp: number) => {
      const sim = simRef.current;
      if (!sim.lastFrameTime) sim.lastFrameTime = timestamp;
      const dt = Math.min(0.1, (timestamp - sim.lastFrameTime) / 1000);
      sim.lastFrameTime = timestamp;

      const audioEl = audioRef.current;

      if (sim.hasAudio) {
        if (sim.isPlaying && audioEl) {
          syncPlaybackState(false);
        }
      } else if (sim.isPlaying) {
        sim.demoCurrentTime += dt;
        if (sim.demoCurrentTime >= sim.demoDuration) {
          sim.demoCurrentTime = sim.demoDuration;
          syncPlaybackState(true);
          if (isRecordingRef.current) {
            sim.isPlaying = false;
            setIsPlaying(false);
            stopRecording(false);
          } else {
            sim.demoCurrentTime = 0;
          }
        } else {
          syncPlaybackState(false);
        }
      }

      const canvas = canvasRef.current;
      if (canvas !== cachedCanvasElRef.current) {
        cachedCanvasElRef.current = canvas;
        cachedCtxRef.current =
          canvas?.getContext("2d", { alpha: true }) ?? null;
      }

      const ctx = cachedCtxRef.current;
      if (canvas && ctx) {
        const curSettings = settingsRef.current;
        const rawTime = sim.hasAudio
          ? audioEl?.currentTime || 0
          : sim.demoCurrentTime;
        const latencyCompensation = isRecordingRef.current
          ? getAudioLatency()
          : 0;
        const currentTimeSec = Math.max(0, rawTime - latencyCompensation);

        renderOverlayFrame(ctx, {
          width: canvas.width,
          height: canvas.height,
          settings: curSettings,
          logoImg: logoImgRef.current,
          bgImage: bgImageRef.current,
          bgVideoEl: bgVideoRef.current,
          bgVideoReady: bgVideoReadyRef.current,
          lyricsCues: lyricsCuesRef.current,
          progress: sim.progress,
          currentTimeSec,
          // Solo el fallback MediaRecorder graba este canvas en vivo.
          lyricLeadSec: isRecordingRef.current ? EXPORT_SUBTITLE_LEAD_SEC : 0,
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [
    audioRef,
    bgImageRef,
    bgVideoReadyRef,
    bgVideoRef,
    canvasRef,
    getAudioLatency,
    isDeterministicExport,
    logoImgRef,
    lyricsCuesRef,
    settingsRef,
    stopRecording,
    syncPlaybackState,
  ]);

  const handleTogglePlayPause = useCallback(async () => {
    const sim = simRef.current;
    const audioEl = audioRef.current;

    if (sim.hasAudio && audioEl) {
      await initAudioGraph();
      if (audioEl.paused) {
        try {
          await audioEl.play();
          sim.isPlaying = true;
          setIsPlaying(true);
          if (
            settingsRef.current.bgMode === "video" &&
            bgVideoReadyRef.current
          ) {
            bgVideoRef.current?.play().catch(() => {});
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          showToast("No se pudo reproducir el audio: " + msg, "error");
        }
      } else {
        audioEl.pause();
        if (settingsRef.current.bgMode === "video" && bgVideoReadyRef.current) {
          bgVideoRef.current?.pause();
        }
        sim.isPlaying = false;
        setIsPlaying(false);
        syncPlaybackState(true);
      }
    } else {
      if (!sim.isPlaying && sim.demoCurrentTime >= sim.demoDuration) {
        sim.demoCurrentTime = 0;
      }
      const nextPlaying = !sim.isPlaying;
      sim.isPlaying = nextPlaying;
      setIsPlaying(nextPlaying);
      if (!nextPlaying) {
        syncPlaybackState(true);
      }
      if (settingsRef.current.bgMode === "video" && bgVideoReadyRef.current) {
        if (nextPlaying) {
          bgVideoRef.current?.play().catch(() => {});
        } else {
          bgVideoRef.current?.pause();
        }
      }
    }
  }, [
    audioRef,
    bgVideoReadyRef,
    bgVideoRef,
    initAudioGraph,
    settingsRef,
    showToast,
    syncPlaybackState,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(tag)) return;
      e.preventDefault();
      void handleTogglePlayPause();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleTogglePlayPause]);

  const handleRestart = useCallback(() => {
    const sim = simRef.current;
    const audioEl = audioRef.current;
    if (sim.hasAudio && audioEl) {
      audioEl.currentTime = 0;
    } else {
      sim.demoCurrentTime = 0;
    }
    syncPlaybackState(true);
  }, [audioRef, syncPlaybackState]);

  const handleScrub = useCallback(
    (ratio: number) => {
      const sim = simRef.current;
      const audioEl = audioRef.current;
      sim.progress = ratio;
      if (sim.hasAudio && audioEl && audioEl.duration) {
        audioEl.currentTime = ratio * audioEl.duration;
      } else {
        sim.demoCurrentTime = ratio * sim.demoDuration;
      }
      syncPlaybackState(true);
    },
    [audioRef, syncPlaybackState],
  );

  const handleDemoDurationChange = useCallback(
    (seconds: number) => {
      simRef.current.demoDuration = seconds;
      simRef.current.demoCurrentTime = Math.min(
        simRef.current.demoCurrentTime,
        seconds,
      );
      setDemoDuration(seconds);
      syncPlaybackState(true);
    },
    [syncPlaybackState],
  );

  const handleVolumeChange = useCallback((nextVolume: number) => {
    setVolume(nextVolume);
    setIsMuted(nextVolume === 0);
  }, []);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const notifyAudioLoaded = useCallback(() => {
    simRef.current.hasAudio = true;
    simRef.current.isPlaying = false;
    setIsPlaying(false);
  }, []);

  const notifyAudioCleared = useCallback(() => {
    simRef.current.hasAudio = false;
    simRef.current.isPlaying = false;
    simRef.current.demoCurrentTime =
      simRef.current.demoDuration * INITIAL_PROGRESS;
    setIsPlaying(false);
    syncPlaybackState(true);
  }, [syncPlaybackState]);

  const handleAudioEnded = useCallback(() => {
    simRef.current.isPlaying = false;
    simRef.current.progress = 1;
    setIsPlaying(false);
    const dur =
      audioRef.current && Number.isFinite(audioRef.current.duration)
        ? audioRef.current.duration
        : clockInternalsRef.current.snapshot.duration;
    publishClock(1, dur, dur, true);

    if (settingsRef.current.bgMode === "video" && bgVideoReadyRef.current) {
      bgVideoRef.current?.pause();
    }
    if (isRecordingRef.current) {
      stopRecording(false);
    }
  }, [
    audioRef,
    bgVideoReadyRef,
    bgVideoRef,
    publishClock,
    settingsRef,
    stopRecording,
  ]);

  return {
    playbackClock: playbackClockRef.current,
    exportProgress,
    isPlaying,
    setIsPlaying,
    demoDuration,
    volume,
    isMuted,
    simRef,
    setIsDeterministicExport,
    syncPlaybackState,
    setNativeExportProgress,
    notifyAudioLoaded,
    notifyAudioCleared,
    handleAudioEnded,
    handleTogglePlayPause,
    handleRestart,
    handleScrub,
    handleDemoDurationChange,
    handleVolumeChange,
    handleToggleMute,
  };
}
