import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useCallback, useRef, useState } from "react";
import type {
  CustomFontAsset,
  ExportFormatOption,
  LyricCue,
  MediaAssetSource,
  OverlaySettings,
  ToastType,
} from "../types/studio";
import { DEFAULT_LOGO_SVG } from "../utils/defaultLogo";
import { sanitizeFilename } from "../utils/format";

export interface StartRecordingParams {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  mimeType: string;
  formats: ExportFormatOption[];
  settings: OverlaySettings;
  lyricsCues: LyricCue[];
  hasAudio: boolean;
  audioAsset: MediaAssetSource | null;
  logoAsset: MediaAssetSource | null;
  bgImageAsset: MediaAssetSource | null;
  bgVideoAsset: MediaAssetSource | null;
  customFonts: CustomFontAsset[];
  totalDurationSec: number;
  onNativeProgress: (
    progress: number,
    currentTimeSec: number,
    durationSec: number,
  ) => void;
  getAudioTracks: () => Promise<MediaStreamTrack[]>;
  onPrepare: () => Promise<void>;
  onStarted: () => Promise<void>;
  onAfterStop: () => void;
  showToast: (message: string, type?: ToastType) => void;
}

interface ExportProgressEvent {
  progress: number;
  currentTime: number;
  duration: number;
}

interface ExportFinishedEvent {
  success: boolean;
  cancelled: boolean;
  outputPath?: string;
  error?: string;
}

async function saveFileToTemp(file: File): Promise<string> {
  const ext = file.name.split(".").pop()?.toLowerCase() || "bin";
  const bytes = new Uint8Array(await file.arrayBuffer());
  return invoke<string>("save_temp_file", bytes, {
    headers: { "x-file-ext": ext },
  });
}

/**
 * Si el archivo fue elegido mediante el diálogo nativo o drag & drop de Tauri,
 * devuelve su ruta del SO directamente (0 copias en RAM o disco).
 * Sólo recurre a `save_temp_file` cuando proviene de un `File` web sin ruta nativa,
 * registrando la ruta temporal para limpieza garantizada.
 */
async function resolveAssetPathForExport(
  asset: MediaAssetSource | null,
  createdTempPaths: string[],
): Promise<string | null> {
  if (!asset) return null;
  if (asset.nativePath) {
    return asset.nativePath;
  }
  if (asset.file) {
    const tempPath = await saveFileToTemp(asset.file);
    createdTempPaths.push(tempPath);
    return tempPath;
  }
  return null;
}

/**
 * Encapsula la exportación nativa en Rust + FFmpeg (sin leer frames del canvas ni copiar medios por IPC)
 * y fallback a MediaRecorder cuando FFmpeg no está disponible.
 */
export function useVideoExporter() {
  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelFlagRef = useRef(false);
  const nativeRunningRef = useRef(false);
  const unlistenRef = useRef<UnlistenFn[]>([]);

  const cleanupListeners = useCallback(() => {
    unlistenRef.current.forEach((unlisten) => unlisten());
    unlistenRef.current = [];
  }, []);

  const runNativeExport = useCallback(
    async (params: StartRecordingParams) => {
      nativeRunningRef.current = true;
      setIsRecording(true);
      const createdTempPaths: string[] = [];
      let nativeJobSpawned = false;

      try {
        await params.onPrepare();

        const bgAsset =
          params.settings.bgMode === "image"
            ? params.bgImageAsset
            : params.settings.bgMode === "video"
              ? params.bgVideoAsset
              : null;

        const [audioPath, logoPath, bgMediaPath, resolvedCustomFonts] =
          await Promise.all([
            params.hasAudio
              ? resolveAssetPathForExport(params.audioAsset, createdTempPaths)
              : Promise.resolve(null),
            params.settings.showLogo
              ? resolveAssetPathForExport(params.logoAsset, createdTempPaths)
              : Promise.resolve(null),
            resolveAssetPathForExport(bgAsset, createdTempPaths),
            Promise.all(
              params.customFonts.map((cf) =>
                resolveAssetPathForExport(cf.asset, createdTempPaths),
              ),
            ),
          ]);
        const customFontPaths = Array.from(
          new Set(
            resolvedCustomFonts.filter((p): p is string => Boolean(p)),
          ),
        );

        const unlistenProgress = await listen<ExportProgressEvent>(
          "export-progress",
          (ev) => {
            params.onNativeProgress(
              ev.payload.progress,
              ev.payload.currentTime,
              ev.payload.duration,
            );
          },
        );

        const finishedPromise = new Promise<ExportFinishedEvent>((resolve) => {
          void listen<ExportFinishedEvent>("export-finished", (ev) => {
            resolve(ev.payload);
          }).then((unlisten) => {
            unlistenRef.current.push(unlisten);
          });
        });

        unlistenRef.current.push(unlistenProgress);

        const s = params.settings;
        const formatKey = params.mimeType.replace("ffmpeg:", "") || "mp4";
        if (s.bgMode === "transparent" && formatKey === "mp4") {
          params.showToast(
            "Aviso: MP4 no soporta canal alfa; usa WebM VP9/VP8 para conservar transparencia.",
            "warning",
          );
        }
        const fallbackAudioBase = params.audioAsset?.name.replace(
          /\.[^/.]+$/,
          "",
        );
        const safeTitle = sanitizeFilename(
          s.showSongInfo ? s.title : fallbackAudioBase || s.title,
        );
        const outputName = `${safeTitle}_${params.height}p_${params.fps}fps`;

        const encoder = await invoke<string>("start_native_export", {
          config: {
            width: params.width,
            height: params.height,
            fps: params.fps,
            bitrate: params.bitrate,
            format: formatKey,
            outputName,
            durationSec: Math.max(0.1, params.totalDurationSec),
            bgMode: s.bgMode,
            bgColor: s.bgColor,
            bgDarken: s.bgDarken,
            bgBlur: s.bgBlur,
            bgMediaPath,
            audioPath,
            logoPath,
            customFontPaths,
            tempPathsToCleanup: createdTempPaths,
            defaultLogoSvg: DEFAULT_LOGO_SVG,
            overlay: {
              width: params.width,
              height: params.height,
              showLogo: s.showLogo,
              showRing: s.showRing,
              showSongInfo: s.showSongInfo,
              overlayCorner: s.overlayCorner,
              marginX: s.marginX,
              marginY: s.marginY,
              overlayScale: s.overlayScale,
              logoScale: s.logoScale,
              logoCircleBg: s.logoCircleBg,
              logoCircleColor: s.logoCircleColor,
              logoCircleOpacity: s.logoCircleOpacity,
              logoCircleRadiusScale: s.logoCircleRadiusScale,
              ringRotateEnabled: s.ringRotateEnabled,
              ringRotateSpeed: s.ringRotateSpeed,
              ringRotateDir: s.ringRotateDir,
              ringStartAngle: s.ringStartAngle,
              ringRadius: s.ringRadius,
              ringWidth: s.ringWidth,
              ringColor: s.ringColor,
              ringCap: s.ringCap,
              trackOpacity: s.trackOpacity,
              ringShadow: s.ringShadow,
              title: s.title,
              artist: s.artist,
              fontFamily: s.fontFamily,
              textColor: s.textColor,
              titleSize: s.titleSize,
              artistSize: s.artistSize,
              textGap: s.textGap,
              textShadow: s.textShadow,
            },
            lyricsEnabled: s.lyricsEnabled,
            lyricsCues: params.lyricsCues,
            lyricsConfig: {
              width: params.width,
              height: params.height,
              fontFamily: s.lyricsFont,
              color: s.lyricsColor,
              size: s.lyricsSize,
              posY: s.lyricsPosY,
              anim: s.lyricsAnim,
              fadeDur: s.lyricsFadeDur,
              offset: s.lyricsOffset,
              uppercase: s.lyricsUppercase,
              shadow: s.lyricsShadow,
              stroke: s.lyricsStroke,
              strokeWidth: s.lyricsStrokeWidth,
            },
          },
        });
        nativeJobSpawned = true;

        params.showToast(
          `Exportando nativo ${params.width}×${params.height} @ ${params.fps} FPS (${encoder})...`,
          "info",
        );

        const result = await finishedPromise;
        if (result.cancelled) {
          params.showToast("Exportación cancelada.", "warning");
        } else if (result.success && result.outputPath) {
          params.onNativeProgress(
            1,
            params.totalDurationSec,
            params.totalDurationSec,
          );
          params.showToast(
            `¡Video exportado! Guardado en: ${result.outputPath}`,
            "success",
          );
        } else {
          params.showToast(
            result.error || "Error durante la exportación nativa.",
            "error",
          );
        }
      } catch (err) {
        if (!nativeJobSpawned && createdTempPaths.length > 0) {
          await invoke("cleanup_temp_files", { paths: createdTempPaths }).catch(
            () => {},
          );
        }
        const msg = err instanceof Error ? err.message : String(err);
        console.error("Error en exportación nativa:", err);
        params.showToast("Error al exportar: " + msg, "error");
      } finally {
        cleanupListeners();
        nativeRunningRef.current = false;
        setIsRecording(false);
        params.onAfterStop();
      }
    },
    [cleanupListeners],
  );

  const startRecording = useCallback(
    async (params: StartRecordingParams) => {
      if (nativeRunningRef.current) return;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        return;
      }

      if (params.mimeType.startsWith("ffmpeg:")) {
        await runNativeExport(params);
        return;
      }

      if (typeof MediaRecorder === "undefined") {
        params.showToast(
          "Tu navegador no soporta MediaRecorder para exportar video.",
          "error",
        );
        return;
      }

      try {
        cancelFlagRef.current = false;
        chunksRef.current = [];
        setIsRecording(true);

        await params.onPrepare();

        const canvasStream = params.canvas.captureStream(params.fps);
        const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

        if (params.hasAudio) {
          const audioTracks = await params.getAudioTracks();
          if (audioTracks.length > 0) {
            tracks.push(...audioTracks);
          }
        }

        const combinedStream = new MediaStream(tracks);
        const recorderOptions: MediaRecorderOptions = {
          videoBitsPerSecond: params.bitrate,
        };
        if (params.mimeType) {
          recorderOptions.mimeType = params.mimeType;
        }

        const recorder = new MediaRecorder(combinedStream, recorderOptions);
        recorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            chunksRef.current.push(e.data);
          }
        };

        recorder.onstop = () => {
          const wasCancelled = cancelFlagRef.current;
          recorderRef.current = null;
          setIsRecording(false);
          params.onAfterStop();

          if (wasCancelled) {
            params.showToast("Grabación cancelada.", "warning");
            return;
          }

          if (chunksRef.current.length === 0) {
            params.showToast("No se capturaron datos de video.", "error");
            return;
          }

          const matchedFormat = params.formats.find(
            (f) => f.mime === params.mimeType,
          );
          const ext = matchedFormat?.ext || "webm";
          const blobType = params.mimeType || `video/${ext}`;
          const blob = new Blob(chunksRef.current, { type: blobType });
          const downloadUrl = URL.createObjectURL(blob);

          const fallbackAudioBase = params.audioAsset?.name.replace(
            /\.[^/.]+$/,
            "",
          );
          const safeTitle = sanitizeFilename(
            params.settings.showSongInfo
              ? params.settings.title
              : fallbackAudioBase || params.settings.title,
          );
          const a = document.createElement("a");
          a.href = downloadUrl;
          a.download = `${safeTitle}_${params.height}p_${params.fps}fps.${ext}`;
          document.body.appendChild(a);
          a.click();
          a.remove();

          window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);
          params.showToast(
            `¡Video exportado con éxito en ${params.width}×${params.height}!`,
            "success",
          );
        };

        recorder.start(250);
        await params.onStarted();

        params.showToast(
          `Grabando en ${params.width}×${params.height} a ${params.fps} FPS... Mantén esta ventana activa.`,
          "info",
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("Error al iniciar la grabación:", err);
        if (recorderRef.current && recorderRef.current.state !== "inactive") {
          cancelFlagRef.current = true;
          recorderRef.current.stop();
        }
        recorderRef.current = null;
        setIsRecording(false);
        params.onAfterStop();
        params.showToast("Error al iniciar la grabación: " + msg, "error");
      }
    },
    [runNativeExport],
  );

  const stopRecording = useCallback((cancel = false) => {
    if (nativeRunningRef.current) {
      void invoke("stop_native_export", { cancel });
      return;
    }

    const recorder = recorderRef.current;
    if (!recorder) return;
    cancelFlagRef.current = cancel;
    if (recorder.state !== "inactive") {
      recorder.stop();
    }
  }, []);

  return {
    isRecording,
    startRecording,
    stopRecording,
  };
}
