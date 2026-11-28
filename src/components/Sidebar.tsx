import type { ExportFormatOption, OverlaySettings } from "../types/studio";
import { BackgroundSection } from "./sections/BackgroundSection";
import { ExportSection } from "./sections/ExportSection";
import { FilesSection } from "./sections/FilesSection";
import { LyricsSection } from "./sections/LyricsSection";
import { RingLogoSection } from "./sections/RingLogoSection";
import { SongTextSection } from "./sections/SongTextSection";

interface SidebarProps {
  settings: OverlaySettings;
  formats: ExportFormatOption[];
  systemFonts: string[];
  hasAudio: boolean;
  detectedBpm: number | null;
  isDetectingBpm: boolean;
  audioFileName: string;
  logoFileName: string;
  srtFileName: string;
  srtCountBadge: string;
  bgImageName: string;
  bgVideoName: string;
  isRecording: boolean;
  progress: number;
  onUpdateSetting: <K extends keyof OverlaySettings>(
    key: K,
    value: OverlaySettings[K],
  ) => void;
  onBpmAdjust: (nextBpm: number) => void;
  onAudioSelect: (file: File) => void;
  onClearAudio: () => void;
  onLogoSelect: (file: File) => void;
  onResetLogo: () => void;
  onSrtSelect: (file: File) => void;
  onLoadDemoLyrics: () => void;
  onClearLyrics: () => void;
  onBgImageSelect: (file: File) => void;
  onBgVideoSelect: (file: File) => void;
  onStartExport: () => void;
  onStopSave: () => void;
  onCancelRecord: () => void;
}

export function Sidebar({
  settings,
  formats,
  systemFonts,
  hasAudio,
  detectedBpm,
  isDetectingBpm,
  audioFileName,
  logoFileName,
  srtFileName,
  srtCountBadge,
  bgImageName,
  bgVideoName,
  isRecording,
  progress,
  onUpdateSetting,
  onBpmAdjust,
  onAudioSelect,
  onClearAudio,
  onLogoSelect,
  onResetLogo,
  onSrtSelect,
  onLoadDemoLyrics,
  onClearLyrics,
  onBgImageSelect,
  onBgVideoSelect,
  onStartExport,
  onStopSave,
  onCancelRecord,
}: SidebarProps) {
  return (
    <aside className="w-full lg:w-[370px] xl:w-[400px] bg-studio-panel border-b lg:border-b-0 lg:border-r border-studio-border lg:overflow-y-auto shrink-0 p-3 space-y-2.5 order-2 lg:order-1">
      <FilesSection
        hasAudio={hasAudio}
        audioFileName={audioFileName}
        logoFileName={logoFileName}
        onAudioSelect={onAudioSelect}
        onClearAudio={onClearAudio}
        onLogoSelect={onLogoSelect}
        onResetLogo={onResetLogo}
      />

      <RingLogoSection
        settings={settings}
        hasAudio={hasAudio}
        detectedBpm={detectedBpm}
        isDetectingBpm={isDetectingBpm}
        onUpdate={onUpdateSetting}
        onBpmAdjust={onBpmAdjust}
      />

      <SongTextSection
        settings={settings}
        systemFonts={systemFonts}
        onUpdate={onUpdateSetting}
      />

      <LyricsSection
        settings={settings}
        systemFonts={systemFonts}
        srtFileName={srtFileName}
        srtCountBadge={srtCountBadge}
        onUpdate={onUpdateSetting}
        onSrtSelect={onSrtSelect}
        onLoadDemo={onLoadDemoLyrics}
        onClearLyrics={onClearLyrics}
      />

      <BackgroundSection
        settings={settings}
        bgImageName={bgImageName}
        bgVideoName={bgVideoName}
        onUpdate={onUpdateSetting}
        onBgImageSelect={onBgImageSelect}
        onBgVideoSelect={onBgVideoSelect}
      />

      <ExportSection
        settings={settings}
        formats={formats}
        isRecording={isRecording}
        progress={progress}
        onUpdate={onUpdateSetting}
        onStartExport={onStartExport}
        onStopSave={onStopSave}
        onCancelRecord={onCancelRecord}
      />
    </aside>
  );
}
