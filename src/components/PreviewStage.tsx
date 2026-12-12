import { memo, type RefObject } from "react";
import {
  usePlaybackClock,
  type PlaybackClockStore,
} from "../hooks/usePlaybackController";
import { formatTime } from "../utils/format";
import { PlaybackBar } from "./PlaybackBar";

interface PreviewStageProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  width: number;
  height: number;
  isRecording: boolean;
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

function RecordingTimeBadge({
  playbackClock,
}: {
  playbackClock: PlaybackClockStore;
}) {
  const { currentTime, duration } = usePlaybackClock(playbackClock);
  return (
    <div className="absolute top-3 right-3 px-3 py-1.5 rounded-full bg-black/75 backdrop-blur-md border border-rose-500/50 text-xs font-semibold text-white flex items-center gap-2 shadow-lg">
      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
      <span className="font-mono">
        REC {formatTime(currentTime)} / {formatTime(duration)}
      </span>
    </div>
  );
}

export const PreviewStage = memo(function PreviewStage({
  canvasRef,
  width,
  height,
  isRecording,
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
}: PreviewStageProps) {
  return (
    <main className="flex-1 flex flex-col bg-studio-bg p-3 sm:p-5 lg:p-6 overflow-hidden order-1 lg:order-2">
      {/* Contenedor del Lienzo (16:9 fluido) */}
      <div className="flex-1 flex items-center justify-center min-h-[220px] sm:min-h-[320px] relative">
        <div className="relative w-full max-w-5xl aspect-video rounded-2xl overflow-hidden shadow-2xl shadow-black/70 border border-studio-border checkerboard-bg flex items-center justify-center">
          <canvas
            ref={canvasRef}
            width={width}
            height={height}
            className="w-full h-full object-contain block"
          />

          {isRecording && <RecordingTimeBadge playbackClock={playbackClock} />}
        </div>
      </div>

      <PlaybackBar
        playbackClock={playbackClock}
        hasAudio={hasAudio}
        audioFileName={audioFileName}
        isPlaying={isPlaying}
        demoDuration={demoDuration}
        volume={volume}
        isMuted={isMuted}
        onTogglePlayPause={onTogglePlayPause}
        onRestart={onRestart}
        onScrub={onScrub}
        onDemoDurationChange={onDemoDurationChange}
        onVolumeChange={onVolumeChange}
        onToggleMute={onToggleMute}
      />
    </main>
  );
});
