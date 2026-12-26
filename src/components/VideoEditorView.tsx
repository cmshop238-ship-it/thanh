import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Save,
  Scissors,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  AspectRatioMode,
  ClipEditorSettings,
  GeneratedClip,
  StudioProject,
  SubtitleAnimation,
  SubtitleCue,
} from "../../shared/types.ts";
import {
  SUBTITLE_TEMPLATES,
  copyToClipboard,
  formatTime,
} from "../utils/format.ts";
import { regenerateCaption, resliceClipSubtitles } from "../api/client.ts";

interface VideoEditorViewProps {
  project: StudioProject;
  activeClipId: string;
  onSelectClip: (clipId: string) => void;
  onUpdateClip: (clip: GeneratedClip) => void;
  onSaveProject: () => Promise<void>;
  onGoToExport: () => void;
}

type InspectorTab = "frame" | "subtitle" | "caption";

export function VideoEditorView({
  project,
  activeClipId,
  onSelectClip,
  onUpdateClip,
  onSaveProject,
  onGoToExport,
}: VideoEditorViewProps) {
  const clip = useMemo(
    () => project.clips.find((c) => c.id === activeClipId) ?? project.clips[0],
    [project.clips, activeClipId]
  );

  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0); // relative to clip start
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("frame");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [reslicing, setReslicing] = useState(false);
  const [regenLoading, setRegenLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const clipDuration = clip ? Math.max(1, clip.endTime - clip.startTime) : 1;
  const sourceDuration = project.metadata?.duration || Math.max(clip?.endTime ?? 60, 60);

  // Sync video position when switching clip
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setActionError(null);
    if (videoRef.current && clip) {
      videoRef.current.currentTime = clip.startTime;
    }
  }, [clip?.id]);

  // Sync volume
  useEffect(() => {
    if (!videoRef.current || !clip) return;
    videoRef.current.muted = muted;
    videoRef.current.volume = Math.min(1, Math.max(0, (clip.editor.volume ?? 100) / 100));
  }, [muted, clip?.editor.volume]);

  if (!clip) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#0D0F16] p-10 text-center text-sm text-white/60">
        Chưa có clip nào để chỉnh sửa.
      </div>
    );
  }

  const updateEditor = (patch: Partial<ClipEditorSettings>) => {
    onUpdateClip({
      ...clip,
      editor: { ...clip.editor, ...patch },
    });
  };

  const updateSubtitleCue = (cueId: string, text: string) => {
    onUpdateClip({
      ...clip,
      subtitles: clip.subtitles.map((s) => (s.id === cueId ? { ...s, text } : s)),
    });
  };

  const activeCue: SubtitleCue | undefined = clip.subtitles.find(
    (s) => currentTime >= s.start && currentTime <= s.end
  );

  const togglePlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isPlaying) {
      vid.pause();
      setIsPlaying(false);
    } else {
      if (vid.currentTime < clip.startTime || vid.currentTime >= clip.endTime - 0.15) {
        vid.currentTime = clip.startTime;
      }
      void vid.play();
      setIsPlaying(true);
    }
  };

  const handleSeekRelative = (relSec: number) => {
    const clamped = Math.max(0, Math.min(clipDuration, relSec));
    setCurrentTime(clamped);
    if (videoRef.current) {
      videoRef.current.currentTime = clip.startTime + clamped;
    }
  };

  const handleReslice = async () => {
    setReslicing(true);
    setActionError(null);
    try {
      const updated = await resliceClipSubtitles(
        project.id,
        clip.id,
        clip.startTime,
        clip.endTime
      );
      onUpdateClip(updated);
      setCurrentTime(0);
      if (videoRef.current) videoRef.current.currentTime = updated.startTime;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể cập nhật phụ đề.");
    } finally {
      setReslicing(false);
    }
  };

  const handleRegenerateCaption = async () => {
    setRegenLoading(true);
    setActionError(null);
    try {
      const updated = await regenerateCaption(project.id, clip.id);
      onUpdateClip(updated);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể tạo lại caption.");
    } finally {
      setRegenLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setActionError(null);
    try {
      await onSaveProject();
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể lưu thay đổi.");
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    if (await copyToClipboard(value)) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    }
  };

  const aspectFrameClass =
    clip.editor.aspectRatio === "9:16"
      ? "aspect-[9/16] max-h-[540px] w-auto"
      : clip.editor.aspectRatio === "1:1"
        ? "aspect-square max-h-[460px] w-auto"
        : "aspect-video w-full max-w-[680px]";

  const renderLiveSubtitle = () => {
    if (!clip.editor.showSubtitles) return null;
    const sampleCue = activeCue ?? clip.subtitles[0];
    if (!sampleCue) return null;

    const words = sampleCue.text.trim().split(/\s+/);
    const hlSet = new Set(
      (sampleCue.highlightWords ?? []).map((w) =>
        w.toLowerCase().replace(/[.,!?;:"'()]/g, "")
      )
    );
    const cueDur = Math.max(0.2, sampleCue.end - sampleCue.start);
    const karaokeProgress = activeCue
      ? Math.max(0, Math.min(1, (currentTime - sampleCue.start) / cueDur))
      : 0.45;
    const karaokeWordIdx = Math.floor(karaokeProgress * words.length);

    const templateBoxClass =
      clip.editor.subtitleTemplate === "podcast"
        ? "bg-[#0B0D14]/88 px-3.5 py-2 rounded-lg"
        : clip.editor.subtitleTemplate === "changemindset"
          ? "bg-[#0A0C18]/78 backdrop-blur-xs px-3.5 py-1.5 rounded-lg border border-violet-500/25"
          : "px-2 py-1";

    const fontWeightClass =
      clip.editor.subtitleTemplate === "minimal" ? "font-medium" : "font-extrabold";
    const textShadow =
      clip.editor.subtitleTemplate === "viral-bold"
        ? "0 2px 0 #000, 0 -2px 0 #000, 2px 0 0 #000, -2px 0 0 #000, 0 4px 12px rgba(0,0,0,0.8)"
        : "0 2px 8px rgba(0,0,0,0.85)";

    const previewFontSize = Math.max(13, Math.round(clip.editor.subtitleSize * 0.56));

    return (
      <div
        className="pointer-events-none absolute left-3 right-3 flex justify-center text-center"
        style={{
          top: `${clip.editor.subtitlePositionY}%`,
          transform: "translateY(-50%)",
        }}
      >
        <p
          className={`leading-snug max-w-[92%] ${templateBoxClass} ${fontWeightClass}`}
          style={{
            fontFamily: `"${clip.editor.subtitleFont}", "Noto Sans", sans-serif`,
            fontSize: `${previewFontSize}px`,
            color: clip.editor.subtitleColor,
            textShadow,
          }}
        >
          {words.map((word, i) => {
            const norm = word.toLowerCase().replace(/[.,!?;:"'()]/g, "");
            const isHighlighted =
              clip.editor.subtitleTemplate === "karaoke"
                ? i <= karaokeWordIdx
                : hlSet.has(norm);
            return (
              <span
                key={i}
                style={{
                  color: isHighlighted
                    ? clip.editor.subtitleHighlightColor
                    : clip.editor.subtitleColor,
                }}
              >
                {word}
                {i < words.length - 1 ? " " : ""}
              </span>
            );
          })}
        </p>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <select
            value={clip.id}
            onChange={(e) => onSelectClip(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[#0D0F16] border border-white/12 text-xs font-medium text-white max-w-[300px] truncate focus:outline-none focus:border-violet-500"
          >
            {project.clips.map((c, idx) => (
              <option key={c.id} value={c.id}>
                #{idx + 1} · {c.title} ({c.scores.overall})
              </option>
            ))}
          </select>
          <span className="text-xs text-white/45 font-mono tabular-nums whitespace-nowrap hidden sm:inline">
            {formatTime(clip.startTime)} – {formatTime(clip.endTime)}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="h-9 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : savedNotice ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{savedNotice ? "Đã lưu" : "Lưu chỉnh sửa"}</span>
          </button>

          <button
            type="button"
            onClick={async () => {
              await handleSave();
              onGoToExport();
            }}
            className="h-9 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất MP4</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {actionError}
        </div>
      )}

      {/* Main Editor Split: Preview Stage + Right Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Video Stage & Timeline */}
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#08090F] p-5 flex items-center justify-center min-h-[420px]">
            <div
              className={`relative overflow-hidden rounded-xl bg-black border border-white/15 shadow-2xl ${aspectFrameClass}`}
            >
              {project.videoUrl ? (
                <video
                  ref={videoRef}
                  src={project.videoUrl}
                  playsInline
                  preload="metadata"
                  onTimeUpdate={(e) => {
                    const t = e.currentTarget.currentTime;
                    if (t >= clip.endTime) {
                      e.currentTarget.pause();
                      setIsPlaying(false);
                      setCurrentTime(clipDuration);
                    } else {
                      setCurrentTime(Math.max(0, t - clip.startTime));
                    }
                  }}
                  className="w-full h-full object-cover"
                  style={{
                    transform: `scale(${clip.editor.zoom || 1})`,
                    objectPosition: `${50 + (clip.editor.offsetX || 0) / 2}% ${50 + (clip.editor.offsetY || 0) / 2}%`,
                  }}
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#121426] via-[#0B0D14] to-[#0E182B] flex items-center justify-center p-6 text-center">
                  <p className="text-xs text-white/50 max-w-[200px]">
                    Chưa có tệp MP4 gốc. Bản xem trước hiển thị bố cục tiêu đề, logo &amp; phụ đề trực tiếp.
                  </p>
                </div>
              )}

              {/* Subtle top/bottom contrast scrim for overlays */}
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 to-transparent"
                aria-hidden="true"
              />

              {/* Logo Overlay */}
              {clip.editor.showLogo && clip.editor.logoText.trim() && (
                <div
                  className={`pointer-events-none absolute px-2.5 py-1 rounded bg-black/55 text-[10px] font-semibold tracking-wide text-white/95 ${
                    clip.editor.logoPosition === "top-left"
                      ? "top-3 left-3"
                      : clip.editor.logoPosition === "bottom-right"
                        ? "bottom-3 right-3"
                        : "top-3 right-3"
                  }`}
                >
                  {clip.editor.logoText}
                </div>
              )}

              {/* Top Title Hook Overlay */}
              {clip.editor.showTitle && clip.editor.overlayTitle.trim() && (
                <div className="pointer-events-none absolute top-[11%] left-4 right-4 text-center">
                  <p
                    className="font-display font-extrabold text-[15px] leading-tight"
                    style={{
                      color: clip.editor.titleColor,
                      textShadow: "0 2px 10px rgba(0,0,0,0.92)",
                    }}
                  >
                    {clip.editor.overlayTitle}
                  </p>
                </div>
              )}

              {/* Live Synced Subtitles */}
              {renderLiveSubtitle()}
            </div>
          </div>

          {/* Transport + Timeline Trim Controls */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0D0F16] p-4 space-y-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                disabled={!project.videoUrl}
                className="w-9 h-9 rounded-lg bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center shrink-0 disabled:opacity-35 cursor-pointer transition-colors"
                aria-label={isPlaying ? "Tạm dừng" : "Phát"}
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5 fill-current" />
                )}
              </button>

              <span className="text-xs font-mono tabular-nums text-white/80 w-14 shrink-0">
                {formatTime(currentTime)}
              </span>

              <input
                type="range"
                min={0}
                max={clipDuration}
                step={0.1}
                value={currentTime}
                onChange={(e) => handleSeekRelative(Number(e.target.value))}
                className="flex-1 studio-slider"
                aria-label="Thanh thời gian clip"
              />

              <span className="text-xs font-mono tabular-nums text-white/45 w-14 text-right shrink-0">
                {formatTime(clipDuration)}
              </span>

              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className="p-2 text-white/60 hover:text-white rounded-md cursor-pointer"
                aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>

            {/* Start / End Trim Range */}
            <div className="pt-3 border-t border-white/[0.06] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-white/75 flex items-center gap-1.5">
                  <Scissors className="w-3.5 h-3.5 text-violet-400" />
                  Điểm cắt (bắt đầu – kết thúc)
                </span>
                <button
                  type="button"
                  disabled={reslicing}
                  onClick={() => void handleReslice()}
                  className="px-3 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-violet-200 flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                >
                  {reslicing && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>Cắt lại &amp; đồng bộ phụ đề</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-white/55">
                    <span>Bắt đầu</span>
                    <span className="font-mono tabular-nums text-white">
                      {formatTime(clip.startTime)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, clip.endTime - 2)}
                    step={0.5}
                    value={clip.startTime}
                    onChange={(e) =>
                      onUpdateClip({
                        ...clip,
                        startTime: Number(e.target.value),
                      })
                    }
                    className="w-full studio-slider"
                  />
                </label>

                <label className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-white/55">
                    <span>Kết thúc</span>
                    <span className="font-mono tabular-nums text-white">
                      {formatTime(clip.endTime)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={Math.min(sourceDuration, clip.startTime + 2)}
                    max={sourceDuration}
                    step={0.5}
                    value={clip.endTime}
                    onChange={(e) =>
                      onUpdateClip({
                        ...clip,
                        endTime: Number(e.target.value),
                      })
                    }
                    className="w-full studio-slider"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Right Inspector Tabs */}
        <div className="xl:col-span-5 rounded-2xl border border-white/[0.08] bg-[#0D0F16] overflow-hidden">
          <div className="grid grid-cols-3 border-b border-white/[0.07]">
            {(
              [
                { id: "frame", label: "Khung hình" },
                { id: "subtitle", label: "Phụ đề" },
                { id: "caption", label: "Caption AI" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setInspectorTab(tab.id)}
                className={`py-3 text-xs font-semibold transition-colors cursor-pointer border-b-2 ${
                  inspectorTab === tab.id
                    ? "text-white border-violet-500 bg-violet-500/[0.06]"
                    : "text-white/50 border-transparent hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5 max-h-[640px] overflow-y-auto studio-scrollbar space-y-5">
            {/* TAB 1: FRAME & OVERLAYS */}
            {inspectorTab === "frame" && (
              <>
                <div className="space-y-2">
                  <p className="text-xs font-medium text-white/70">Tỷ lệ khung hình</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(["9:16", "16:9", "1:1"] as AspectRatioMode[]).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => updateEditor({ aspectRatio: ratio })}
                        className={`py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                          clip.editor.aspectRatio === ratio
                            ? "bg-violet-500/20 border-violet-500/60 text-white"
                            : "bg-[#131622] border-white/[0.08] text-white/60 hover:text-white"
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-3 border-t border-white/[0.06]">
                  <label className="block space-y-1.5 text-xs">
                    <div className="flex justify-between text-white/60">
                      <span>Thu phóng (Zoom)</span>
                      <span className="font-mono tabular-nums text-white">
                        {Math.round(clip.editor.zoom * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={1.8}
                      step={0.05}
                      value={clip.editor.zoom}
                      onChange={(e) => updateEditor({ zoom: Number(e.target.value) })}
                      className="w-full studio-slider"
                    />
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <div className="flex justify-between text-white/60">
                      <span>Vị trí ngang (X)</span>
                      <span className="font-mono tabular-nums text-white">
                        {clip.editor.offsetX}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={5}
                      value={clip.editor.offsetX}
                      onChange={(e) => updateEditor({ offsetX: Number(e.target.value) })}
                      className="w-full studio-slider"
                    />
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <div className="flex justify-between text-white/60">
                      <span>Vị trí dọc (Y)</span>
                      <span className="font-mono tabular-nums text-white">
                        {clip.editor.offsetY}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={5}
                      value={clip.editor.offsetY}
                      onChange={(e) => updateEditor({ offsetY: Number(e.target.value) })}
                      className="w-full studio-slider"
                    />
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <div className="flex justify-between text-white/60">
                      <span>Âm lượng video</span>
                      <span className="font-mono tabular-nums text-white">
                        {clip.editor.volume}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={150}
                      step={5}
                      value={clip.editor.volume}
                      onChange={(e) => updateEditor({ volume: Number(e.target.value) })}
                      className="w-full studio-slider"
                    />
                  </label>
                </div>

                {/* Title Overlay */}
                <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                  <label className="flex items-center justify-between text-xs font-medium text-white/80 cursor-pointer">
                    <span>Hiển thị tiêu đề trên màn hình</span>
                    <input
                      type="checkbox"
                      checked={clip.editor.showTitle}
                      onChange={(e) => updateEditor({ showTitle: e.target.checked })}
                      className="accent-violet-500 w-4 h-4 cursor-pointer"
                    />
                  </label>
                  {clip.editor.showTitle && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={clip.editor.overlayTitle}
                        onChange={(e) => updateEditor({ overlayTitle: e.target.value })}
                        placeholder="Câu hook mở đầu..."
                        className="flex-1 h-9 px-3 rounded-lg bg-[#131622] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                      />
                      <input
                        type="color"
                        value={clip.editor.titleColor}
                        onChange={(e) => updateEditor({ titleColor: e.target.value })}
                        className="w-9 h-9 rounded-lg bg-[#131622] border border-white/10 p-1 cursor-pointer"
                        aria-label="Màu tiêu đề"
                      />
                    </div>
                  )}
                </div>

                {/* Logo Watermark */}
                <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                  <label className="flex items-center justify-between text-xs font-medium text-white/80 cursor-pointer">
                    <span>Hiển thị logo thương hiệu</span>
                    <input
                      type="checkbox"
                      checked={clip.editor.showLogo}
                      onChange={(e) => updateEditor({ showLogo: e.target.checked })}
                      className="accent-violet-500 w-4 h-4 cursor-pointer"
                    />
                  </label>
                  {clip.editor.showLogo && (
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={clip.editor.logoText}
                        onChange={(e) => updateEditor({ logoText: e.target.value })}
                        className="col-span-2 h-9 px-3 rounded-lg bg-[#131622] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                      />
                      <select
                        value={clip.editor.logoPosition}
                        onChange={(e) =>
                          updateEditor({
                            logoPosition: e.target.value as ClipEditorSettings["logoPosition"],
                          })
                        }
                        className="h-9 px-2 rounded-lg bg-[#131622] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                      >
                        <option value="top-left">Trên trái</option>
                        <option value="top-right">Trên phải</option>
                        <option value="bottom-right">Dưới phải</option>
                      </select>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* TAB 2: SUBTITLES */}
            {inspectorTab === "subtitle" && (
              <>
                <label className="flex items-center justify-between text-xs font-medium text-white/80 cursor-pointer">
                  <span>Bật phụ đề tiếng Việt</span>
                  <input
                    type="checkbox"
                    checked={clip.editor.showSubtitles}
                    onChange={(e) => updateEditor({ showSubtitles: e.target.checked })}
                    className="accent-violet-500 w-4 h-4 cursor-pointer"
                  />
                </label>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-white/70">Mẫu phụ đề</p>
                  <div className="space-y-1.5">
                    {SUBTITLE_TEMPLATES.map((tpl) => {
                      const active = clip.editor.subtitleTemplate === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() =>
                            updateEditor({
                              subtitleTemplate: tpl.id,
                              ...tpl.defaults,
                            })
                          }
                          className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? "bg-violet-500/15 border-violet-500/50"
                              : "bg-[#131622] border-white/[0.07] hover:border-white/20"
                          }`}
                        >
                          <p className="text-xs font-semibold text-white">{tpl.name}</p>
                          <p className="text-[11px] text-white/48 mt-0.5">{tpl.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/[0.06]">
                  <label className="space-y-1.5 text-xs">
                    <span className="text-white/60">Phông chữ</span>
                    <select
                      value={clip.editor.subtitleFont}
                      onChange={(e) =>
                        updateEditor({
                          subtitleFont: e.target.value as ClipEditorSettings["subtitleFont"],
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#131622] border border-white/10 text-xs text-white"
                    >
                      <option value="Noto Sans">Noto Sans</option>
                      <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                      <option value="Manrope">Manrope</option>
                      <option value="JetBrains Mono">JetBrains Mono</option>
                    </select>
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="text-white/60">Hiệu ứng xuất hiện</span>
                    <select
                      value={clip.editor.subtitleAnimation}
                      onChange={(e) =>
                        updateEditor({
                          subtitleAnimation: e.target.value as SubtitleAnimation,
                        })
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#131622] border border-white/10 text-xs text-white"
                    >
                      <option value="pop">Bật nhẹ (Pop)</option>
                      <option value="fade">Mờ dần (Fade)</option>
                      <option value="slide">Trượt lên (Slide)</option>
                      <option value="none">Không hiệu ứng</option>
                    </select>
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="text-white/60">Màu chữ chính</span>
                    <input
                      type="color"
                      value={clip.editor.subtitleColor}
                      onChange={(e) => updateEditor({ subtitleColor: e.target.value })}
                      className="w-full h-9 rounded-lg bg-[#131622] border border-white/10 p-1 cursor-pointer"
                    />
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="text-white/60">Màu từ khóa nhấn</span>
                    <input
                      type="color"
                      value={clip.editor.subtitleHighlightColor}
                      onChange={(e) =>
                        updateEditor({ subtitleHighlightColor: e.target.value })
                      }
                      className="w-full h-9 rounded-lg bg-[#131622] border border-white/10 p-1 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="space-y-3">
                  <label className="block space-y-1.5 text-xs">
                    <div className="flex justify-between text-white/60">
                      <span>Kích thước chữ</span>
                      <span className="font-mono tabular-nums text-white">
                        {clip.editor.subtitleSize}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={18}
                      max={44}
                      value={clip.editor.subtitleSize}
                      onChange={(e) =>
                        updateEditor({ subtitleSize: Number(e.target.value) })
                      }
                      className="w-full studio-slider"
                    />
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <div className="flex justify-between text-white/60">
                      <span>Vị trí theo chiều dọc</span>
                      <span className="font-mono tabular-nums text-white">
                        {clip.editor.subtitlePositionY}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={88}
                      value={clip.editor.subtitlePositionY}
                      onChange={(e) =>
                        updateEditor({ subtitlePositionY: Number(e.target.value) })
                      }
                      className="w-full studio-slider"
                    />
                  </label>
                </div>

                {/* Inline Subtitle Editor */}
                <div className="space-y-2.5 pt-3 border-t border-white/[0.06]">
                  <p className="text-xs font-medium text-white/75">
                    Chỉnh sửa nội dung phụ đề ({clip.subtitles.length} dòng)
                  </p>
                  <div className="space-y-2 max-h-[220px] overflow-y-auto studio-scrollbar pr-1">
                    {clip.subtitles.map((cue) => (
                      <div key={cue.id} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => handleSeekRelative(cue.start)}
                          className="text-[11px] font-mono tabular-nums text-violet-300/90 hover:text-violet-200 cursor-pointer"
                        >
                          {formatTime(cue.start)} – {formatTime(cue.end)}
                        </button>
                        <input
                          type="text"
                          value={cue.text}
                          onChange={(e) => updateSubtitleCue(cue.id, e.target.value)}
                          className="w-full h-8 px-2.5 rounded-md bg-[#131622] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: AI CAPTION GENERATOR */}
            {inspectorTab === "caption" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-white/55">
                    Phong cách ChangeMindset · Không clickbait gây hiểu lầm
                  </p>
                  <button
                    type="button"
                    disabled={regenLoading}
                    onClick={() => void handleRegenerateCaption()}
                    className="h-8 px-3 rounded-md bg-violet-600/20 hover:bg-violet-600/35 border border-violet-500/40 text-xs font-medium text-violet-200 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50 cursor-pointer"
                  >
                    {regenLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>Tạo lại</span>
                  </button>
                </div>

                {/* YouTube Shorts Title */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-white/75">Tiêu đề YouTube Shorts</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy("yt", clip.youtubeShortTitle)}
                      className="text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === "yt" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === "yt" ? "Đã chép" : "Sao chép"}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={clip.youtubeShortTitle}
                    onChange={(e) => onUpdateClip({ ...clip, youtubeShortTitle: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg bg-[#131622] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                  />
                </div>

                {/* Hook line */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-white/75">Câu hook trên màn hình</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy("hook", clip.hookLine)}
                      className="text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === "hook" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === "hook" ? "Đã chép" : "Sao chép"}</span>
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={clip.hookLine}
                      onChange={(e) => onUpdateClip({ ...clip, hookLine: e.target.value })}
                      className="flex-1 h-9 px-3 rounded-lg bg-[#131622] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                    />
                    <button
                      type="button"
                      onClick={() => updateEditor({ overlayTitle: clip.hookLine, showTitle: true })}
                      className="px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-white whitespace-nowrap cursor-pointer"
                      title="Áp dụng lên video"
                    >
                      Áp dụng
                    </button>
                  </div>
                </div>

                {/* Caption */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-white/75">Caption gợi bình luận</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy("caption", clip.caption)}
                      className="text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === "caption" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === "caption" ? "Đã chép" : "Sao chép"}</span>
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={clip.caption}
                    onChange={(e) => onUpdateClip({ ...clip, caption: e.target.value })}
                    className="w-full p-3 rounded-lg bg-[#131622] border border-white/10 text-xs text-white leading-relaxed focus:outline-none focus:border-violet-500 resize-y"
                  />
                </div>

                {/* Hashtags */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-white/75">Hashtags (luôn gồm #Changemindset)</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy("tags", clip.hashtags.join(" "))}
                      className="text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === "tags" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedKey === "tags" ? "Đã chép" : "Sao chép"}</span>
                    </button>
                  </div>
                  <p className="text-xs text-blue-300/95 bg-[#131622] border border-white/10 rounded-lg p-3 leading-relaxed">
                    {clip.hashtags.join(" ")}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      "all",
                      `${clip.youtubeShortTitle}\n\n${clip.caption}\n\n${clip.hashtags.join(" ")}`
                    )
                  }
                  className="w-full h-9 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-violet-300" />
                  <span>{copiedKey === "all" ? "Đã sao chép toàn bộ!" : "Sao chép trọn bộ đăng bài"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
