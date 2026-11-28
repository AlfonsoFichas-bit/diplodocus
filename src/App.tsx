import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import { Header } from "./components/Header";
import { PreviewStage } from "./components/PreviewStage";
import { Sidebar } from "./components/Sidebar";
import { ToastContainer } from "./components/ui/ToastContainer";
import { useAudioEngine } from "./hooks/useAudioEngine";
import { useToast } from "./hooks/useToast";
import { useVideoExporter } from "./hooks/useVideoExporter";
import {
  DEFAULT_SETTINGS,
  RESOLUTION_DIMENSIONS,
  type ExportFormatOption,
  type LyricCue,
  type OverlaySettings,
} from "./types/studio";
import {
  calculateRotationSpeedFromBpm,
  detectBpmFromFile,
} from "./utils/bpmDetector";
import { renderOverlayFrame } from "./utils/canvasRenderer";
import { createDefaultLogoImage, loadImageFromFile } from "./utils/defaultLogo";
import {
  getFfmpegExportFormats,
  getSupportedExportFormats,
} from "./utils/exportFormats";
import { getDemoLyrics, parseSRT } from "./utils/srtParser";

function App() {
  const { toasts, showToast } = useToast();
  const [formats, setFormats] = useState<ExportFormatOption[]>(() =>
    getSupportedExportFormats(),
  );
  const [systemFonts, setSystemFonts] = useState<string[]>([]);

  const [settings, setSettings] = useState<OverlaySettings>(() => ({
    ...DEFAULT_SETTINGS,
    exportMime: getSupportedExportFormats()[0]?.mime ?? "",
  }));

  useEffect(() => {
    invoke<boolean>("check_ffmpeg")
      .then((available) => {
        if (!available) return;
        const ffFormats = getFfmpegExportFormats();
        setFormats(ffFormats);
        setSettings((prev) => ({
          ...prev,
          exportMime: ffFormats[0]?.mime ?? prev.exportMime,
        }));
      })
      .catch(() => {});

    invoke<string[]>("list_system_fonts")
      .then((fonts) => {
        if (Array.isArray(fonts) && fonts.length > 0) {
          setSystemFonts(fonts);
        }
      })
      .catch(() => {});
  }, []);

  // Archivos y medios
  const [hasAudio, setHasAudio] = useState(false);
  const audioFileRef = useRef<File | null>(null);
  const logoFileRef = useRef<File | null>(null);
  const bgImageFileRef = useRef<File | null>(null);
  const bgVideoFileRef = useRef<File | null>(null);
  const isDeterministicExportRef = useRef(false);
  const [detectedBpm, setDetectedBpm] = useState<number | null>(null);
  const [isDetectingBpm, setIsDetectingBpm] = useState(false);
  const bpmJobIdRef = useRef(0);
  const [audioFileName, setAudioFileName] = useState(
    "Subir archivo de audio...",
  );
  const [logoFileName, setLogoFileName] = useState("Logo demo (no circular)");
  const [bgImageName, setBgImageName] = useState(
    "Subir imagen de fondo (JPG/PNG/WebP)...",
  );
  const [bgVideoName, setBgVideoName] = useState(
    "Subir video de fondo (MP4/WebM)...",
  );

  // Letras (.SRT / .VTT)
  const initialDemoLyrics = useMemo(() => getDemoLyrics(), []);
  const [srtFileName, setSrtFileName] = useState("Subir archivo .srt...");
  const [srtCountBadge, setSrtCountBadge] = useState(
    `Demo (${initialDemoLyrics.length} frases)`,
  );

  // Reproducción
  const [isPlaying, setIsPlaying] = useState(false);
  const [demoDuration, setDemoDuration] = useState(30);
  const [progress, setProgress] = useState(0.35);
  const [currentTime, setCurrentTime] = useState(30 * 0.35);
  const [duration, setDuration] = useState(30);
  const [volume, setVolume] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);

  // Refs para el motor de renderizado sin reiniciar el loop rAF
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoUrlRef = useRef<string | null>(null);
  const bgVideoReadyRef = useRef(false);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const lyricsCuesRef = useRef<LyricCue[]>(initialDemoLyrics);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const simRef = useRef({
    hasAudio: false,
    isPlaying: false,
    demoDuration: 30,
    demoCurrentTime: 30 * 0.35,
    progress: 0.35,
    lastFrameTime: 0,
  });

  const { isRecording, startRecording, stopRecording } = useVideoExporter();
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;

  const { audioRef, initAudioGraph, loadAudioFile, clearAudioFile, getAudioLatency } =
    useAudioEngine({
      volume,
      isMuted,
      isRecording,
      muteDuringRecord: settings.muteDuringRecord,
    });

  const { width, height } = RESOLUTION_DIMENSIONS[settings.resolution];

  const updateSetting = useCallback(
    <K extends keyof OverlaySettings>(key: K, value: OverlaySettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  // Cargar logo SVG por defecto al iniciar
  const loadDemoLogo = useCallback(async () => {
    try {
      const img = await createDefaultLogoImage();
      logoImgRef.current = img;
      setLogoFileName("Logo demo (no circular)");
    } catch (err) {
      console.error("Error cargando logo demo:", err);
    }
  }, []);

  useEffect(() => {
    void loadDemoLogo();
    return () => {
      if (bgVideoUrlRef.current) {
        URL.revokeObjectURL(bgVideoUrlRef.current);
      }
    };
  }, [loadDemoLogo]);

  // Sincronizar UI de reproducción desde los valores actuales
  const syncPlaybackState = useCallback(() => {
    const audioEl = audioRef.current;
    const sim = simRef.current;

    if (sim.hasAudio && audioEl) {
      const dur = audioEl.duration || 0;
      const cur = audioEl.currentTime || 0;
      const ratio = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
      sim.progress = ratio;
      setDuration(dur);
      setCurrentTime(cur);
      setProgress(ratio);
    } else {
      const dur = sim.demoDuration;
      const cur = sim.demoCurrentTime;
      const ratio = dur > 0 ? Math.max(0, Math.min(1, cur / dur)) : 0;
      sim.progress = ratio;
      setDuration(dur);
      setCurrentTime(cur);
      setProgress(ratio);
    }
  }, [audioRef]);

  // Bucle principal de animación (requestAnimationFrame)
  useEffect(() => {
    let rafId = 0;

    const loop = (timestamp: number) => {
      if (isDeterministicExportRef.current) {
        rafId = requestAnimationFrame(loop);
        return;
      }

      const sim = simRef.current;
      if (!sim.lastFrameTime) sim.lastFrameTime = timestamp;
      const dt = Math.min(0.1, (timestamp - sim.lastFrameTime) / 1000);
      sim.lastFrameTime = timestamp;

      const audioEl = audioRef.current;

      if (sim.hasAudio) {
        if (sim.isPlaying && audioEl) {
          syncPlaybackState();
        }
      } else if (sim.isPlaying) {
        sim.demoCurrentTime += dt;
        if (sim.demoCurrentTime >= sim.demoDuration) {
          sim.demoCurrentTime = sim.demoDuration;
          syncPlaybackState();
          if (isRecordingRef.current) {
            sim.isPlaying = false;
            setIsPlaying(false);
            stopRecording(false);
          } else {
            sim.demoCurrentTime = 0;
          }
        } else {
          syncPlaybackState();
        }
      }

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d", { alpha: true });
      if (canvas && ctx) {
        const curSettings = settingsRef.current;
        // audioEl.currentTime reporta la posición lógica de reproducción,
        // pero la señal real que llega a recordDest (y se graba) está
        // retrasada por la latencia del pipeline de Web Audio.
        // Durante la grabación restamos esa latencia para que el canvas
        // (lyrics, progreso, etc.) se sincronice con la señal grabada.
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
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [audioRef, stopRecording, syncPlaybackState]);

  // Controles de reproducción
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
      }
    } else {
      if (!sim.isPlaying && sim.demoCurrentTime >= sim.demoDuration) {
        sim.demoCurrentTime = 0;
      }
      const nextPlaying = !sim.isPlaying;
      sim.isPlaying = nextPlaying;
      setIsPlaying(nextPlaying);
      if (settingsRef.current.bgMode === "video" && bgVideoReadyRef.current) {
        if (nextPlaying) {
          bgVideoRef.current?.play().catch(() => {});
        } else {
          bgVideoRef.current?.pause();
        }
      }
    }
  }, [audioRef, initAudioGraph, showToast]);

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
    syncPlaybackState();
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
      syncPlaybackState();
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
      syncPlaybackState();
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

  // Sincronizar velocidad del anillo cuando cambia el BPM detectado o la cadencia
  useEffect(() => {
    if (!settings.ringAutoBpm || detectedBpm === null) return;
    const nextSpeed = calculateRotationSpeedFromBpm(
      detectedBpm,
      settings.ringBpmBeatsPerTurn,
    );
    setSettings((prev) =>
      prev.ringRotateSpeed === nextSpeed
        ? prev
        : { ...prev, ringRotateSpeed: nextSpeed },
    );
  }, [detectedBpm, settings.ringAutoBpm, settings.ringBpmBeatsPerTurn]);

  const handleBpmAdjust = useCallback((nextBpm: number) => {
    setDetectedBpm(nextBpm);
  }, []);

  // Archivos
  const handleAudioSelect = useCallback(
    (file: File) => {
      audioFileRef.current = file;
      loadAudioFile(file);
      simRef.current.hasAudio = true;
      simRef.current.isPlaying = false;
      setHasAudio(true);
      setIsPlaying(false);
      setAudioFileName(file.name);

      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      if (cleanName.includes(" - ")) {
        const parts = cleanName.split(" - ");
        const artist = parts[0].trim();
        const title = parts.slice(1).join(" - ").trim();
        setSettings((prev) => ({ ...prev, artist, title }));
      }

      const jobId = ++bpmJobIdRef.current;
      setDetectedBpm(null);
      setIsDetectingBpm(true);

      void detectBpmFromFile(file)
        .then(({ bpm }) => {
          if (bpmJobIdRef.current !== jobId) return;
          setDetectedBpm(bpm);
          setIsDetectingBpm(false);

          const cur = settingsRef.current;
          if (cur.ringAutoBpm) {
            const speed = calculateRotationSpeedFromBpm(
              bpm,
              cur.ringBpmBeatsPerTurn,
            );
            showToast(
              `Canción cargada · ${bpm} BPM detectados (rotación: ${speed} °/s)`,
              "success",
            );
          } else {
            showToast(`Canción cargada · ${bpm} BPM detectados.`, "success");
          }
        })
        .catch(() => {
          if (bpmJobIdRef.current !== jobId) return;
          setDetectedBpm(null);
          setIsDetectingBpm(false);
          showToast(
            "Canción cargada (no se pudo detectar el BPM automáticamente).",
            "warning",
          );
        });
    },
    [loadAudioFile, showToast],
  );

  const handleClearAudio = useCallback(() => {
    bpmJobIdRef.current++;
    audioFileRef.current = null;
    clearAudioFile();
    simRef.current.hasAudio = false;
    simRef.current.isPlaying = false;
    simRef.current.demoCurrentTime = simRef.current.demoDuration * 0.35;
    setHasAudio(false);
    setDetectedBpm(null);
    setIsDetectingBpm(false);
    setIsPlaying(false);
    setAudioFileName("Subir archivo de audio...");
    setSettings((prev) =>
      prev.ringAutoBpm
        ? { ...prev, ringRotateSpeed: DEFAULT_SETTINGS.ringRotateSpeed }
        : prev,
    );
    syncPlaybackState();
  }, [clearAudioFile, syncPlaybackState]);

  const handleLogoSelect = useCallback(
    async (file: File) => {
      try {
        const img = await loadImageFromFile(file);
        logoFileRef.current = file;
        logoImgRef.current = img;
        setLogoFileName(file.name);
        showToast("Logo cargado y centrado automáticamente.", "success");
      } catch {
        showToast("No se pudo cargar la imagen del logo.", "error");
      }
    },
    [showToast],
  );

  const handleResetLogo = useCallback(async () => {
    logoFileRef.current = null;
    await loadDemoLogo();
    showToast("Logo de ejemplo restaurado.", "info");
  }, [loadDemoLogo, showToast]);

  const handleSrtSelect = useCallback(
    async (file: File) => {
      try {
        const rawText = await file.text();
        const parsed = parseSRT(rawText);
        if (parsed.length === 0) {
          showToast(
            "No se encontraron tiempos válidos en el archivo .SRT.",
            "error",
          );
          return;
        }
        lyricsCuesRef.current = parsed;
        setSettings((prev) => ({ ...prev, lyricsEnabled: true }));
        setSrtFileName(file.name);
        setSrtCountBadge(`${parsed.length} frases`);
        showToast(
          `Letras cargadas: ${parsed.length} frases sincronizadas.`,
          "success",
        );
      } catch {
        showToast("Error al leer el archivo .SRT.", "error");
      }
    },
    [showToast],
  );

  const handleLoadDemoLyrics = useCallback(() => {
    const demo = getDemoLyrics();
    lyricsCuesRef.current = demo;
    setSettings((prev) => ({ ...prev, lyricsEnabled: true }));
    setSrtFileName("Subir archivo .srt...");
    setSrtCountBadge(`Demo (${demo.length} frases)`);
    showToast("Letras de ejemplo cargadas.", "info");
  }, [showToast]);

  const handleClearLyrics = useCallback(() => {
    lyricsCuesRef.current = [];
    setSrtFileName("Subir archivo .srt...");
    setSrtCountBadge("Sin letras");
    showToast("Letras eliminadas del proyecto.", "info");
  }, [showToast]);

  const handleBgImageSelect = useCallback(
    async (file: File) => {
      try {
        const img = await loadImageFromFile(file);
        bgImageFileRef.current = file;
        bgImageRef.current = img;
        setBgImageName(file.name);
        showToast("Imagen de fondo cargada.", "success");
      } catch {
        showToast("No se pudo cargar la imagen de fondo.", "error");
      }
    },
    [showToast],
  );

  const handleBgVideoSelect = useCallback(
    (file: File) => {
      const videoEl = bgVideoRef.current;
      if (!videoEl) return;

      bgVideoFileRef.current = file;
      if (bgVideoUrlRef.current) {
        URL.revokeObjectURL(bgVideoUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      bgVideoUrlRef.current = url;
      bgVideoReadyRef.current = false;
      videoEl.src = url;
      videoEl.onloadeddata = () => {
        bgVideoReadyRef.current = true;
        setBgVideoName(file.name);
        videoEl.play().catch(() => {});
        showToast("Video de fondo cargado en bucle.", "success");
      };
    },
    [showToast],
  );

  // Reproducir video de fondo al cambiar a modo 'video'
  useEffect(() => {
    if (settings.bgMode === "video" && bgVideoReadyRef.current) {
      bgVideoRef.current?.play().catch(() => {});
    }
  }, [settings.bgMode]);

  // Exportación
  const handleStartExport = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const curSettings = settingsRef.current;
    const dims = RESOLUTION_DIMENSIONS[curSettings.resolution];
    const isFfmpeg = curSettings.exportMime.startsWith("ffmpeg:");
    const totalDurationSec =
      simRef.current.hasAudio && audioRef.current?.duration
        ? audioRef.current.duration
        : simRef.current.demoDuration;

    void startRecording({
      canvas,
      width: dims.width,
      height: dims.height,
      fps: curSettings.fps,
      bitrate: curSettings.bitrate,
      mimeType: curSettings.exportMime,
      formats,
      settings: curSettings,
      lyricsCues: lyricsCuesRef.current,
      hasAudio: simRef.current.hasAudio,
      audioFile: audioFileRef.current,
      logoFile: logoFileRef.current,
      bgImageFile: bgImageFileRef.current,
      bgVideoFile: bgVideoFileRef.current,
      totalDurationSec,
      onNativeProgress: (progressRatio, timeSec, durSec) => {
        simRef.current.progress = progressRatio;
        setProgress(progressRatio);
        setCurrentTime(timeSec);
        setDuration(durSec);
      },
      getAudioTracks: async () => {
        const graph = await initAudioGraph({
          forceMuteMonitor:
            isMuted || settingsRef.current.muteDuringRecord,
        });
        return graph ? graph.recordDest.stream.getAudioTracks() : [];
      },
      onPrepare: async () => {
        const audioEl = audioRef.current;
        if (isFfmpeg) {
          isDeterministicExportRef.current = true;
          if (audioEl && !audioEl.paused) audioEl.pause();
          if (bgVideoRef.current && !bgVideoRef.current.paused) {
            bgVideoRef.current.pause();
          }
          simRef.current.isPlaying = false;
          setIsPlaying(false);
          return;
        }

        if (simRef.current.hasAudio && audioEl) {
          await initAudioGraph({
            forceMuteMonitor:
              isMuted || settingsRef.current.muteDuringRecord,
          });
          audioEl.currentTime = 0;
          await new Promise<void>((resolve) => {
            let resolved = false;
            const done = () => {
              if (resolved) return;
              resolved = true;
              audioEl.removeEventListener("seeked", check);
              audioEl.removeEventListener("canplay", check);
              resolve();
            };
            const check = () => {
              if (
                !audioEl.seeking &&
                audioEl.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA
              ) {
                done();
              }
            };
            audioEl.addEventListener("seeked", check);
            audioEl.addEventListener("canplay", check);
            check();
            window.setTimeout(done, 300);
          });
        } else {
          simRef.current.demoCurrentTime = 0;
        }

        if (
          settingsRef.current.bgMode === "video" &&
          bgVideoReadyRef.current &&
          bgVideoRef.current
        ) {
          bgVideoRef.current.currentTime = 0;
          bgVideoRef.current.play().catch(() => {});
        }

        syncPlaybackState();
      },
      onStarted: async () => {
        if (isFfmpeg) return;
        const audioEl = audioRef.current;
        if (simRef.current.hasAudio && audioEl) {
          await initAudioGraph({
            forceMuteMonitor:
              isMuted || settingsRef.current.muteDuringRecord,
          });
          await audioEl.play();
        }
        simRef.current.isPlaying = true;
        setIsPlaying(true);
      },
      onAfterStop: () => {
        isDeterministicExportRef.current = false;
        if (simRef.current.hasAudio && audioRef.current) {
          audioRef.current.pause();
        }
        if (
          settingsRef.current.bgMode === "video" &&
          bgVideoReadyRef.current
        ) {
          bgVideoRef.current?.pause();
        }
        simRef.current.isPlaying = false;
        setIsPlaying(false);
        syncPlaybackState();
      },
      showToast,
    });
  }, [
    audioRef,
    formats,
    initAudioGraph,
    isMuted,
    showToast,
    startRecording,
    syncPlaybackState,
  ]);

  const handleStopSave = useCallback(() => {
    stopRecording(false);
  }, [stopRecording]);

  const handleCancelRecord = useCallback(() => {
    stopRecording(true);
  }, [stopRecording]);

  return (
    <div className="min-h-screen flex flex-col lg:h-screen lg:overflow-hidden bg-studio-bg text-slate-100 select-none">
      <Header
        width={width}
        height={height}
        fps={settings.fps}
        isRecording={isRecording}
        onExportClick={handleStartExport}
      />

      <div className="flex-1 flex flex-col lg:flex-row lg:overflow-hidden">
        <Sidebar
          settings={settings}
          formats={formats}
          systemFonts={systemFonts}
          hasAudio={hasAudio}
          detectedBpm={detectedBpm}
          isDetectingBpm={isDetectingBpm}
          audioFileName={audioFileName}
          logoFileName={logoFileName}
          srtFileName={srtFileName}
          srtCountBadge={srtCountBadge}
          bgImageName={bgImageName}
          bgVideoName={bgVideoName}
          isRecording={isRecording}
          progress={progress}
          onUpdateSetting={updateSetting}
          onBpmAdjust={handleBpmAdjust}
          onAudioSelect={handleAudioSelect}
          onClearAudio={handleClearAudio}
          onLogoSelect={handleLogoSelect}
          onResetLogo={handleResetLogo}
          onSrtSelect={handleSrtSelect}
          onLoadDemoLyrics={handleLoadDemoLyrics}
          onClearLyrics={handleClearLyrics}
          onBgImageSelect={handleBgImageSelect}
          onBgVideoSelect={handleBgVideoSelect}
          onStartExport={handleStartExport}
          onStopSave={handleStopSave}
          onCancelRecord={handleCancelRecord}
        />

        <PreviewStage
          canvasRef={canvasRef}
          width={settings.exportMime.startsWith("ffmpeg:") ? 1280 : width}
          height={settings.exportMime.startsWith("ffmpeg:") ? 720 : height}
          isRecording={isRecording}
          currentTime={currentTime}
          duration={duration}
          hasAudio={hasAudio}
          audioFileName={audioFileName}
          isPlaying={isPlaying}
          progress={progress}
          demoDuration={demoDuration}
          volume={volume}
          isMuted={isMuted}
          onTogglePlayPause={handleTogglePlayPause}
          onRestart={handleRestart}
          onScrub={handleScrub}
          onDemoDurationChange={handleDemoDurationChange}
          onVolumeChange={handleVolumeChange}
          onToggleMute={handleToggleMute}
        />
      </div>

      <ToastContainer toasts={toasts} />

      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        onLoadedMetadata={syncPlaybackState}
        onEnded={() => {
          simRef.current.isPlaying = false;
          simRef.current.progress = 1;
          setIsPlaying(false);
          setProgress(1);
          if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
            setCurrentTime(audioRef.current.duration);
          }
          if (
            settingsRef.current.bgMode === "video" &&
            bgVideoReadyRef.current
          ) {
            bgVideoRef.current?.pause();
          }
          if (isRecordingRef.current) {
            stopRecording(false);
          }
        }}
      />
      <video
        ref={bgVideoRef}
        muted
        loop
        playsInline
        crossOrigin="anonymous"
        className="hidden"
        onError={() => {
          bgVideoReadyRef.current = false;
          showToast("No se pudo reproducir el video de fondo.", "error");
        }}
      />
    </div>
  );
}

export default App;
