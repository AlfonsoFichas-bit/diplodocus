import type { ExportFormatOption } from "../types/studio";

const CANDIDATE_FORMATS: ExportFormatOption[] = [
  { label: "WebM VP9 (Alta calidad / Alfa)", mime: "video/webm;codecs=vp9,opus", ext: "webm" },
  { label: "WebM VP8 (Compatible / Alfa)", mime: "video/webm;codecs=vp8,opus", ext: "webm" },
  { label: "WebM Estándar", mime: "video/webm", ext: "webm" },
  { label: "MP4 H.264 (Si soportado)", mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" },
  { label: "MP4 Estándar", mime: "video/mp4", ext: "mp4" },
];

export function getFfmpegExportFormats(): ExportFormatOption[] {
  return [
    {
      label: "MP4 H.264 (FFmpeg · Alta compatibilidad)",
      mime: "ffmpeg:mp4",
      ext: "mp4",
    },
    {
      label: "WebM VP9 (FFmpeg · Alta calidad / Alfa)",
      mime: "ffmpeg:webm_vp9",
      ext: "webm",
    },
    {
      label: "WebM VP8 (FFmpeg · Compatible / Alfa)",
      mime: "ffmpeg:webm_vp8",
      ext: "webm",
    },
  ];
}

/**
 * Detecta los formatos de video soportados por MediaRecorder en el entorno actual.
 */
export function getSupportedExportFormats(): ExportFormatOption[] {
  if (typeof MediaRecorder === "undefined") {
    return [{ label: "Automático del navegador", mime: "", ext: "webm" }];
  }

  const supported = CANDIDATE_FORMATS.filter((c) =>
    MediaRecorder.isTypeSupported(c.mime),
  );

  if (supported.length === 0) {
    return [{ label: "Automático del navegador", mime: "", ext: "webm" }];
  }

  return supported;
}
