export type BgMode = "color" | "image" | "video" | "transparent";
export type RingCap = "round" | "butt";
export type RingRotateDir = 1 | -1;
export type ResolutionOption = 720 | 1080 | 2160;
export type FpsOption = 30 | 60;
export type ToastType = "info" | "success" | "error" | "warning";
export type LyricsAnim = "fade" | "fade-zoom" | "fade-slide" | "none";
export type OverlayCorner = "top-left" | "bottom-right";

export interface LyricCue {
  start: number;
  end: number;
  lines: string[];
}

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
}

export interface ExportFormatOption {
  label: string;
  mime: string;
  ext: string;
}

export interface MediaAssetSource {
  name: string;
  /** Ruta absoluta del sistema operativo en Tauri (cero copias en RAM o disco) */
  nativePath?: string;
  /** URL reproducible en el WebView (asset:// en Tauri o blob: en navegador) */
  previewUrl: string;
  /** Archivo File original cuando proviene de <input type="file"> en navegador */
  file?: File;
  /** Indica si previewUrl es un ObjectURL temporal que debe revocarse al limpiar */
  revokeOnCleanup: boolean;
}

export interface CustomFontAsset {
  family: string;
  asset: MediaAssetSource;
}

export interface OverlaySettings {
  // Resolución y FPS de salida
  resolution: ResolutionOption;
  fps: FpsOption;
  bitrate: number;
  exportMime: string;
  muteDuringRecord: boolean;

  // Visibilidad de elementos del overlay
  showLogo: boolean;
  showRing: boolean;
  showSongInfo: boolean;

  // Posición y escala general (normalizadas a 1920x1080)
  overlayCorner: OverlayCorner;
  marginX: number;
  marginY: number;
  overlayScale: number;

  // Logo
  logoScale: number;
  logoCircleBg: boolean;
  logoCircleColor: string;
  logoCircleOpacity: number;
  logoCircleRadiusScale: number;

  // Anillo de progreso y rotación orbital
  ringRotateEnabled: boolean;
  ringAutoBpm: boolean;
  ringBpmBeatsPerTurn: number;
  ringRotateSpeed: number;
  ringRotateDir: RingRotateDir;
  ringStartAngle: number;
  ringRadius: number;
  ringWidth: number;
  ringColor: string;
  ringCap: RingCap;
  trackOpacity: number;
  ringShadow: boolean;

  // Metadatos / Texto
  title: string;
  artist: string;
  fontFamily: string;
  textColor: string;
  titleSize: number;
  artistSize: number;
  textGap: number;
  textShadow: boolean;

  // Fondo
  bgMode: BgMode;
  bgColor: string;
  bgDarken: number;
  bgBlur: number;

  // Letras sincronizadas (.SRT / .VTT)
  lyricsEnabled: boolean;
  lyricsFont: string;
  lyricsColor: string;
  lyricsSize: number;
  lyricsPosY: number;
  lyricsAnim: LyricsAnim;
  lyricsFadeDur: number;
  lyricsOffset: number;
  lyricsUppercase: boolean;
  lyricsShadow: boolean;
  lyricsStroke: boolean;
  lyricsStrokeWidth: number;
}

export const RESOLUTION_DIMENSIONS: Record<
  ResolutionOption,
  { width: number; height: number }
> = {
  720: { width: 1280, height: 720 },
  1080: { width: 1920, height: 1080 },
  2160: { width: 3840, height: 2160 },
};

export const DEFAULT_SETTINGS: OverlaySettings = {
  resolution: 1080,
  fps: 60,
  bitrate: 16000000,
  exportMime: "",
  muteDuringRecord: false,

  showLogo: true,
  showRing: true,
  showSongInfo: true,

  overlayCorner: "top-left",
  marginX: 48,
  marginY: 42,
  overlayScale: 1.0,

  logoScale: 0.68,
  logoCircleBg: false,
  logoCircleColor: "#ffffff",
  logoCircleOpacity: 1.0,
  logoCircleRadiusScale: 0.88,

  ringRotateEnabled: true,
  ringAutoBpm: true,
  ringBpmBeatsPerTurn: 32,
  ringRotateSpeed: 18,
  ringRotateDir: 1,
  ringStartAngle: -90,
  ringRadius: 88,
  ringWidth: 4.5,
  ringColor: "#ffffff",
  ringCap: "round",
  trackOpacity: 0.0,
  ringShadow: true,

  title: "Título de la canción",
  artist: "Nombre del artista",
  fontFamily: "Montserrat",
  textColor: "#ffffff",
  titleSize: 40,
  artistSize: 30,
  textGap: 28,
  textShadow: true,

  bgMode: "color",
  bgColor: "#12141a",
  bgDarken: 0.25,
  bgBlur: 0,

  lyricsEnabled: true,
  lyricsFont: "Permanent Marker",
  lyricsColor: "#ffffff",
  lyricsSize: 76,
  lyricsPosY: 0.54,
  lyricsAnim: "fade",
  lyricsFadeDur: 0.25,
  lyricsOffset: 0.0,
  lyricsUppercase: true,
  lyricsShadow: true,
  lyricsStroke: false,
  lyricsStrokeWidth: 6,
};
