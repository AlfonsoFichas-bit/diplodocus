import { useRef } from "react";
import type {
  CustomFontAsset,
  LyricsAnim,
  MediaAssetSource,
  OverlaySettings,
} from "../../types/studio";
import {
  createAssetFromFile,
  isTauriRuntime,
  pickNativeFontAsset,
  pickNativeSrtFile,
} from "../../utils/nativeFilePicker";
import { AccordionSection } from "../ui/AccordionSection";
import { SliderField } from "../ui/SliderField";

interface LyricsSectionProps {
  settings: OverlaySettings;
  systemFonts: string[];
  customFonts: CustomFontAsset[];
  srtFileName: string;
  srtCountBadge: string;
  onUpdate: <K extends keyof OverlaySettings>(
    key: K,
    value: OverlaySettings[K],
  ) => void;
  onSrtSelect: (name: string, rawText: string) => void;
  onLoadDemo: () => void;
  onClearLyrics: () => void;
  onCustomFontSelect: (
    asset: MediaAssetSource,
    target: "song" | "lyrics",
  ) => void;
}

const STUDIO_LYRICS_FONTS = new Set([
  "Permanent Marker",
  "Sedgwick Ave",
  "Montserrat",
  "Oswald",
  "Inter",
]);

export function LyricsSection({
  settings,
  systemFonts,
  customFonts,
  srtFileName,
  srtCountBadge,
  onUpdate,
  onSrtSelect,
  onLoadDemo,
  onClearLyrics,
  onCustomFontSelect,
}: LyricsSectionProps) {
  const srtInputRef = useRef<HTMLInputElement>(null);
  const fontInputRef = useRef<HTMLInputElement>(null);
  const customFontNames = new Set(customFonts.map((cf) => cf.family));
  const extraSystemFonts = systemFonts.filter(
    (f) => !STUDIO_LYRICS_FONTS.has(f) && !customFontNames.has(f),
  );

  const handlePickCustomFont = async () => {
    if (isTauriRuntime()) {
      const asset = await pickNativeFontAsset();
      if (asset) onCustomFontSelect(asset, "lyrics");
      return;
    }
    fontInputRef.current?.click();
  };

  const offsetSign = settings.lyricsOffset > 0 ? "+" : "";

  const handlePickSrt = async () => {
    if (isTauriRuntime()) {
      try {
        const res = await pickNativeSrtFile();
        if (res) onSrtSelect(res.name, res.content);
      } catch {
        onSrtSelect("", "");
      }
      return;
    }
    srtInputRef.current?.click();
  };

  return (
    <AccordionSection
      title="4. Letras / Lyric Video (.SRT)"
      defaultOpen
      iconBgClass="bg-fuchsia-500/15 text-fuchsia-400"
      icon={
        <svg
          className="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <line x1="8" y1="9" x2="16" y2="9" />
          <line x1="8" y1="13" x2="13" y2="13" />
        </svg>
      }
    >
      {/* Activar / Desactivar letras */}
      <label className="flex items-center justify-between bg-fuchsia-500/10 border border-fuchsia-500/30 rounded-xl px-3 py-2 cursor-pointer">
        <span className="text-fuchsia-200 font-semibold">
          Mostrar letras sincronizadas
        </span>
        <input
          type="checkbox"
          checked={settings.lyricsEnabled}
          onChange={(e) => onUpdate("lyricsEnabled", e.target.checked)}
          className="w-4 h-4 accent-fuchsia-500 rounded cursor-pointer"
        />
      </label>

      {/* Subir archivo .SRT / .VTT */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="font-medium text-slate-300">
            Subtítulos (.SRT / .VTT)
          </label>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-500/30">
            {srtCountBadge}
          </span>
        </div>
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => void handlePickSrt()}
            className="flex-1 min-w-0 flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-studio-bg border border-dashed border-slate-600 hover:border-fuchsia-400 cursor-pointer transition text-slate-300"
          >
            <svg
              className="w-4 h-4 text-fuchsia-400 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="8" y1="13" x2="16" y2="13" />
              <line x1="8" y1="17" x2="13" y2="17" />
            </svg>
            <span className="truncate">{srtFileName}</span>
          </button>
          <input
            ref={srtInputRef}
            type="file"
            accept=".srt,.vtt,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void file
                  .text()
                  .then((raw) => onSrtSelect(file.name, raw))
                  .catch(() => onSrtSelect("", ""));
              }
            }}
          />
          <button
            type="button"
            title="Cargar letras de ejemplo"
            onClick={() => {
              if (srtInputRef.current) srtInputRef.current.value = "";
              onLoadDemo();
            }}
            className="px-2.5 rounded-xl bg-studio-bg hover:bg-white/10 text-slate-300 border border-studio-border transition text-xs"
          >
            Demo
          </button>
          <button
            type="button"
            title="Quitar letras"
            onClick={() => {
              if (srtInputRef.current) srtInputRef.current.value = "";
              onClearLyrics();
            }}
            className="px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition text-xs"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Controles de estilo y sincronización */}
      <div
        className={`space-y-3 transition-opacity ${
          settings.lyricsEnabled ? "" : "opacity-40 pointer-events-none"
        }`}
      >
        <div className="grid grid-cols-2 gap-3 items-end">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="lyricsFont" className="text-slate-300">
                Tipografía Letras
              </label>
              <button
                type="button"
                title="Cargar archivo de fuente (.ttf / .otf)"
                onClick={() => void handlePickCustomFont()}
                className="text-[10px] font-semibold text-fuchsia-300 hover:text-fuchsia-200 bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-500/30 rounded px-1.5 py-0.5 transition"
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
                    onCustomFontSelect(createAssetFromFile(file), "lyrics");
                  }
                  e.target.value = "";
                }}
              />
            </div>
            <select
              id="lyricsFont"
              value={settings.lyricsFont}
              onChange={(e) => onUpdate("lyricsFont", e.target.value)}
              className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
            >
              <optgroup label="Estudio (Locales)">
                <option value="Permanent Marker">Brush 1:1 (Marker)</option>
                <option value="Sedgwick Ave">Manuscrita (Brush)</option>
                <option value="Montserrat">Montserrat Bold</option>
                <option value="Oswald">Oswald Condensada</option>
                <option value="Inter">Inter Moderna</option>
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
              value={settings.lyricsColor}
              onChange={(e) => onUpdate("lyricsColor", e.target.value)}
              className="w-8 h-8"
            />
            <div>
              <div className="text-slate-300">Color Letra</div>
              <div className="text-[10px] font-mono text-slate-400">
                {settings.lyricsColor.toUpperCase()}
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SliderField
            label="Tamaño"
            valueDisplay={`${settings.lyricsSize}px`}
            value={settings.lyricsSize}
            min={32}
            max={140}
            onChange={(v) => onUpdate("lyricsSize", v)}
          />
          <SliderField
            label="Posición Y"
            valueDisplay={`${Math.round(settings.lyricsPosY * 100)}%`}
            value={Math.round(settings.lyricsPosY * 100)}
            min={20}
            max={88}
            onChange={(v) => onUpdate("lyricsPosY", v / 100)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="lyricsAnim" className="block text-slate-300 mb-1">
              Animación
            </label>
            <select
              id="lyricsAnim"
              value={settings.lyricsAnim}
              onChange={(e) =>
                onUpdate("lyricsAnim", e.target.value as LyricsAnim)
              }
              className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-fuchsia-500"
            >
              <option value="fade">Fade suave (1:1)</option>
              <option value="fade-zoom">Fade + Zoom</option>
              <option value="fade-slide">Fade + Deslizar</option>
              <option value="none">Instantáneo</option>
            </select>
          </div>
          <SliderField
            label="Duración Fade"
            valueDisplay={`${settings.lyricsFadeDur.toFixed(2)}s`}
            value={settings.lyricsFadeDur}
            min={0.05}
            max={0.8}
            step={0.05}
            onChange={(v) => onUpdate("lyricsFadeDur", v)}
          />
        </div>

        <SliderField
          label="Ajuste de tiempo (Offset)"
          valueDisplay={`${offsetSign}${settings.lyricsOffset.toFixed(1)}s`}
          valueClassName="text-cyan-300 font-mono"
          value={settings.lyricsOffset}
          min={-3}
          max={3}
          step={0.1}
          onChange={(v) => onUpdate("lyricsOffset", v)}
        />

        <div className="grid grid-cols-3 gap-2 pt-1">
          <label className="flex items-center gap-1.5 bg-studio-bg/80 border border-studio-border rounded-lg px-2 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.lyricsUppercase}
              onChange={(e) => onUpdate("lyricsUppercase", e.target.checked)}
              className="w-3.5 h-3.5 accent-fuchsia-500 rounded cursor-pointer"
            />
            <span className="text-[11px] text-slate-300">MAYÚS</span>
          </label>
          <label className="flex items-center gap-1.5 bg-studio-bg/80 border border-studio-border rounded-lg px-2 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.lyricsShadow}
              onChange={(e) => onUpdate("lyricsShadow", e.target.checked)}
              className="w-3.5 h-3.5 accent-fuchsia-500 rounded cursor-pointer"
            />
            <span className="text-[11px] text-slate-300">Sombra</span>
          </label>
          <label className="flex items-center gap-1.5 bg-studio-bg/80 border border-studio-border rounded-lg px-2 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.lyricsStroke}
              onChange={(e) => onUpdate("lyricsStroke", e.target.checked)}
              className="w-3.5 h-3.5 accent-fuchsia-500 rounded cursor-pointer"
            />
            <span className="text-[11px] text-slate-300">Borde</span>
          </label>
        </div>

        {settings.lyricsStroke && (
          <div className="p-2.5 rounded-xl bg-studio-bg/80 border border-studio-border">
            <SliderField
              label="Grosor del borde"
              valueDisplay={`${settings.lyricsStrokeWidth}px`}
              value={settings.lyricsStrokeWidth}
              min={1}
              max={18}
              step={0.5}
              onChange={(v) => onUpdate("lyricsStrokeWidth", v)}
            />
          </div>
        )}
      </div>
    </AccordionSection>
  );
}
