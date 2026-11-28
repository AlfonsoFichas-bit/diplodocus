import type { OverlaySettings } from "../../types/studio";
import { AccordionSection } from "../ui/AccordionSection";
import { SliderField } from "../ui/SliderField";

interface SongTextSectionProps {
  settings: OverlaySettings;
  systemFonts: string[];
  onUpdate: <K extends keyof OverlaySettings>(
    key: K,
    value: OverlaySettings[K],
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
  onUpdate,
}: SongTextSectionProps) {
  const extraSystemFonts = systemFonts.filter(
    (f) => !STUDIO_SONG_FONTS.has(f),
  );
  return (
    <AccordionSection
      title="3. Datos de la Canción"
      defaultOpen
      iconBgClass="bg-emerald-500/15 text-emerald-400"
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
      <div>
        <label htmlFor="songTitle" className="block text-slate-300 mb-1">
          Título de la canción
        </label>
        <input
          id="songTitle"
          type="text"
          value={settings.title}
          onChange={(e) => onUpdate("title", e.target.value)}
          placeholder="Ej: Dirty Pleasures"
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
          placeholder="Ej: Purple Disco Machine"
          className="w-full bg-studio-bg border border-studio-border rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
        />
      </div>

      <div className="grid grid-cols-2 gap-3 items-end">
        <div>
          <label htmlFor="fontFamily" className="block text-slate-300 mb-1">
            Tipografía
          </label>
          <select
            id="fontFamily"
            value={settings.fontFamily}
            onChange={(e) => onUpdate("fontFamily", e.target.value)}
            className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
          >
            <optgroup label="Estudio">
              <option value="Montserrat">Montserrat (1:1)</option>
              <option value="Inter">Inter</option>
              <option value="Roboto">Roboto</option>
              <option value="system-ui">Sistema (Sans)</option>
            </optgroup>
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

      <SliderField
        label="Separación del Anillo"
        valueDisplay={`${settings.textGap}px`}
        value={settings.textGap}
        min={8}
        max={80}
        onChange={(v) => onUpdate("textGap", v)}
      />

      <label className="flex items-center justify-between bg-studio-bg/80 border border-studio-border rounded-xl px-3 py-2 cursor-pointer">
        <span className="text-slate-300">Sombra suave para legibilidad</span>
        <input
          type="checkbox"
          checked={settings.textShadow}
          onChange={(e) => onUpdate("textShadow", e.target.checked)}
          className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
        />
      </label>
    </AccordionSection>
  );
}
