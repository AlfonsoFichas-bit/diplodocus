import type { FpsOption } from "../types/studio";

interface HeaderProps {
  width: number;
  height: number;
  fps: FpsOption;
  isRecording: boolean;
  onExportClick: () => void;
}

export function Header({
  width,
  height,
  fps,
  isRecording,
  onExportClick,
}: HeaderProps) {
  return (
    <header className="flex items-center justify-between px-4 py-3 bg-studio-panel border-b border-studio-border shrink-0 z-20">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
          <svg
            className="w-5 h-5 text-white"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
          >
            <path d="M12 3a9 9 0 1 1-6.36 2.64" />
            <polygon
              points="10 8.5 16 12 10 15.5 10 8.5"
              fill="currentColor"
              stroke="none"
            />
          </svg>
        </div>
        <div>
          <h1 className="text-sm sm:text-base font-bold tracking-tight text-white leading-tight">
            Overlay Studio 1:1
          </h1>
          <p className="text-[11px] text-slate-400 hidden sm:block">
            Generador de animaciones musicales en 1080p / 4K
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
}
