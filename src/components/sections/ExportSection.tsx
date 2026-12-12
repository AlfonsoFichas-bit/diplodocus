import type {
  ExportFormatOption,
  FpsOption,
  OverlaySettings,
  ResolutionOption,
} from "../../types/studio";
import { AccordionSection } from "../ui/AccordionSection";

interface ExportSectionProps {
  settings: OverlaySettings;
  formats: ExportFormatOption[];
  isRecording: boolean;
  progress: number;
  onUpdate: <K extends keyof OverlaySettings>(
    key: K,
    value: OverlaySettings[K],
  ) => void;
  onStartExport: () => void;
  onStopSave: () => void;
  onCancelRecord: () => void;
}

export function ExportSection({
  settings,
  formats,
  isRecording,
  progress,
  onUpdate,
  onStartExport,
  onStopSave,
  onCancelRecord,
}: ExportSectionProps) {
  const pct = Math.round(progress * 100);
  const isFfmpegExport = settings.exportMime.startsWith("ffmpeg:");

  return (
    <AccordionSection
      title="6. Exportación (1080p / 4K)"
      defaultOpen
      iconBgClass="bg-rose-500/15 text-rose-400"
      icon={
        <svg
          className="w-3.5 h-3.5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      }
    >
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-slate-300 mb-1">Resolución</label>
          <select
            value={settings.resolution}
            onChange={(e) =>
              onUpdate("resolution", Number(e.target.value) as ResolutionOption)
            }
            className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
          >
            <option value={720}>720p (1280×720)</option>
            <option value={1080}>1080p (1920×1080)</option>
            <option value={2160}>4K (3840×2160)</option>
          </select>
        </div>
        <div>
          <label className="block text-slate-300 mb-1">Cuadros (FPS)</label>
          <select
            value={settings.fps}
            onChange={(e) =>
              onUpdate("fps", Number(e.target.value) as FpsOption)
            }
            className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
          >
            <option value={30}>30 FPS</option>
            <option value={60}>60 FPS</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-slate-300 mb-1">
            Calidad / Bitrate
          </label>
          <select
            value={settings.bitrate}
            onChange={(e) => onUpdate("bitrate", Number(e.target.value))}
            className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
          >
            <option value={8000000}>Estándar (8 Mbps)</option>
            <option value={12000000}>Alto (12 Mbps)</option>
            <option value={16000000}>Muy Alto (16 Mbps)</option>
            <option value={24000000}>Ultra 1080p (24 Mbps)</option>
            <option value={35000000}>4K Recomendado (35 Mbps)</option>
            <option value={50000000}>4K Máximo (50 Mbps)</option>
          </select>
        </div>
        <div>
          <label className="block text-slate-300 mb-1">Formato</label>
          <select
            value={settings.exportMime}
            onChange={(e) => onUpdate("exportMime", e.target.value)}
            className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
          >
            {formats.map((fmt) => (
              <option key={fmt.label} value={fmt.mime}>
                {fmt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!isFfmpegExport && (
        <label className="flex items-center justify-between bg-studio-bg border border-studio-border rounded-xl px-3 py-2 cursor-pointer">
          <span className="text-slate-300">Silenciar altavoces al grabar</span>
          <input
            type="checkbox"
            checked={settings.muteDuringRecord}
            onChange={(e) => onUpdate("muteDuringRecord", e.target.checked)}
            className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
          />
        </label>
      )}

      {!isRecording ? (
        <button
          type="button"
          onClick={onStartExport}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 active:scale-[0.99] text-white font-bold text-xs sm:text-sm shadow-lg shadow-indigo-600/20 transition flex items-center justify-center gap-2"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          >
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="3.5" fill="currentColor" />
          </svg>
          <span>
            {isFfmpegExport
              ? "Exportar Video Completo (FFmpeg)"
              : "Grabar y Exportar Video Completo"}
          </span>
        </button>
      ) : (
        <div className="space-y-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30">
          <div className="flex items-center justify-between text-rose-300 font-semibold">
            <span className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              {isFfmpegExport
                ? "Renderizando con FFmpeg..."
                : "Grabando en tiempo real..."}
            </span>
            <span className="font-mono">{pct}%</span>
          </div>
          <div className="w-full h-2 bg-studio-bg rounded-full overflow-hidden">
            <div
              className="h-full bg-rose-500 transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={onStopSave}
              className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition"
            >
              Detener y Guardar
            </button>
            <button
              type="button"
              onClick={onCancelRecord}
              className="py-2 rounded-lg bg-studio-bg hover:bg-rose-500/20 text-rose-300 border border-rose-500/40 font-semibold transition"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </AccordionSection>
  );
}
