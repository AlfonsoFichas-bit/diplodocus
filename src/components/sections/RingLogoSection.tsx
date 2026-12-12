import type {
  OverlayCorner,
  OverlaySettings,
  RingCap,
  RingRotateDir,
} from "../../types/studio";
import { BEATS_PER_TURN_OPTIONS } from "../../utils/bpmDetector";
import { AccordionSection } from "../ui/AccordionSection";
import { SliderField } from "../ui/SliderField";

interface RingLogoSectionProps {
  settings: OverlaySettings;
  hasAudio: boolean;
  detectedBpm: number | null;
  isDetectingBpm: boolean;
  onUpdate: <K extends keyof OverlaySettings>(
    key: K,
    value: OverlaySettings[K],
  ) => void;
  onBpmAdjust: (nextBpm: number) => void;
}

const OVERLAY_CORNERS: { id: OverlayCorner; label: string }[] = [
  { id: "top-left", label: "Sup. Izquierda" },
  { id: "bottom-right", label: "Inf. Derecha" },
];

export function RingLogoSection({
  settings,
  hasAudio,
  detectedBpm,
  isDetectingBpm,
  onUpdate,
  onBpmAdjust,
}: RingLogoSectionProps) {
  const isBpmSynced = settings.ringAutoBpm && detectedBpm !== null;
  const hasAnyOverlay =
    settings.showLogo || settings.showRing || settings.showSongInfo;
  const badgeLabel =
    !settings.showLogo && !settings.showRing
      ? "Oculto"
      : !settings.showLogo
        ? "Solo anillo"
        : !settings.showRing
          ? "Solo logo"
          : null;

  return (
    <AccordionSection
      title="2. Logo y Anillo de Progreso"
      defaultOpen
      iconBgClass="bg-cyan-500/15 text-cyan-400"
      badge={
        badgeLabel ? (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-studio-bg border border-studio-border text-slate-400">
            {badgeLabel}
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
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      }
    >
      {/* Posición (Esquina) y Escala General */}
      <div
        className={`space-y-3 transition-opacity ${
          hasAnyOverlay ? "" : "opacity-40 pointer-events-none"
        }`}
      >
        <div>
          <label className="block text-slate-300 mb-1.5">
            Posición en pantalla (Overlay)
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-studio-bg border border-studio-border">
            {OVERLAY_CORNERS.map((corner) => {
              const active = settings.overlayCorner === corner.id;
              return (
                <button
                  key={corner.id}
                  type="button"
                  onClick={() => onUpdate("overlayCorner", corner.id)}
                  className={`py-1.5 px-2 rounded-lg transition text-xs ${
                    active
                      ? "font-semibold bg-indigo-600 text-white"
                      : "font-medium text-slate-400 hover:text-white"
                  }`}
                >
                  {corner.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SliderField
            label="Margen X"
            valueDisplay={`${settings.marginX}px`}
            value={settings.marginX}
            min={10}
            max={400}
            onChange={(v) => onUpdate("marginX", v)}
          />
          <SliderField
            label="Margen Y"
            valueDisplay={`${settings.marginY}px`}
            value={settings.marginY}
            min={10}
            max={300}
            onChange={(v) => onUpdate("marginY", v)}
          />
        </div>

        <SliderField
          label="Escala General del Overlay"
          valueDisplay={`${Math.round(settings.overlayScale * 100)}%`}
          value={Math.round(settings.overlayScale * 100)}
          min={50}
          max={180}
          onChange={(v) => onUpdate("overlayScale", v / 100)}
        />
      </div>

      <hr className="border-studio-border/70" />

      {/* Visibilidad y controles del Logo */}
      <label className="flex items-center justify-between bg-cyan-500/10 border border-cyan-500/30 rounded-xl px-3 py-2 cursor-pointer">
        <span className="text-cyan-200 font-semibold">Mostrar Logo</span>
        <input
          type="checkbox"
          checked={settings.showLogo}
          onChange={(e) => onUpdate("showLogo", e.target.checked)}
          className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
        />
      </label>

      <div
        className={`space-y-3 transition-opacity ${
          settings.showLogo ? "" : "opacity-40 pointer-events-none"
        }`}
      >
        {/* Tamaño del Logo dentro del anillo */}
        <SliderField
          label="Tamaño del Logo (centrado)"
          valueDisplay={`${Math.round(settings.logoScale * 100)}%`}
          value={Math.round(settings.logoScale * 100)}
          min={25}
          max={95}
          onChange={(v) => onUpdate("logoScale", v / 100)}
        />

        {/* Fondo Circular Opcional detrás del Logo */}
        <div className="p-2.5 rounded-xl bg-studio-bg/80 border border-studio-border space-y-2.5">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-slate-200 font-medium">
              Fondo circular detrás del logo
            </span>
            <input
              type="checkbox"
              checked={settings.logoCircleBg}
              onChange={(e) => onUpdate("logoCircleBg", e.target.checked)}
              className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
            />
          </label>

          {settings.logoCircleBg && (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.logoCircleColor}
                    onChange={(e) => onUpdate("logoCircleColor", e.target.value)}
                    className="w-8 h-7"
                  />
                  <span className="text-slate-400">Color</span>
                </div>
                <SliderField
                  label="Opacidad"
                  labelClassName="text-slate-400"
                  valueDisplay={`${Math.round(settings.logoCircleOpacity * 100)}%`}
                  value={Math.round(settings.logoCircleOpacity * 100)}
                  min={10}
                  max={100}
                  onChange={(v) => onUpdate("logoCircleOpacity", v / 100)}
                />
              </div>

              <SliderField
                label="Radio del círculo"
                labelClassName="text-slate-400"
                valueDisplay={`${Math.round(settings.logoCircleRadiusScale * 100)}%`}
                value={Math.round(settings.logoCircleRadiusScale * 100)}
                min={50}
                max={98}
                onChange={(v) => onUpdate("logoCircleRadiusScale", v / 100)}
              />
            </div>
          )}
        </div>
      </div>

      <hr className="border-studio-border/70" />

      {/* Visibilidad y controles del Anillo de Progreso */}
      <label className="flex items-center justify-between bg-indigo-500/10 border border-indigo-500/30 rounded-xl px-3 py-2 cursor-pointer">
        <span className="text-indigo-200 font-semibold">
          Mostrar Anillo de progreso
        </span>
        <input
          type="checkbox"
          checked={settings.showRing}
          onChange={(e) => onUpdate("showRing", e.target.checked)}
          className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
        />
      </label>

      <div
        className={`space-y-3 transition-opacity ${
          settings.showRing ? "" : "opacity-40 pointer-events-none"
        }`}
      >
        {/* Rotación Continua (Órbita 1:1) */}
        <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 space-y-2.5">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-indigo-200 font-semibold">
              Rotación continua (Órbita)
            </span>
            <input
              type="checkbox"
              checked={settings.ringRotateEnabled}
              onChange={(e) => onUpdate("ringRotateEnabled", e.target.checked)}
              className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
            />
          </label>

          <div
            className={`space-y-2.5 pt-1 transition-opacity ${
              settings.ringRotateEnabled ? "" : "opacity-40 pointer-events-none"
            }`}
          >
            {/* Sincronización automática con BPM de la canción */}
            <div className="p-2 rounded-lg bg-studio-bg/80 border border-indigo-500/25 space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-200 font-medium">
                  Sincronizar velocidad con BPM
                </span>
                <input
                  type="checkbox"
                  checked={settings.ringAutoBpm}
                  onChange={(e) => onUpdate("ringAutoBpm", e.target.checked)}
                  className="w-4 h-4 accent-cyan-400 rounded cursor-pointer"
                />
              </label>

              {settings.ringAutoBpm && (
                <div className="space-y-2 pt-1 border-t border-studio-border/60">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Tempo detectado:
                    </span>
                    {isDetectingBpm ? (
                      <span className="text-[11px] font-mono text-amber-300 animate-pulse">
                        Analizando BPM...
                      </span>
                    ) : detectedBpm !== null ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Dividir BPM entre 2"
                          onClick={() =>
                            onBpmAdjust(Math.max(30, Math.round(detectedBpm / 2)))
                          }
                          className="px-1.5 py-0.5 rounded bg-studio-card hover:bg-white/10 border border-studio-border text-[10px] text-slate-300 font-mono transition"
                        >
                          ÷2
                        </button>
                        <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-mono font-semibold text-cyan-300">
                          {detectedBpm} BPM
                        </span>
                        <button
                          type="button"
                          title="Multiplicar BPM por 2"
                          onClick={() =>
                            onBpmAdjust(
                              Math.min(300, Math.round(detectedBpm * 2)),
                            )
                          }
                          className="px-1.5 py-0.5 rounded bg-studio-card hover:bg-white/10 border border-studio-border text-[10px] text-slate-300 font-mono transition"
                        >
                          ×2
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        {hasAudio ? "No detectado (manual)" : "Carga una canción"}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Cadencia (1 vuelta completa cada)
                    </label>
                    <select
                      value={settings.ringBpmBeatsPerTurn}
                      onChange={(e) =>
                        onUpdate("ringBpmBeatsPerTurn", Number(e.target.value))
                      }
                      className="w-full bg-studio-panel border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                    >
                      {BEATS_PER_TURN_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div
              className={
                isBpmSynced ? "opacity-55 pointer-events-none" : undefined
              }
            >
              <SliderField
                label={
                  isBpmSynced
                    ? "Velocidad de rotación (Auto BPM)"
                    : "Velocidad de rotación"
                }
                valueDisplay={`${settings.ringRotateSpeed} °/s`}
                valueClassName="font-mono text-cyan-300"
                value={settings.ringRotateSpeed}
                min={0}
                max={180}
                step={0.5}
                onChange={(v) => onUpdate("ringRotateSpeed", v)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 items-center">
              <div>
                <label className="block text-slate-400 mb-1">Dirección</label>
                <select
                  value={settings.ringRotateDir}
                  onChange={(e) =>
                    onUpdate(
                      "ringRotateDir",
                      Number(e.target.value) as RingRotateDir,
                    )
                  }
                  className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value={1}>Horario ↻</option>
                  <option value={-1}>Antihorario ↺</option>
                </select>
              </div>

              <SliderField
                label="Ángulo inicial"
                labelClassName="text-slate-400"
                valueDisplay={`${settings.ringStartAngle}°`}
                valueClassName="font-mono text-slate-300"
                value={settings.ringStartAngle}
                min={-180}
                max={180}
                step={5}
                onChange={(v) => onUpdate("ringStartAngle", v)}
              />
            </div>
          </div>
        </div>

        {/* Propiedades del Anillo */}
        <div className="grid grid-cols-2 gap-3">
          <SliderField
            label="Radio del Anillo"
            valueDisplay={`${settings.ringRadius}px`}
            value={settings.ringRadius}
            min={45}
            max={150}
            onChange={(v) => onUpdate("ringRadius", v)}
          />
          <SliderField
            label="Grosor de Línea"
            valueDisplay={`${settings.ringWidth}px`}
            value={settings.ringWidth}
            min={1.5}
            max={16}
            step={0.5}
            onChange={(v) => onUpdate("ringWidth", v)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 items-center">
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={settings.ringColor}
              onChange={(e) => onUpdate("ringColor", e.target.value)}
              className="w-8 h-8"
            />
            <div>
              <div className="text-slate-300">Color Anillo</div>
              <div className="text-[10px] font-mono text-slate-400">
                {settings.ringColor.toUpperCase()}
              </div>
            </div>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Extremos</label>
            <select
              value={settings.ringCap}
              onChange={(e) => onUpdate("ringCap", e.target.value as RingCap)}
              className="w-full bg-studio-bg border border-studio-border rounded-lg px-2 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="round">Redondeados</option>
              <option value="butt">Planos</option>
            </select>
          </div>
        </div>

        {/* Anillo guía tenue y sombra */}
        <div className="p-2.5 rounded-xl bg-studio-bg/80 border border-studio-border space-y-2.5">
          <SliderField
            label="Opacidad anillo guía"
            valueDisplay={`${Math.round(settings.trackOpacity * 100)}%`}
            value={Math.round(settings.trackOpacity * 100)}
            min={0}
            max={100}
            onChange={(v) => onUpdate("trackOpacity", v / 100)}
          />
          <label className="flex items-center justify-between cursor-pointer pt-1 border-t border-studio-border/60">
            <span className="text-slate-300">Sombra suave en el anillo</span>
            <input
              type="checkbox"
              checked={settings.ringShadow}
              onChange={(e) => onUpdate("ringShadow", e.target.checked)}
              className="w-4 h-4 accent-indigo-500 rounded cursor-pointer"
            />
          </label>
        </div>
      </div>
    </AccordionSection>
  );
}
