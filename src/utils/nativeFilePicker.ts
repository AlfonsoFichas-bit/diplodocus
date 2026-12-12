import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { CustomFontAsset, MediaAssetSource } from "../types/studio";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function extractFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export function createAssetFromNativePath(nativePath: string): MediaAssetSource {
  return {
    name: extractFileName(nativePath),
    nativePath,
    previewUrl: convertFileSrc(nativePath),
    revokeOnCleanup: false,
  };
}

export function createAssetFromFile(file: File): MediaAssetSource {
  return {
    name: file.name,
    previewUrl: URL.createObjectURL(file),
    file,
    revokeOnCleanup: true,
  };
}

export function revokeAssetSource(
  asset: MediaAssetSource | null | undefined,
): void {
  if (asset?.revokeOnCleanup && asset.previewUrl) {
    URL.revokeObjectURL(asset.previewUrl);
  }
}

export async function pickNativeAudioAsset(): Promise<MediaAssetSource | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    title: "Seleccionar canción",
    filters: [
      {
        name: "Audio",
        extensions: ["mp3", "wav", "ogg", "m4a", "flac", "aac", "opus"],
      },
    ],
  });
  if (typeof selected !== "string" || !selected) return null;
  return createAssetFromNativePath(selected);
}

export async function pickNativeImageAsset(
  title = "Seleccionar imagen",
): Promise<MediaAssetSource | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    title,
    filters: [
      {
        name: "Imágenes",
        extensions: ["png", "svg", "jpg", "jpeg", "webp"],
      },
    ],
  });
  if (typeof selected !== "string" || !selected) return null;
  return createAssetFromNativePath(selected);
}

export async function pickNativeVideoAsset(): Promise<MediaAssetSource | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    title: "Seleccionar video de fondo",
    filters: [
      {
        name: "Video",
        extensions: ["mp4", "webm", "mov", "mkv"],
      },
    ],
  });
  if (typeof selected !== "string" || !selected) return null;
  return createAssetFromNativePath(selected);
}

export async function pickNativeFontAsset(): Promise<MediaAssetSource | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    title: "Seleccionar fuente tipográfica (.TTF / .OTF)",
    filters: [
      {
        name: "Fuentes",
        extensions: ["ttf", "otf", "ttc"],
      },
    ],
  });
  if (typeof selected !== "string" || !selected) return null;
  return createAssetFromNativePath(selected);
}

/**
 * Inspecciona el nombre real de familia OpenType (vía Rust `fontdb` en Tauri o nombre limpio en web)
 * y registra la fuente en `document.fonts` para previsualización inmediata en Canvas 2D.
 */
export async function loadAndRegisterCustomFont(
  asset: MediaAssetSource,
): Promise<CustomFontAsset> {
  let family = asset.name
    .replace(/\.[^/.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();

  if (isTauriRuntime()) {
    if (asset.nativePath) {
      family = await invoke<string>("inspect_font_file", {
        path: asset.nativePath,
      });
    } else if (asset.file) {
      const bytes = new Uint8Array(await asset.file.arrayBuffer());
      family = await invoke<string>("inspect_font_family", bytes);
    }
  }

  if (!family) {
    family = "Custom Studio Font";
  }

  const faceSource = asset.file
    ? await asset.file.arrayBuffer()
    : `url("${asset.previewUrl}")`;
  const fontFace = new FontFace(family, faceSource);
  const loaded = await fontFace.load();
  document.fonts.add(loaded);

  return { family, asset };
}

export async function readNativeSubtitleFile(
  nativePath: string,
): Promise<{ name: string; content: string }> {
  const content = await invoke<string>("read_text_file", { path: nativePath });
  return {
    name: extractFileName(nativePath),
    content,
  };
}

export async function pickNativeSrtFile(): Promise<{
  name: string;
  content: string;
} | null> {
  const selected = await open({
    multiple: false,
    directory: false,
    title: "Seleccionar subtítulos (.SRT / .VTT)",
    filters: [
      {
        name: "Subtítulos",
        extensions: ["srt", "vtt", "txt"],
      },
    ],
  });
  if (typeof selected !== "string" || !selected) return null;
  return readNativeSubtitleFile(selected);
}
