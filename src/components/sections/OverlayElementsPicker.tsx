import type { OverlaySettings } from "../../types/studio";

interface OverlayElementsPickerProps {
  settings: OverlaySettings;
  onUpdateSetting: <K extends keyof OverlaySettings>(
    key: K,
    value: OverlaySettings[K],
  ) => void;
  onUpdateSettings: (patch: Partial<OverlaySettings>) => void;
}

interface OverlayPreset {
  id: string;
  label: string;
  showLogo: boolean;
  showRing: boolean;
  showSongInfo: boolean;
}

const OVERLAY_PRESETS: OverlayPreset[] = [
  {
    id: "all",
    label: "Completo (Logo + Anillo + Datos)",
    showLogo: true,
    showRing: true,
    showSongInfo: true,
  },
  {
    id: "lyrics-only",
    label: "Solo letras (Ocultar todo el overlay)",
    showLogo: false,
    showRing: false,
    showSongInfo: false,
  },
  {
    id: "song-only",
    label: "Solo título y artista",
    showLogo: false,
    showRing: false,
    showSongInfo: true,
  },
  {
    id: "logo-ring",
    label: "Logo y anillo (Sin datos)",
    showLogo: true,
    showRing: true,
    showSongInfo: false,
  },
  {
    id: "logo-song",
    label: "Logo y datos (Sin anillo)",
    showLogo: true,
    showRing: false,
    showSongInfo: true,
  },
  {
    id: "ring-song",
    label: "Anillo y datos (Sin logo)",
    showLogo: false,
    showRing: true,
    showSongInfo: true,
  },
  {
    id: "logo-only",
    label: "Solo logo",
    showLogo: true,
    showRing: false,
    showSongInfo: false,
  },
  {
    id: "ring-only",
    label: "Solo anillo de progreso",
    showLogo: false,
    showRing: true,
    showSongInfo: false,
  },
];

function getActivePresetId(settings: OverlaySettings): string {
  const matched = OVERLAY_PRESETS.find(
    (p) =>
      p.showLogo === settings.showLogo &&
      p.showRing === settings.showRing &&
      p.showSongInfo === settings.showSongInfo,
  );
  return matched ? matched.id : "all";
}

export function OverlayElementsPicker({
  settings,
  onUpdateSetting,
  onUpdateSettings,
}: OverlayElementsPickerProps) {
  const activePresetId = getActivePresetId(settings);
  const activeCount =
    Number(settings.showLogo) +
    Number(settings.showRing) +
    Number(settings.showSongInfo);

  const handlePresetChange = (presetId: string) => {
    const preset = OVERLAY_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onUpdateSettings({
      showLogo: preset.showLogo,
      showRing: preset.showRing,
      showSongInfo: preset.showSongInfo,
    });
  };

  return (
    <section className="bg-studio-card/70 border border-studio-border rounded-xl p-3 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-lg flex items-center justify-center bg-indigo-500/15 text-indigo-400">
            <svg
              className="w-3.5 h-3.5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <polygon points="12 2 2 7 12 12 22 7 12 2" />
              <polyline points="2 17 12 22 22 17" />
              <polyline points="2 12 12 17 22 12" />
            </svg>
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
            Elementos del Overlay
          </span>
        </div>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-studio-bg border border-studio-border text-slate-400">
          {activeCount}/3 activos
        </span>
      </div>

      {/* Selector rápido de composición */}
      <div>
        <label
          htmlFor="overlayElementsPreset"
          className="block text-[11px] text-slate-400 mb-1"
        >
          Selector de composición
        </label>
        <select
          id="overlayElementsPreset"
          value={activePresetId}
          onChange={(e) => handlePresetChange(e.target.value)}
          className="w-full bg-studio-bg border border-studio-border rounded-lg px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
        >
          {OVERLAY_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
        </select>
      </div>

      {/* Interruptores individuales */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          aria-pressed={settings.showLogo}
          onClick={() => onUpdateSetting("showLogo", !settings.showLogo)}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg border transition cursor-pointer ${
            settings.showLogo
              ? "bg-cyan-500/15 border-cyan-500/45 text-cyan-200"
              : "bg-studio-bg/80 border-studio-border text-slate-500 hover:text-slate-300 hover:border-slate-600"
          }`}
        >
          <svg
            className="w-3.5 h-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
          >
            <rect x="3" y="3" width="18" height="18" rx="3" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
          <span className="text-[11px] font-semibold leading-none">Logo</span>
          <span
            className={`text-[9px] font-mono ${
              settings.showLogo ? "text-cyan-300" : "text-slate-500"
            }`}
          >
            {settings.showLogo ? "Visible" : "Oculto"}
          </span>
        </button>

        <button
          type="button"
          aria-pressed={settings.showRing}
          onClick={() => onUpdateSetting("showRing", !settings.showRing)}
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg border transition cursor-pointer ${
            settings.showRing
              ? "bg-indigo-500/15 border-indigo-500/45 text-indigo-200"
              : "bg-studio-bg/80 border-studio-border text-slate-500 hover:text-slate-300 hover:border-slate-600"
          }`}
        >
          <svg
            className="w-3.5 h-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3a9 9 0 0 1 9 9" />
          </svg>
          <span className="text-[11px] font-semibold leading-none">Anillo</span>
          <span
            className={`text-[9px] font-mono ${
              settings.showRing ? "text-indigo-300" : "text-slate-500"
            }`}
          >
            {settings.showRing ? "Visible" : "Oculto"}
          </span>
        </button>

        <button
          type="button"
          aria-pressed={settings.showSongInfo}
          onClick={() =>
            onUpdateSetting("showSongInfo", !settings.showSongInfo)
          }
          className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg border transition cursor-pointer ${
            settings.showSongInfo
              ? "bg-emerald-500/15 border-emerald-500/45 text-emerald-200"
              : "bg-studio-bg/80 border-studio-border text-slate-500 hover:text-slate-300 hover:border-slate-600"
          }`}
        >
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
          <span className="text-[11px] font-semibold leading-none">Datos</span>
          <span
            className={`text-[9px] font-mono ${
              settings.showSongInfo ? "text-emerald-300" : "text-slate-500"
            }`}
          >
            {settings.showSongInfo ? "Visible" : "Oculto"}
          </span>
        </button>
      </div>
    </section>
  );
}
