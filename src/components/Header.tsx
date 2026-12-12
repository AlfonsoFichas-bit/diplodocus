import { memo } from "react";
import type { FpsOption } from "../types/studio";

interface HeaderProps {
  width: number;
  height: number;
  fps: FpsOption;
  isRecording: boolean;
  onExportClick: () => void;
}

export const Header = memo(function Header({
  width,
  height,
  fps,
  isRecording,
  onExportClick,
}: HeaderProps) {
  return (
    <header className="flex items-center justify-between px-4 py-3 bg-studio-panel border-b border-studio-border shrink-0 z-20">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-studio-bg border border-indigo-500/35 flex items-center justify-center shadow-lg shadow-indigo-500/20">
          <svg
            className="w-6 h-6"
            viewBox="0 0 256 256"
            fill="none"
            aria-label="Diplodocus"
          >
            <path
              fill="#FFFFFF"
              d="M 43.5 67.5 A 94 94 0 1 0 204 134 L 204 82 C 204 72 208 66 218 66 L 222 66 A 18 18 0 0 0 222 30 L 196 30 A 28 28 0 0 0 168 58 L 168 134 A 58 58 0 1 1 69.0 93.0 A 18 18 0 1 0 43.5 67.5 Z"
            />
            <circle cx="110" cy="134" r="24" fill="#22D3EE" />
          </svg>
        </div>
        <div>
          <h1 className="text-sm sm:text-base font-bold tracking-tight text-white leading-tight">
            Diplodocus
          </h1>
          <p className="text-[11px] text-slate-400 hidden sm:block">
            Overlay Studio 1:1 · Animador Musical 1080p / 4K
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <div className="px-2.5 py-1 rounded-lg bg-studio-card border border-studio-border text-xs font-medium text-cyan-300 flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
          <span>
            {width}×{height} · {fps} FPS
          </span>
        </div>

        <button
          type="button"
          disabled={isRecording}
          onClick={onExportClick}
          className={`px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-xs sm:text-sm font-semibold transition flex items-center gap-2 shadow-lg shadow-indigo-600/25 ${
            isRecording ? "opacity-50 cursor-not-allowed" : ""
          }`}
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
            <circle cx="12" cy="12" r="9" />
            <circle cx="12" cy="12" r="3" fill="currentColor" />
          </svg>
          <span className="hidden sm:inline">Exportar Video</span>
          <span className="sm:hidden">Exportar</span>
        </button>
      </div>
    </header>
  );
});
