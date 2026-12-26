import { useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Loader2,
  Play,
  RefreshCw,
  Scissors,
  Square,
} from "lucide-react";
import type {
  ClipCountOption,
  ClipDurationRange,
  GeneratedClip,
  StudioProject,
} from "../../shared/types.ts";
import { copyToClipboard, formatTime, formatTimeShort } from "../utils/format.ts";

interface ClipsAnalyzerViewProps {
  project: StudioProject;
  analyzing: boolean;
  analyzeError: string | null;
  onRunAnalyze: (opts: {
    clipCountOption: ClipCountOption;
    durationRange: ClipDurationRange;
    manualTranscript?: string;
  }) => void;
  onToggleSelect: (clipId: string) => void;
  onOpenEditor: (clipId: string) => void;
  onGoToExport: () => void;
}

const SCORE_FIELDS: Array<{
  key: keyof GeneratedClip["scores"];
  label: string;
  color: string;
}> = [
  { key: "hook", label: "Hook 3s đầu", color: "bg-violet-500" },
  { key: "retention", label: "Giữ chân", color: "bg-blue-500" },
  { key: "curiosity", label: "Tò mò", color: "bg-indigo-400" },
  { key: "emotionalImpact", label: "Cảm xúc", color: "bg-fuchsia-400" },
  { key: "shareability", label: "Chia sẻ", color: "bg-sky-400" },
];

export function ClipsAnalyzerView({
  project,
  analyzing,
  analyzeError,
  onRunAnalyze,
  onToggleSelect,
  onOpenEditor,
  onGoToExport,
}: ClipsAnalyzerViewProps) {
  const [clipCountOption, setClipCountOption] = useState<ClipCountOption>(
    project.clipCountOption
  );
  const [durationRange, setDurationRange] = useState<ClipDurationRange>(
    project.durationRange
  );
  const [manualTranscript, setManualTranscript] = useState("");
  const [showTranscript, setShowTranscript] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);

  const selectedCount = project.clips.filter((c) => c.selected).length;

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            {project.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/50 tabular-nums">
            <span>{project.clips.length} clip đề xuất</span>
            <span aria-hidden="true">·</span>
            <span>{selectedCount} đang chọn</span>
            {project.metadata?.duration && (
              <>
                <span aria-hidden="true">·</span>
                <span>Video gốc {formatTimeShort(project.metadata.duration)}</span>
              </>
            )}
            {project.metadata && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {project.metadata.width}×{project.metadata.height}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={analyzing}
            onClick={() =>
              onRunAnalyze({
                clipCountOption,
                durationRange,
                manualTranscript: manualTranscript.trim() || undefined,
              })
            }
            className="h-9 px-3.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-white flex items-center gap-2 whitespace-nowrap disabled:opacity-50 cursor-pointer transition-colors"
          >
            {analyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{project.clips.length > 0 ? "Phân tích lại" : "Chạy AI phân tích"}</span>
          </button>

          {project.clips.length > 0 && (
            <button
              type="button"
              onClick={onGoToExport}
              className="h-9 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất ({selectedCount}) clip</span>
            </button>
          )}
        </div>
      </div>

      {/* Controls bar for re-running analysis */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D0F16] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-white/50">Số clip:</span>
            <select
              value={String(clipCountOption)}
              onChange={(e) => {
                const v = e.target.value;
                setClipCountOption(v === "auto" ? "auto" : (Number(v) as 3 | 5 | 10));
              }}
              className="bg-[#131622] border border-white/12 rounded-md px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-violet-500"
            >
              <option value="auto">AI tự quyết định</option>
              <option value="3">3 clip</option>
              <option value="5">5 clip</option>
              <option value="10">10 clip</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-white/50">Thời lượng:</span>
            <select
              value={durationRange}
              onChange={(e) => setDurationRange(e.target.value as ClipDurationRange)}
              className="bg-[#131622] border border-white/12 rounded-md px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-violet-500"
            >
              <option value="15-30">15–30 giây</option>
              <option value="30-60">30–60 giây</option>
              <option value="60-90">60–90 giây</option>
            </select>
          </div>
        </div>

        <p className="text-xs text-white/48">
          Lưu ý: Điểm viral là dự đoán do AI ước lượng, không phải số liệu đảm bảo hiệu quả thực tế.
        </p>
      </div>

      {/* Live Analyzing State */}
      {analyzing && (
        <div className="rounded-xl border border-violet-500/35 bg-violet-500/[0.08] p-6 flex items-center gap-4">
          <Loader2 className="w-6 h-6 text-violet-300 animate-spin shrink-0" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-white">
              {project.status === "transcribing" || project.transcript.length === 0
                ? "Đang trích xuất âm thanh bằng FFmpeg & chép lời tiếng Việt..."
                : "Gemini AI đang phân tích hook, cảm xúc và đề xuất phân đoạn tốt nhất..."}
            </p>
            <p className="text-xs text-white/55">
              Quá trình xử lý thật trên máy chủ có thể mất từ 15–60 giây tùy độ dài video.
            </p>
          </div>
        </div>
      )}

      {/* Error State */}
      {(analyzeError || project.errorMessage) && !analyzing && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-3 text-xs text-rose-200">
          <div className="flex gap-3">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{analyzeError || project.errorMessage}</span>
          </div>
          {project.transcript.length === 0 && (
            <div className="pt-2 border-t border-rose-500/20 space-y-2">
              <p className="text-white/75">
                Nếu video không có giọng nói rõ hoặc bạn muốn phân tích nhanh từ văn bản, hãy dán lời thoại vào đây:
              </p>
              <textarea
                rows={4}
                value={manualTranscript}
                onChange={(e) => setManualTranscript(e.target.value)}
                placeholder="Dán lời thoại video tiếng Việt..."
                className="w-full p-3 rounded-lg bg-[#0B0D14] border border-white/15 text-white text-xs focus:outline-none focus:border-violet-500"
              />
              <button
                type="button"
                disabled={manualTranscript.trim().length < 20}
                onClick={() =>
                  onRunAnalyze({
                    clipCountOption,
                    durationRange,
                    manualTranscript: manualTranscript.trim(),
                  })
                }
                className="px-4 py-1.5 rounded-md bg-violet-600 hover:bg-violet-500 text-white font-medium disabled:opacity-45 cursor-pointer"
              >
                Phân tích từ lời thoại này
              </button>
            </div>
          )}
        </div>
      )}

      {/* AI Analysis Summary Note */}
      {project.analysisNote && !analyzing && (
        <div className="rounded-xl border border-white/[0.07] bg-[#0D0F16] px-4 py-3 text-xs text-white/70 leading-relaxed">
          <span className="font-semibold text-white">Nhận định AI: </span>
          {project.analysisNote}
        </div>
      )}

      {/* Empty Clips State */}
      {!analyzing && project.clips.length === 0 && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D0F16] p-10 text-center space-y-4">
          <p className="text-sm text-white/65 max-w-md mx-auto">
            Dự án đã sẵn sàng. Nhấn nút bên dưới để Gemini AI tách lời thoại và chấm điểm các phân đoạn tiềm năng nhất.
          </p>
          <button
            type="button"
            onClick={() => onRunAnalyze({ clipCountOption, durationRange })}
            className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold cursor-pointer"
          >
            Bắt đầu phân tích bằng AI
          </button>
        </div>
      )}

      {/* Clips Grid */}
      {project.clips.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {project.clips.map((clip, idx) => {
            const duration = Math.max(0, clip.endTime - clip.startTime);
            const isPlaying = playingClipId === clip.id;

            return (
              <article
                key={clip.id}
                className={`rounded-2xl border bg-[#0D0F16] overflow-hidden flex flex-col transition-colors ${
                  clip.selected ? "border-violet-500/40" : "border-white/[0.08]"
                }`}
              >
                {/* Top Preview + Score Split */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-0 border-b border-white/[0.07]">
                  <div className="sm:col-span-5 relative bg-black aspect-[9/16] sm:aspect-auto sm:min-h-[240px] flex items-center justify-center overflow-hidden">
                    {project.videoUrl ? (
                      <video
                        key={`${clip.id}_${isPlaying ? "play" : "idle"}`}
                        src={`${project.videoUrl}#t=${clip.startTime},${clip.endTime}`}
                        controls={isPlaying}
                        autoPlay={isPlaying}
                        playsInline
                        preload="metadata"
                        onTimeUpdate={(e) => {
                          if (e.currentTarget.currentTime >= clip.endTime) {
                            e.currentTarget.pause();
                            setPlayingClipId(null);
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="p-4 text-center space-y-2">
                        <p className="text-[11px] font-medium text-violet-300">{clip.category}</p>
                        <p className="text-sm font-semibold text-white leading-snug">
                          “{clip.hookLine}”
                        </p>
                        <p className="text-[11px] text-white/40">Chưa có tệp MP4 gốc</p>
                      </div>
                    )}

                    {project.videoUrl && !isPlaying && (
                      <button
                        type="button"
                        onClick={() => setPlayingClipId(clip.id)}
                        className="absolute inset-0 bg-black/35 hover:bg-black/20 flex items-center justify-center transition-colors cursor-pointer"
                        aria-label={`Xem trước clip ${clip.title}`}
                      >
                        <span className="w-11 h-11 rounded-full bg-white/90 text-black flex items-center justify-center">
                          <Play className="w-5 h-5 ml-0.5 fill-current" />
                        </span>
                      </button>
                    )}

                    {project.videoUrl && isPlaying && (
                      <button
                        type="button"
                        onClick={() => setPlayingClipId(null)}
                        className="absolute top-2.5 right-2.5 p-1.5 rounded-md bg-black/70 text-white hover:bg-black cursor-pointer"
                        aria-label="Dừng xem trước"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                      </button>
                    )}
                  </div>

                  {/* Right metadata & AI viral prediction breakdown */}
                  <div className="sm:col-span-7 p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 text-[11px] text-white/50 tabular-nums">
                            <span>#{idx + 1}</span>
                            <span aria-hidden="true">·</span>
                            <span>{clip.category}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              {formatTime(clip.startTime)} – {formatTime(clip.endTime)} ({duration.toFixed(0)}s)
                            </span>
                          </div>
                          <h3 className="font-display text-base font-semibold text-white leading-snug">
                            {clip.title}
                          </h3>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-mono text-2xl font-bold text-violet-300 tabular-nums leading-none">
                            {clip.scores.overall}
                          </p>
                          <p className="text-[10px] text-white/40 mt-1 whitespace-nowrap">
                            Dự đoán AI
                          </p>
                        </div>
                      </div>

                      <p className="text-xs text-white/62 leading-relaxed">{clip.reason}</p>
                    </div>

                    {/* 5 criterion score bars */}
                    <div className="space-y-2">
                      {SCORE_FIELDS.map((field) => {
                        const val = clip.scores[field.key];
                        return (
                          <div key={field.key} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                            <span className="col-span-4 text-white/55 whitespace-nowrap">
                              {field.label}
                            </span>
                            <div className="col-span-6 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${field.color}`}
                                style={{ width: `${val}%` }}
                              />
                            </div>
                            <span className="col-span-2 text-right font-mono tabular-nums text-white/80">
                              {val}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Footer actions & quick caption copy */}
                <div className="p-4 flex flex-wrap items-center justify-between gap-3 bg-white/[0.015]">
                  <label className="inline-flex items-center gap-2 text-xs text-white/75 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={clip.selected}
                      onChange={() => onToggleSelect(clip.id)}
                      className="w-4 h-4 accent-violet-500 rounded cursor-pointer"
                    />
                    <span>Chọn để xuất</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          clip.id,
                          `${clip.youtubeShortTitle}\n\n${clip.caption}\n\n${clip.hashtags.join(" ")}`
                        )
                      }
                      className="h-8 px-3 rounded-md bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-white/80 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      {copiedId === clip.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === clip.id ? "Đã chép" : "Chép caption"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEditor(clip.id)}
                      className="h-8 px-3.5 rounded-md bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>Chỉnh sửa</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full Transcript Collapsible Panel */}
      {project.transcript.length > 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#0D0F16] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowTranscript((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
          >
            <span className="text-sm font-semibold text-white">
              Toàn bộ lời thoại có timestamp ({project.transcript.length} câu)
            </span>
            {showTranscript ? (
              <ChevronUp className="w-4 h-4 text-white/50" />
            ) : (
              <ChevronDown className="w-4 h-4 text-white/50" />
            )}
          </button>

          {showTranscript && (
            <div className="px-5 pb-5 max-h-[340px] overflow-y-auto studio-scrollbar space-y-2.5 border-t border-white/[0.06] pt-4">
              {project.transcript.map((seg, i) => (
                <div key={i} className="grid grid-cols-12 gap-3 text-xs leading-relaxed">
                  <span className="col-span-3 sm:col-span-2 font-mono tabular-nums text-violet-300/85">
                    {formatTime(seg.start)}
                  </span>
                  <span className="col-span-9 sm:col-span-10 text-white/75">{seg.text}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
