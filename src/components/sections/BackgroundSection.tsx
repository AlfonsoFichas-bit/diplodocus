import { useRef } from "react";
import type {
  BgMode,
  MediaAssetSource,
  OverlaySettings,
} from "../../types/studio";
import {
  createAssetFromFile,
  isTauriRuntime,
  pickNativeImageAsset,
  pickNativeVideoAsset,
} from "../../utils/nativeFilePicker";
import { AccordionSection } from "../ui/AccordionSection";
import { SliderField } from "../ui/SliderField";

interface BackgroundSectionProps {
  settings: OverlaySettings;
  bgImageName: string;
  bgVideoName: string;
  onUpdate: <K extends keyof OverlaySettings>(
    key: K,
    value: OverlaySettings[K],
  ) => void;
  onBgImageSelect: (asset: MediaAssetSource) => void;
  onBgVideoSelect: (asset: MediaAssetSource) => void;
}

const BG_MODES: { id: BgMode; label: string }[] = [
  { id: "color", label: "Color" },
  { id: "image", label: "Imagen" },
  { id: "video", label: "Video" },
  { id: "transparent", label: "Alfa" },
];

const QUICK_COLORS: {
  color: string;
  label: string;
  className: string;
}[] = [
  {
    color: "#000000",
    label: "Negro",
    className:
      "bg-black border-slate-700 hover:border-white text-slate-200",
  },
  {
    color: "#12141a",
    label: "Gris Oscuro",
    className:
      "bg-[#12141a] border-slate-600 hover:border-white text-slate-200",
  },
  {
    color: "#00FF00",
    label: "Chroma Verde",
    className:
      "bg-[#00cc00]/20 border-[#00FF00]/50 hover:bg-[#00FF00]/30 text-[#7dff7d]",
  },
  {
    color: "#0000FF",
    label: "Chroma Azul",
    className:
      "bg-[#0000ff]/20 border-[#3b82f6]/50 hover:bg-[#0000ff]/35 text-blue-300",
  },
];

export function BackgroundSection({
  settings,
  bgImageName,
  bgVideoName,
  onUpdate,
  onBgImageSelect,
  onBgVideoSelect,
}: BackgroundSectionProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const handlePickImage = async () => {
    if (isTauriRuntime()) {
      const asset = await pickNativeImageAsset("Seleccionar imagen de fondo");
      if (asset) onBgImageSelect(asset);
      return;
    }
    imageInputRef.current?.click();
  };

  const handlePickVideo = async () => {
    if (isTauriRuntime()) {
      const asset = await pickNativeVideoAsset();
      if (asset) onBgVideoSelect(asset);
      return;
    }
    videoInputRef.current?.click();
  };

  return (
    <AccordionSection
      title="5. Fondo del Video"
      iconBgClass="bg-amber-500/15 text-amber-400"
      icon={
        <svg
          className="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
        >
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      }
    >
      {/* Pestañas de modo de fondo */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-studio-bg border border-studio-border">
        {BG_MODES.map((mode) => {
          const active = settings.bgMode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onUpdate("bgMode", mode.id)}
              className={`py-1.5 rounded-lg transition ${
                active
                  ? "font-semibold bg-indigo-600 text-white"
                  : "font-medium text-slate-400 hover:text-white"
              }`}
            >
              {mode.label}
            </button>
          );
        })}
      </div>

      {/* Panel Color */}
      {settings.bgMode === "color" && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={settings.bgColor}
              onChange={(e) => onUpdate("bgColor", e.target.value)}
              className="w-10 h-9"
            />
            <div className="flex-1">
              <div className="text-slate-300 font-medium">Color sólido</div>
              <div className="text-[10px] font-mono text-slate-400">
                {settings.bgColor.toUpperCase()}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {QUICK_COLORS.map((item) => (
              <button
                key={item.color}
                type="button"
                onClick={() => onUpdate("bgColor", item.color)}
                className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium transition ${item.className}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Panel Imagen */}
      {settings.bgMode === "image" && (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void handlePickImage()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-studio-bg border border-dashed border-slate-600 hover:border-amber-400 cursor-pointer transition text-slate-300"
          >
            <span className="truncate">{bgImageName}</span>
          </button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onBgImageSelect(createAssetFromFile(file));
            }}
          />
        </div>
      )}

      {/* Panel Video */}
      {settings.bgMode === "video" && (
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void handlePickVideo()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-studio-bg border border-dashed border-slate-600 hover:border-amber-400 cursor-pointer transition text-slate-300"
          >
            <span className="truncate">{bgVideoName}</span>
          </button>
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onBgVideoSelect(createAssetFromFile(file));
            }}
          />
          <p className="text-[11px] text-slate-400">
            El video se reproduce en bucle silencioso sincronizado con el
            lienzo.
          </p>
        </div>
      )}

      {/* Panel Transparente */}
      {settings.bgMode === "transparent" && (
        <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-[11px] text-cyan-200 leading-relaxed">
          <strong>Modo Alfa (Transparente):</strong> El lienzo renderiza sin
          fondo. Al exportar en formato <strong>WebM (VP9/VP8)</strong>{" "}
          conservará la transparencia real para arrastrarlo sobre Premiere,
          CapCut, DaVinci o OBS.
        </div>
      )}

      {/* Ajustes de Oscurecimiento y Desenfoque (Imagen y Video) */}
      {(settings.bgMode === "image" || settings.bgMode === "video") && (
        <div className="space-y-2.5 pt-1 border-t border-studio-border/60">
          <SliderField
            label="Oscurecer fondo"
            valueDisplay={`${Math.round(settings.bgDarken * 100)}%`}
            value={Math.round(settings.bgDarken * 100)}
            min={0}
            max={85}
            onChange={(v) => onUpdate("bgDarken", v / 100)}
          />
          <SliderField
            label="Desenfoque (Blur)"
            valueDisplay={`${settings.bgBlur}px`}
            value={settings.bgBlur}
            min={0}
            max={20}
            onChange={(v) => onUpdate("bgBlur", v)}
          />
        </div>
      )}
    </AccordionSection>
  );
}
