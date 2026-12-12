import { memo } from "react";
import {
  usePlaybackClock,
  type PlaybackClockStore,
} from "../hooks/usePlaybackController";
import { formatTime } from "../utils/format";

interface PlaybackBarProps {
  playbackClock: PlaybackClockStore;
  hasAudio: boolean;
  audioFileName: string;
  isPlaying: boolean;
  demoDuration: number;
  volume: number;
  isMuted: boolean;
  onTogglePlayPause: () => void;
  onRestart: () => void;
  onScrub: (ratio: number) => void;
  onDemoDurationChange: (seconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
}

export const PlaybackBar = memo(function PlaybackBar({
  playbackClock,
  hasAudio,
  audioFileName,
  isPlaying,
  demoDuration,
  volume,
  isMuted,
  onTogglePlayPause,
  onRestart,
  onScrub,
  onDemoDurationChange,
  onVolumeChange,
  onToggleMute,
}: PlaybackBarProps) {
  const { progress, currentTime, duration } = usePlaybackClock(playbackClock);
  const pct = Math.round(progress * 100);

  return (
    <div className="mt-4 w-full max-w-5xl mx-auto bg-studio-panel border border-studio-border rounded-2xl p-3 sm:p-4 shadow-xl space-y-3 shrink-0">
      {/* Fila superior: Estado y modo */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span
            className={
              hasAudio
                ? "px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold text-[11px]"
                : "px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold text-[11px]"
            }
          >
            {hasAudio ? "Audio Cargado" : `Modo Simulación (${demoDuration}s)`}
          </span>
          <span className="text-slate-400 truncate max-w-[200px] sm:max-w-xs">
            {hasAudio
              ? audioFileName
              : "Arrastra la barra o pulsa Play para ver el anillo crecer y rotar"}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {!hasAudio && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Duración demo:</span>
              <select
                value={demoDuration}
                onChange={(e) => onDemoDurationChange(Number(e.target.value))}
                className="bg-studio-bg border border-studio-border rounded-md px-1.5 py-0.5 text-slate-200 focus:outline-none"
              >
                <option value={10}>10s</option>
                <option value={15}>15s</option>
                <option value={30}>30s</option>
                <option value={60}>60s</option>
              </select>
            </div>
          )}
          <div className="font-mono text-xs text-slate-300">
            <span>{formatTime(currentTime)}</span>
            <span className="text-slate-500"> / </span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>
      </div>

      {/* Fila inferior: Play/Pause, Scrubber y Volumen */}
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          aria-label="Reproducir o pausar"
          onClick={onTogglePlayPause}
          className="w-11 h-11 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white flex items-center justify-center shrink-0 transition shadow-md shadow-indigo-600/30"
        >
          {isPlaying ? (
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          ) : (
            <svg
              className="w-5 h-5 ml-0.5"
              viewBox="0 0 24 24"
              fill="currentColor"
            >
              <polygon points="6 4 20 12 6 20 6 4" />
            </svg>
          )}
        </button>

        <button
          type="button"
          title="Volver al inicio (0:00)"
          onClick={onRestart}
          className="w-9 h-9 rounded-xl bg-studio-card hover:bg-white/10 border border-studio-border text-slate-300 flex items-center justify-center shrink-0 transition"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="1 4 1 10 7 10" />
            <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
          </svg>
        </button>

        <div className="flex-1 flex flex-col gap-1">
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => onScrub(Number(e.target.value) / 1000)}
            className="w-full cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-500 font-mono">
            <span>0%</span>
            <span className="text-indigo-400 font-semibold">{pct}%</span>
            <span>100%</span>
          </div>
        </div>

        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <button
            type="button"
            title="Silenciar / Activar sonido"
            onClick={onToggleMute}
            className="p-2 rounded-lg hover:bg-white/10 text-slate-300 transition"
          >
            {isMuted ? (
              <svg
                className="w-4 h-4 text-rose-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            ) : (
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(volume * 100)}
            onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
            className="w-20"
          />
        </div>
      </div>
    </div>
  );
});
