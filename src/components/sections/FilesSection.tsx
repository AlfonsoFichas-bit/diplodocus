import { useRef } from "react";
import type { MediaAssetSource } from "../../types/studio";
import {
  createAssetFromFile,
  isTauriRuntime,
  pickNativeAudioAsset,
  pickNativeImageAsset,
} from "../../utils/nativeFilePicker";
import { AccordionSection } from "../ui/AccordionSection";

interface FilesSectionProps {
  hasAudio: boolean;
  showLogo: boolean;
  audioFileName: string;
  logoFileName: string;
  onAudioSelect: (asset: MediaAssetSource) => void;
  onClearAudio: () => void;
  onLogoSelect: (asset: MediaAssetSource) => void;
  onResetLogo: () => void;
}

export function FilesSection({
  hasAudio,
  showLogo,
  audioFileName,
  logoFileName,
  onAudioSelect,
  onClearAudio,
  onLogoSelect,
  onResetLogo,
}: FilesSectionProps) {
  const audioInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const handleAudioClick = async () => {
    if (isTauriRuntime()) {
      const asset = await pickNativeAudioAsset();
      if (asset) onAudioSelect(asset);
      return;
    }
    audioInputRef.current?.click();
  };

  const handleLogoClick = async () => {
    if (isTauriRuntime()) {
      const asset = await pickNativeImageAsset("Seleccionar logo");
      if (asset) onLogoSelect(asset);
      return;
    }
    logoInputRef.current?.click();
  };

  return (
    <AccordionSection
      title="1. Archivos (Audio y Logo)"
      defaultOpen
      iconBgClass="bg-indigo-500/15 text-indigo-400"
      icon={
        <svg
          className="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
      }
    >
      {/* Subir Audio */}
      <div>
        <label className="block text-xs font-medium text-slate-300 mb-1.5">
          Canción (MP3, WAV, OGG, M4A, FLAC)
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleAudioClick()}
            className="flex-1 min-w-0 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-studio-bg border border-dashed border-slate-600 hover:border-indigo-400 cursor-pointer transition text-xs text-slate-300"
          >
            <svg
              className="w-4 h-4 text-indigo-400 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
            <span className="truncate">{audioFileName}</span>
          </button>
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onAudioSelect(createAssetFromFile(file));
            }}
          />
          {hasAudio && (
            <button
              type="button"
              title="Volver a modo simulación"
              onClick={() => {
                if (audioInputRef.current) audioInputRef.current.value = "";
                onClearAudio();
              }}
              className="px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition text-xs"
            >
              ✕
            </button>
          )}
        </div>
        <p className="text-[11px] text-slate-400 mt-1">
          Sin audio cargado se activa el{" "}
          <span className="text-cyan-400">Modo Simulación</span> para probar el
          diseño.
        </p>
      </div>

      {/* Subir Logo */}
      <div className={showLogo ? "" : "opacity-60"}>
        <div className="flex items-center justify-between mb-1.5">
          <label className="block text-xs font-medium text-slate-300">
            Tu Logo (PNG transparente, SVG, JPG)
          </label>
          {!showLogo && (
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-studio-bg border border-studio-border text-slate-400">
              Oculto
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleLogoClick()}
            className="flex-1 min-w-0 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-studio-bg border border-dashed border-slate-600 hover:border-cyan-400 cursor-pointer transition text-xs text-slate-300"
          >
            <svg
              className="w-4 h-4 text-cyan-400 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            <span className="truncate">{logoFileName}</span>
          </button>
          <input
            ref={logoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onLogoSelect(createAssetFromFile(file));
            }}
          />
          <button
            type="button"
            title="Restaurar logo de ejemplo"
            onClick={() => {
              if (logoInputRef.current) logoInputRef.current.value = "";
              onResetLogo();
            }}
            className="px-2.5 rounded-xl bg-studio-bg hover:bg-white/10 text-slate-300 border border-studio-border transition text-xs"
          >
            Demo
          </button>
        </div>
      </div>
    </AccordionSection>
  );
}
