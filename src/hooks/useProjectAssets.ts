import { getCurrentWebview } from "@tauri-apps/api/webview";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import {
  DEFAULT_SETTINGS,
  type CustomFontAsset,
  type LyricCue,
  type MediaAssetSource,
  type OverlaySettings,
  type ToastType,
} from "../types/studio";
import {
  calculateRotationSpeedFromBpm,
  detectBpmFromFile,
} from "../utils/bpmDetector";
import {
  createDefaultLogoImage,
  loadImageFromUrl,
} from "../utils/defaultLogo";
import {
  createAssetFromNativePath,
  isTauriRuntime,
  loadAndRegisterCustomFont,
  readNativeSubtitleFile,
  revokeAssetSource,
} from "../utils/nativeFilePicker";
import { getDemoLyrics, parseSRT } from "../utils/srtParser";

const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a", "flac", "aac", "opus"]);
const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "mkv"]);
const IMAGE_EXTS = new Set(["png", "svg", "jpg", "jpeg", "webp"]);
const SUBTITLE_EXTS = new Set(["srt", "vtt", "txt"]);
const FONT_EXTS = new Set(["ttf", "otf", "ttc"]);

export interface UseProjectAssetsOptions {
  settings: OverlaySettings;
  settingsRef: RefObject<OverlaySettings>;
  setSettings: Dispatch<SetStateAction<OverlaySettings>>;
  bgVideoRef: RefObject<HTMLVideoElement | null>;
  bgVideoReadyRef: RefObject<boolean>;
  isRecordingRef: RefObject<boolean>;
  loadAudioAsset: (source: MediaAssetSource) => void;
  clearAudioFile: () => void;
  onAudioLoaded: () => void;
  onAudioCleared: () => void;
  showToast: (message: string, type?: ToastType) => void;
}

export function useProjectAssets({
  settings,
  settingsRef,
  setSettings,
  bgVideoRef,
  bgVideoReadyRef,
  isRecordingRef,
  loadAudioAsset,
  clearAudioFile,
  onAudioLoaded,
  onAudioCleared,
  showToast,
}: UseProjectAssetsOptions) {
  const [hasAudio, setHasAudio] = useState(false);
  const audioAssetRef = useRef<MediaAssetSource | null>(null);
  const logoAssetRef = useRef<MediaAssetSource | null>(null);
  const bgImageAssetRef = useRef<MediaAssetSource | null>(null);
  const bgVideoAssetRef = useRef<MediaAssetSource | null>(null);

  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const bgImageRef = useRef<HTMLImageElement | null>(null);

  const initialDemoLyrics = useMemo(() => getDemoLyrics(), []);
  const lyricsCuesRef = useRef<LyricCue[]>(initialDemoLyrics);

  const [customFonts, setCustomFonts] = useState<CustomFontAsset[]>([]);
  const customFontsRef = useRef<CustomFontAsset[]>([]);
  customFontsRef.current = customFonts;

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
  const [srtFileName, setSrtFileName] = useState("Subir archivo .srt...");
  const [srtCountBadge, setSrtCountBadge] = useState(
    `Demo (${initialDemoLyrics.length} frases)`,
  );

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
      revokeAssetSource(logoAssetRef.current);
      revokeAssetSource(bgImageAssetRef.current);
      revokeAssetSource(bgVideoAssetRef.current);
      for (const cf of customFontsRef.current) {
        revokeAssetSource(cf.asset);
      }
    };
  }, [loadDemoLogo]);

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
  }, [
    detectedBpm,
    setSettings,
    settings.ringAutoBpm,
    settings.ringBpmBeatsPerTurn,
  ]);

  const handleBpmAdjust = useCallback((nextBpm: number) => {
    setDetectedBpm(nextBpm);
  }, []);

  const handleAudioSelect = useCallback(
    (asset: MediaAssetSource) => {
      audioAssetRef.current = asset;
      loadAudioAsset(asset);
      onAudioLoaded();
      setHasAudio(true);
      setAudioFileName(asset.name);

      const cleanName = asset.name.replace(/\.[^/.]+$/, "");
      if (cleanName.includes(" - ")) {
        const parts = cleanName.split(" - ");
        const artist = parts[0].trim();
        const title = parts.slice(1).join(" - ").trim();
        setSettings((prev) => ({ ...prev, artist, title }));
      }

      const jobId = ++bpmJobIdRef.current;
      setDetectedBpm(null);
      setIsDetectingBpm(true);

      const bpmSource = asset.file ?? asset.previewUrl;
      void detectBpmFromFile(bpmSource)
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
    [loadAudioAsset, onAudioLoaded, setSettings, settingsRef, showToast],
  );

  const handleClearAudio = useCallback(() => {
    bpmJobIdRef.current++;
    audioAssetRef.current = null;
    clearAudioFile();
    setHasAudio(false);
    setDetectedBpm(null);
    setIsDetectingBpm(false);
    setAudioFileName("Subir archivo de audio...");
    setSettings((prev) =>
      prev.ringAutoBpm
        ? { ...prev, ringRotateSpeed: DEFAULT_SETTINGS.ringRotateSpeed }
        : prev,
    );
    onAudioCleared();
  }, [clearAudioFile, onAudioCleared, setSettings]);

  const handleLogoSelect = useCallback(
    async (asset: MediaAssetSource) => {
      try {
        const img = await loadImageFromUrl(asset.previewUrl);
        revokeAssetSource(logoAssetRef.current);
        logoAssetRef.current = asset;
        logoImgRef.current = img;
        setLogoFileName(asset.name);
        setSettings((prev) => (prev.showLogo ? prev : { ...prev, showLogo: true }));
        showToast("Logo cargado y centrado automáticamente.", "success");
      } catch {
        revokeAssetSource(asset);
        showToast("No se pudo cargar la imagen del logo.", "error");
      }
    },
    [setSettings, showToast],
  );

  const handleResetLogo = useCallback(async () => {
    revokeAssetSource(logoAssetRef.current);
    logoAssetRef.current = null;
    await loadDemoLogo();
    showToast("Logo de ejemplo restaurado.", "info");
  }, [loadDemoLogo, showToast]);

  const handleSrtSelect = useCallback(
    (name: string, rawText: string) => {
      if (!name && !rawText) {
        showToast("Error al leer el archivo .SRT.", "error");
        return;
      }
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
      setSrtFileName(name);
      setSrtCountBadge(`${parsed.length} frases`);
      showToast(
        `Letras cargadas: ${parsed.length} frases sincronizadas.`,
        "success",
      );
    },
    [setSettings, showToast],
  );

  const handleLoadDemoLyrics = useCallback(() => {
    const demo = getDemoLyrics();
    lyricsCuesRef.current = demo;
    setSettings((prev) => ({ ...prev, lyricsEnabled: true }));
    setSrtFileName("Subir archivo .srt...");
    setSrtCountBadge(`Demo (${demo.length} frases)`);
    showToast("Letras de ejemplo cargadas.", "info");
  }, [setSettings, showToast]);

  const handleClearLyrics = useCallback(() => {
    lyricsCuesRef.current = [];
    setSrtFileName("Subir archivo .srt...");
    setSrtCountBadge("Sin letras");
    showToast("Letras eliminadas del proyecto.", "info");
  }, [showToast]);

  const handleBgImageSelect = useCallback(
    async (asset: MediaAssetSource) => {
      try {
        const img = await loadImageFromUrl(asset.previewUrl);
        revokeAssetSource(bgImageAssetRef.current);
        bgImageAssetRef.current = asset;
        bgImageRef.current = img;
        setBgImageName(asset.name);
        showToast("Imagen de fondo cargada.", "success");
      } catch {
        revokeAssetSource(asset);
        showToast("No se pudo cargar la imagen de fondo.", "error");
      }
    },
    [showToast],
  );

  const handleBgVideoSelect = useCallback(
    (asset: MediaAssetSource) => {
      const videoEl = bgVideoRef.current;
      if (!videoEl) {
        revokeAssetSource(asset);
        return;
      }

      revokeAssetSource(bgVideoAssetRef.current);
      bgVideoAssetRef.current = asset;
      bgVideoReadyRef.current = false;
      videoEl.src = asset.previewUrl;
      videoEl.onloadeddata = () => {
        bgVideoReadyRef.current = true;
        setBgVideoName(asset.name);
        videoEl.play().catch(() => {});
        showToast("Video de fondo cargado en bucle.", "success");
      };
    },
    [bgVideoReadyRef, bgVideoRef, showToast],
  );

  const handleCustomFontSelect = useCallback(
    async (asset: MediaAssetSource, target: "song" | "lyrics") => {
      try {
        const registered = await loadAndRegisterCustomFont(asset);
        setCustomFonts((prev) => {
          const existing = prev.find((f) => f.family === registered.family);
          if (existing && existing.asset !== registered.asset) {
            revokeAssetSource(existing.asset);
          }
          const filtered = prev.filter((f) => f.family !== registered.family);
          return [...filtered, registered];
        });
        setSettings((prev) =>
          target === "song"
            ? { ...prev, fontFamily: registered.family }
            : { ...prev, lyricsFont: registered.family },
        );
        showToast(
          `Fuente "${registered.family}" cargada para previsualización y exportación.`,
          "success",
        );
      } catch (err) {
        revokeAssetSource(asset);
        const msg = err instanceof Error ? err.message : String(err);
        showToast("No se pudo cargar la fuente: " + msg, "error");
      }
    },
    [setSettings, showToast],
  );

  // Drag & Drop nativo de Tauri: rutas directas del SO sin copiar archivos a RAM
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | undefined;

    void getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type !== "drop" || isRecordingRef.current) return;
        for (const path of event.payload.paths) {
          const ext = path.split(".").pop()?.toLowerCase() ?? "";
          if (AUDIO_EXTS.has(ext)) {
            handleAudioSelect(createAssetFromNativePath(path));
          } else if (VIDEO_EXTS.has(ext)) {
            setSettings((prev) => ({ ...prev, bgMode: "video" }));
            handleBgVideoSelect(createAssetFromNativePath(path));
          } else if (SUBTITLE_EXTS.has(ext)) {
            void readNativeSubtitleFile(path)
              .then((res) => handleSrtSelect(res.name, res.content))
              .catch(() => handleSrtSelect("", ""));
          } else if (FONT_EXTS.has(ext)) {
            void handleCustomFontSelect(
              createAssetFromNativePath(path),
              "lyrics",
            );
          } else if (IMAGE_EXTS.has(ext)) {
            if (settingsRef.current.bgMode === "image") {
              void handleBgImageSelect(createAssetFromNativePath(path));
            } else {
              void handleLogoSelect(createAssetFromNativePath(path));
            }
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      unlisten?.();
    };
  }, [
    handleAudioSelect,
    handleBgImageSelect,
    handleBgVideoSelect,
    handleCustomFontSelect,
    handleLogoSelect,
    handleSrtSelect,
    isRecordingRef,
    setSettings,
    settingsRef,
  ]);

  return {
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
  };
}
