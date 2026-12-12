import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import { Header } from "./components/Header";
import { PreviewStage } from "./components/PreviewStage";
import { Sidebar } from "./components/Sidebar";
import { ToastContainer } from "./components/ui/ToastContainer";
import { useAudioEngine } from "./hooks/useAudioEngine";
import { usePlaybackController } from "./hooks/usePlaybackController";
import { useProjectAssets } from "./hooks/useProjectAssets";
import { useToast } from "./hooks/useToast";
import { useVideoExporter } from "./hooks/useVideoExporter";
import {
  DEFAULT_SETTINGS,
  RESOLUTION_DIMENSIONS,
  type ExportFormatOption,
  type OverlaySettings,
} from "./types/studio";
import {
  getFfmpegExportFormats,
  getSupportedExportFormats,
} from "./utils/exportFormats";
import { isTauriRuntime } from "./utils/nativeFilePicker";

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

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (!isTauriRuntime()) return;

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

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoReadyRef = useRef(false);

  const { isRecording, startRecording, stopRecording } = useVideoExporter();
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;

  // Estado de volumen local coordinado con useAudioEngine y usePlaybackController
  const [audioVolumeState, setAudioVolumeState] = useState({
    volume: 0.85,
    isMuted: false,
  });

  const {
    audioRef,
    initAudioGraph,
    loadAudioAsset,
    clearAudioFile,
    getAudioLatency,
  } = useAudioEngine({
    volume: audioVolumeState.volume,
    isMuted: audioVolumeState.isMuted,
    isRecording,
    muteDuringRecord: settings.muteDuringRecord,
  });

  // Callbacks puente entre useProjectAssets y usePlaybackController
  const playbackBridgeRef = useRef<{
    notifyAudioLoaded: () => void;
    notifyAudioCleared: () => void;
  }>({
    notifyAudioLoaded: () => {},
    notifyAudioCleared: () => {},
  });

  const {
    hasAudio,
    audioAssetRef,
    logoAssetRef,
    bgImageAssetRef,
    bgVideoAssetRef,
    logoImgRef,
    bgImageRef,
    lyricsCuesRef,
    customFonts,
    detectedBpm,
    isDetectingBpm,
    audioFileName,
    logoFileName,
    bgImageName,
    bgVideoName,
    srtFileName,
    srtCountBadge,
    handleBpmAdjust,
    handleAudioSelect,
    handleClearAudio,
    handleLogoSelect,
    handleResetLogo,
    handleSrtSelect,
    handleLoadDemoLyrics,
    handleClearLyrics,
    handleBgImageSelect,
    handleBgVideoSelect,
    handleCustomFontSelect,
  } = useProjectAssets({
    settings,
    settingsRef,
    setSettings,
    bgVideoRef,
    bgVideoReadyRef,
    isRecordingRef,
    loadAudioAsset,
    clearAudioFile,
    onAudioLoaded: () => playbackBridgeRef.current.notifyAudioLoaded(),
    onAudioCleared: () => playbackBridgeRef.current.notifyAudioCleared(),
    showToast,
  });

  const {
    playbackClock,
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
  } = usePlaybackController({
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
  });

  playbackBridgeRef.current.notifyAudioLoaded = notifyAudioLoaded;
  playbackBridgeRef.current.notifyAudioCleared = notifyAudioCleared;

  useEffect(() => {
    setAudioVolumeState({ volume, isMuted });
  }, [volume, isMuted]);

  // Reproducir video de fondo al cambiar a modo 'video'
  useEffect(() => {
    if (settings.bgMode === "video" && bgVideoReadyRef.current) {
      bgVideoRef.current?.play().catch(() => {});
    }
  }, [settings.bgMode]);

  const { width, height } = RESOLUTION_DIMENSIONS[settings.resolution];

  const updateSetting = useCallback(
    <K extends keyof OverlaySettings>(key: K, value: OverlaySettings[K]) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const updateSettings = useCallback((patch: Partial<OverlaySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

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
      audioAsset: audioAssetRef.current,
      logoAsset: logoAssetRef.current,
      bgImageAsset: bgImageAssetRef.current,
      bgVideoAsset: bgVideoAssetRef.current,
      customFonts,
      totalDurationSec,
      onNativeProgress: setNativeExportProgress,
      getAudioTracks: async () => {
        const graph = await initAudioGraph({
          forceMuteMonitor: isMuted || settingsRef.current.muteDuringRecord,
        });
        return graph ? graph.recordDest.stream.getAudioTracks() : [];
      },
      onPrepare: async () => {
        const audioEl = audioRef.current;
        if (isFfmpeg) {
          setIsDeterministicExport(true);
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
            forceMuteMonitor: isMuted || settingsRef.current.muteDuringRecord,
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

        syncPlaybackState(true);
      },
      onStarted: async () => {
        if (isFfmpeg) return;
        const audioEl = audioRef.current;
        if (simRef.current.hasAudio && audioEl) {
          await initAudioGraph({
            forceMuteMonitor: isMuted || settingsRef.current.muteDuringRecord,
          });
          await audioEl.play();
        }
        simRef.current.isPlaying = true;
        setIsPlaying(true);
      },
      onAfterStop: () => {
        setIsDeterministicExport(false);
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
        syncPlaybackState(true);
      },
      showToast,
    });
  }, [
    audioAssetRef,
    audioRef,
    bgImageAssetRef,
    bgVideoAssetRef,
    customFonts,
    formats,
    initAudioGraph,
    isMuted,
    logoAssetRef,
    lyricsCuesRef,
    setIsDeterministicExport,
    setIsPlaying,
    setNativeExportProgress,
    showToast,
    simRef,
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
          customFonts={customFonts}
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
          progress={isRecording ? exportProgress : 0}
          onUpdateSetting={updateSetting}
          onUpdateSettings={updateSettings}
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
          onCustomFontSelect={handleCustomFontSelect}
          onStartExport={handleStartExport}
          onStopSave={handleStopSave}
          onCancelRecord={handleCancelRecord}
        />

        <PreviewStage
          canvasRef={canvasRef}
          width={settings.exportMime.startsWith("ffmpeg:") ? 1280 : width}
          height={settings.exportMime.startsWith("ffmpeg:") ? 720 : height}
          isRecording={isRecording}
          playbackClock={playbackClock}
          hasAudio={hasAudio}
          audioFileName={audioFileName}
          isPlaying={isPlaying}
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
        onLoadedMetadata={() => syncPlaybackState(true)}
        onEnded={handleAudioEnded}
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
