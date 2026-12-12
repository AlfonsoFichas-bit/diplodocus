import { useRef } from "react";
import type {
  CustomFontAsset,
  MediaAssetSource,
  OverlaySettings,
} from "../../types/studio";
import {
  createAssetFromFile,
  isTauriRuntime,
  pickNativeFontAsset,
} from "../../utils/nativeFilePicker";
import { AccordionSection } from "../ui/AccordionSection";
import { SliderField } from "../ui/SliderField";

interface SongTextSectionProps {
  settings: OverlaySettings;
  systemFonts: string[];
  customFonts: CustomFontAsset[];
  onUpdate: <K extends keyof OverlaySettings>(
    key: K,
    value: OverlaySettings[K],
  ) => void;
  onCustomFontSelect: (
    asset: MediaAssetSource,
    target: "song" | "lyrics",
  ) => void;
}

const STUDIO_SONG_FONTS = new Set([
  "Montserrat",
  "Inter",
  "Roboto",
  "system-ui",
]);

export function SongTextSection({
  settings,
  systemFonts,
  customFonts,
  onUpdate,
  onCustomFontSelect,
}: SongTextSectionProps) {
  const fontInputRef = useRef<HTMLInputElement>(null);
  const customFontNames = new Set(customFonts.map((cf) => cf.family));
  const extraSystemFonts = systemFonts.filter(
    (f) => !STUDIO_SONG_FONTS.has(f) && !customFontNames.has(f),
  );

  const handlePickCustomFont = async () => {
    if (isTauriRuntime()) {
      const asset = await pickNativeFontAsset();
      if (asset) onCustomFontSelect(asset, "song");
      return;
    }
    fontInputRef.current?.click();
  };
  const hasBadge = settings.showLogo || settings.showRing;

  return (
    <AccordionSection
      title="3. Datos de la Canción"
      defaultOpen
      iconBgClass="bg-emerald-500/15 text-emerald-400"
      badge={
        !settings.showSongInfo ? (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-studio-bg border border-studio-border text-slate-400">
            Oculto
          </span>
        ) : undefined
      }
      icon={
        <svg
          className="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
        >
          <polyline points="4 7 4 4 20 4 20 7" />
          <line x1="9" y1="20" x2="15" y2="20" />
          <line x1="12" y1="4" x2="12" y2="20" />
        </svg>
      }
    >
      {/* Activar / Desactivar datos de la canción */}
      <label className="flex items-center justify-between bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2 cursor-pointer">
        <span className="text-emerald-200 font-semibold">
          Mostrar título y artista
        </span>
        <input
          type="checkbox"
          checked={settings.showSongInfo}
          onChange={(e) => onUpdate("showSongInfo", e.target.checked)}
          className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
        />
      </label>

      <div
        className={`space-y-3 transition-opacity ${
          settings.showSongInfo ? "" : "opacity-40 pointer-events-none"
        }`}
      >
        <div>
          <label htmlFor="songTitle" className="block text-slate-300 mb-1">
            Título de la canción
          </label>
          <input
            id="songTitle"
            type="text"
            value={settings.title}
            onChange={(e) => onUpdate("title", e.target.value)}
            placeholder="Ej: Título de la canción"
            className="w-full bg-studio-bg border border-studio-border rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label htmlFor="songArtist" className="block text-slate-300 mb-1">
            Artista(s)
          </label>
          <input
            id="songArtist"
            type="text"
            value={settings.artist}
            onChange={(e) => onUpdate("artist", e.target.value)}
            placeholder="Ej: Nombre del artista"
            className="w-full bg-studio-bg border border-studio-border rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 items-end">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="fontFamily" className="text-slate-300">
                Tipografía
              </label>
              <button
                type="button"
                title="Cargar archivo de fuente (.ttf / .otf)"
                onClick={() => void handlePickCustomFont()}
                className="text-[10px] font-semibold text-emerald-300 hover:text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 rounded px-1.5 py-0.5 transition"
              >
                + .TTF/.OTF
              </button>
              <input
                ref={fontInputRef}
                type="file"
                accept=".ttf,.otf,.ttc"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onCustomFontSelect(createAssetFromFile(file), "song");
                  }
                  e.target.value = "";
                }}
              />
            </div>
            <select
              id="fontFamily"
              value={settings.fontFamily}
              onChange={(e) => onUpdate("fontFamily", e.target.value)}
              className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
            >
              <optgroup label="Estudio (Locales)">
                <option value="Montserrat">Montserrat (1:1)</option>
                <option value="Inter">Inter</option>
                <option value="Roboto">Roboto</option>
                <option value="system-ui">Sistema (Sans)</option>
              </optgroup>
              {customFonts.length > 0 && (
                <optgroup label="Fuentes cargadas (.TTF/.OTF)">
                  {customFonts.map((cf) => (
                    <option key={cf.family} value={cf.family}>
                      {cf.family}
                    </option>
                  ))}
                </optgroup>
              )}
              {extraSystemFonts.length > 0 && (
                <optgroup label="Fuentes del sistema">
                  {extraSystemFonts.map((font) => (
                    <option key={font} value={font}>
                      {font}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="color"
              value={settings.textColor}
              onChange={(e) => onUpdate("textColor", e.target.value)}
              className="w-8 h-8"
            />
            <div>
              <div className="text-slate-300">Color Texto</div>
              <div className="text-[10px] text-slate-400">Título y artista</div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SliderField
            label="Tamaño Título"
            valueDisplay={`${settings.titleSize}px`}
            value={settings.titleSize}
            min={18}
            max={72}
            onChange={(v) => onUpdate("titleSize", v)}
          />
          <SliderField
            label="Tamaño Artista"
            valueDisplay={`${settings.artistSize}px`}
            value={settings.artistSize}
            min={14}
            max={56}
            onChange={(v) => onUpdate("artistSize", v)}
          />
        </div>

        <div className={hasBadge ? "" : "opacity-45 pointer-events-none"}>
          <SliderField
            label="Separación del Anillo / Logo"
            valueDisplay={`${settings.textGap}px`}
            value={settings.textGap}
            min={8}
            max={80}
            onChange={(v) => onUpdate("textGap", v)}
          />
        </div>

        <label className="flex items-center justify-between bg-studio-bg/80 border border-studio-border rounded-xl px-3 py-2 cursor-pointer">
          <span className="text-slate-300">Sombra suave para legibilidad</span>
          <input
            type="checkbox"
            checked={settings.textShadow}
            onChange={(e) => onUpdate("textShadow", e.target.checked)}
            className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
          />
        </label>
      </div>
    </AccordionSection>
  );
}
