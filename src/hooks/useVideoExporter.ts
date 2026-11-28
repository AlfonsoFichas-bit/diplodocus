import { useCallback, useRef, useState } from "react";
import type { ExportFormatOption, ToastType } from "../types/studio";
import { sanitizeFilename } from "../utils/format";

export interface StartRecordingParams {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  mimeType: string;
  formats: ExportFormatOption[];
  title: string;
  hasAudio: boolean;
  getAudioTracks: () => Promise<MediaStreamTrack[]>;
  onPrepare: () => Promise<void>;
  onStarted: () => Promise<void>;
  onAfterStop: () => void;
  showToast: (message: string, type?: ToastType) => void;
}

/**
 * Encapsula la grabación y exportación del canvas + audio mediante MediaRecorder.
 */
export function useVideoExporter() {
  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelFlagRef = useRef(false);

  const startRecording = useCallback(async (params: StartRecordingParams) => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") return;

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

        const safeTitle = sanitizeFilename(params.title);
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

      // Arrancar el recorder primero para capturar el audio desde el
      // inicio exacto de la canción. El audio debe haber sido
      // pre-bufferizado en onPrepare (seeked + canplay) para que
      // play() empiece a producir señal de forma instantánea, sin gap.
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
  }, []);

  const stopRecording = useCallback((cancel = false) => {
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
