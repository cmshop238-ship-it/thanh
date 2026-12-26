import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Link2,
  Loader2,
  Upload,
} from "lucide-react";
import type {
  ClipCountOption,
  ClipDurationRange,
  StudioCapabilities,
  StudioProject,
  YouTubeInspectResult,
} from "../../shared/types.ts";
import {
  createTranscriptProject,
  inspectYouTubeUrl,
  uploadVideoProject,
} from "../api/client.ts";
import { formatBytes } from "../utils/format.ts";

type InputMode = "upload" | "youtube" | "transcript";

interface NewProjectViewProps {
  capabilities: StudioCapabilities | null;
  initialYoutubeUrl?: string;
  initialFile?: File;
  onProjectCreated: (project: StudioProject, autoAnalyze: boolean) => void;
}

export function NewProjectView({
  capabilities,
  initialYoutubeUrl,
  initialFile,
  onProjectCreated,
}: NewProjectViewProps) {
  const [mode, setMode] = useState<InputMode>(
    initialFile ? "upload" : initialYoutubeUrl ? "youtube" : "upload"
  );
  const [projectName, setProjectName] = useState(
    initialFile ? initialFile.name.replace(/\.[^.]+$/, "") : ""
  );
  const [file, setFile] = useState<File | null>(initialFile ?? null);
  const [ytUrl, setYtUrl] = useState(initialYoutubeUrl ?? "");
  const [ytInfo, setYtInfo] = useState<YouTubeInspectResult | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [transcriptText, setTranscriptText] = useState("");
  const [clipCountOption, setClipCountOption] = useState<ClipCountOption>("auto");
  const [durationRange, setDurationRange] = useState<ClipDurationRange>("30-60");
  const [rightsConfirmed, setRightsConfirmed] = useState(true);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialYoutubeUrl) {
      setMode("youtube");
      setYtUrl(initialYoutubeUrl);
      void handleInspectYouTube(initialYoutubeUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialYoutubeUrl]);

  const handleInspectYouTube = async (overrideUrl?: string) => {
    const target = (overrideUrl ?? ytUrl).trim();
    if (!target) return;
    setInspecting(true);
    setError(null);
    setYtInfo(null);
    try {
      const info = await inspectYouTubeUrl(target);
      setYtInfo(info);
      if (info.valid && info.title && !projectName.trim()) {
        setProjectName(info.title);
      }
      if (!info.valid) {
        setError(info.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể kiểm tra link YouTube.");
    } finally {
      setInspecting(false);
    }
  };

  const handlePickFile = (selected: File) => {
    setFile(selected);
    if (!projectName.trim()) {
      setProjectName(selected.name.replace(/\.[^.]+$/, ""));
    }
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!rightsConfirmed) {
      setError("Vui lòng xác nhận bạn sở hữu hoặc có quyền sử dụng nội dung video này.");
      return;
    }

    if (mode === "upload") {
      if (!file) {
        setError("Vui lòng chọn tệp video MP4/MOV/WebM để tải lên.");
        return;
      }
      setSubmitting(true);
      setUploadPercent(0);
      try {
        const created = await uploadVideoProject(
          {
            file,
            name: projectName.trim() || file.name.replace(/\.[^.]+$/, ""),
            rightsConfirmed: true,
            clipCountOption,
            durationRange,
          },
          (pct) => setUploadPercent(pct)
        );
        onProjectCreated(created, true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không thể tải video lên.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === "transcript" || (mode === "youtube" && transcriptText.trim().length > 0)) {
      if (transcriptText.trim().length < 20) {
        setError("Vui lòng nhập ít nhất 20 ký tự lời thoại để Gemini AI phân tích.");
        return;
      }
      setSubmitting(true);
      try {
        const created = await createTranscriptProject({
          name: projectName.trim() || ytInfo?.title || "Dự án ChangeMindset",
          sourceUrl: mode === "youtube" ? ytUrl.trim() : undefined,
          thumbnailUrl: mode === "youtube" ? ytInfo?.thumbnailUrl : undefined,
          transcriptText: transcriptText.trim(),
          clipCountOption,
          durationRange,
          rightsConfirmed: true,
        });
        onProjectCreated(created, true);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Không thể tạo dự án từ lời thoại.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // YouTube mode without transcript
    setError(
      "Máy chủ hiện chưa thể tải trực tiếp luồng YouTube. Hãy chuyển sang tải tệp MP4 hoặc dán lời thoại của video để AI phân tích."
    );
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white tracking-tight">
          Tạo dự án mới
        </h1>
        <p className="text-sm text-white/55 mt-1">
          Chọn nguồn video, cấu hình số lượng clip và thời lượng mong muốn trước khi AI phân tích.
        </p>
      </div>

      {/* Mode segmented switcher */}
      <div className="inline-flex p-1 rounded-xl bg-[#0D0F16] border border-white/[0.08] gap-1">
        {(
          [
            { id: "upload", label: "Tải video MP4", icon: Upload },
            { id: "youtube", label: "Dán link YouTube", icon: Link2 },
            { id: "transcript", label: "Phân tích từ lời thoại", icon: FileText },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setError(null);
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? "bg-violet-600 text-white"
                  : "text-white/60 hover:text-white hover:bg-white/[0.04]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D0F16] p-6 space-y-6">
          {/* Project Name */}
          <div className="space-y-2">
            <label htmlFor="project-name" className="block text-xs font-medium text-white/70">
              Tên dự án
            </label>
            <input
              id="project-name"
              type="text"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Ví dụ: Tư duy tiền bạc của người thành công — Tập 12"
              className="w-full h-11 px-3.5 rounded-lg bg-[#131622] border border-white/10 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-violet-500 transition-colors"
            />
          </div>

          {/* UPLOAD MODE */}
          {mode === "upload" && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) handlePickFile(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-xl border border-dashed p-8 text-center cursor-pointer transition-colors ${
                  dragging
                    ? "border-violet-400 bg-violet-500/12"
                    : file
                      ? "border-blue-400/50 bg-blue-500/[0.06]"
                      : "border-white/18 bg-[#131622]/60 hover:border-violet-400/50"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv,.m4v"
                  className="hidden"
                  onChange={(e) => {
                    const picked = e.target.files?.[0];
                    if (picked) handlePickFile(picked);
                  }}
                />
                <div className="flex flex-col items-center gap-2.5">
                  {file ? (
                    <>
                      <CheckCircle2 className="w-8 h-8 text-blue-400" />
                      <p className="text-sm font-semibold text-white">{file.name}</p>
                      <p className="text-xs text-white/55 tabular-nums">
                        {formatBytes(file.size)} · Nhấn để đổi tệp khác
                      </p>
                    </>
                  ) : (
                    <>
                      <Upload className="w-8 h-8 text-white/45" />
                      <p className="text-sm font-medium text-white">
                        Kéo thả video MP4 hoặc nhấn để chọn từ máy tính
                      </p>
                      <p className="text-xs text-white/45">
                        Định dạng: MP4, MOV, WebM, MKV · Tối đa 500MB · Xử lý cục bộ bằng FFmpeg
                      </p>
                    </>
                  )}
                </div>
              </div>

              {submitting && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-white/70">
                    <span>Đang tải tệp video lên máy chủ...</span>
                    <span className="font-mono tabular-nums">{uploadPercent}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 to-blue-500 transition-[width] duration-150"
                      style={{ width: `${uploadPercent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* YOUTUBE MODE */}
          {mode === "youtube" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="url"
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="flex-1 h-11 px-3.5 rounded-lg bg-[#131622] border border-white/10 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  disabled={inspecting || !ytUrl.trim()}
                  onClick={() => void handleInspectYouTube()}
                  className="h-11 px-4 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-sm font-medium text-white whitespace-nowrap shrink-0 disabled:opacity-45 transition-colors cursor-pointer"
                >
                  {inspecting ? (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Đang kiểm tra
                    </span>
                  ) : (
                    "Kiểm tra video"
                  )}
                </button>
              </div>

              {ytInfo && ytInfo.valid && (
                <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    {ytInfo.thumbnailUrl && (
                      <img
                        src={ytInfo.thumbnailUrl}
                        alt={ytInfo.title || "YouTube thumbnail"}
                        referrerPolicy="no-referrer"
                        className="w-full sm:w-44 aspect-video object-cover rounded-lg shrink-0"
                      />
                    )}
                    <div className="space-y-1.5 min-w-0">
                      <p className="text-sm font-semibold text-white">{ytInfo.title}</p>
                      {ytInfo.authorName && (
                        <p className="text-xs text-white/50">{ytInfo.authorName}</p>
                      )}
                      <p className="text-xs text-amber-300/90 leading-relaxed pt-1">
                        {ytInfo.message}
                      </p>
                      <div className="pt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setMode("upload")}
                          className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white cursor-pointer"
                        >
                          Tải tệp MP4 thay thế
                        </button>
                      </div>
                    </div>
                  </div>

                  {!ytInfo.canDirectImport && (
                    <div className="space-y-2 pt-3 border-t border-white/[0.07]">
                      <label className="block text-xs font-medium text-white/70">
                        Hoặc dán lời thoại / phụ đề có timestamp của video này để AI phân tích ngay
                      </label>
                      <textarea
                        rows={5}
                        value={transcriptText}
                        onChange={(e) => setTranscriptText(e.target.value)}
                        placeholder={"[00:00] Đa số mọi người nghĩ kiếm tiền khó vì thiếu vốn...\n[00:18] Thực ra điều khiến bạn kẹt lại là cách định giá thời gian."}
                        className="w-full p-3 rounded-lg bg-[#0B0D14] border border-white/10 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-violet-500 resize-y"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TRANSCRIPT ONLY MODE */}
          {mode === "transcript" && (
            <div className="space-y-2">
              <label htmlFor="transcript-input" className="block text-xs font-medium text-white/70">
                Lời thoại video (có thể kèm mốc thời gian dạng [00:15] hoặc văn bản thường)
              </label>
              <textarea
                id="transcript-input"
                rows={8}
                value={transcriptText}
                onChange={(e) => setTranscriptText(e.target.value)}
                placeholder={
                  "[00:00] Tại sao có những người làm việc 12 tiếng mỗi ngày vẫn không dư đồng nào?\n[00:12] Sự thật ít ai nói ra nằm ở ba cái bẫy tâm lý khi nhận lương...\n[00:28] Nếu bạn đang đổi thời gian lấy tiền theo giờ mà không xây tài sản số, bạn luôn bị giới hạn."
                }
                className="w-full p-3.5 rounded-lg bg-[#131622] border border-white/10 text-sm text-white leading-relaxed placeholder:text-white/30 focus:outline-none focus:border-violet-500 resize-y"
              />
              <p className="text-xs text-white/45">
                Phù hợp khi muốn kiểm thử phân tích AI viral, điểm số, hook và caption ChangeMindset ngay lập tức mà chưa cần tải tệp MP4 nặng.
              </p>
            </div>
          )}

          {/* Clip count & Duration settings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-white/[0.07]">
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-white/70">Số lượng clip đề xuất</p>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { value: 3, label: "3 clip" },
                    { value: 5, label: "5 clip" },
                    { value: 10, label: "10 clip" },
                    { value: "auto", label: "Tự động" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={String(opt.value)}
                    type="button"
                    onClick={() => setClipCountOption(opt.value)}
                    className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      clipCountOption === opt.value
                        ? "bg-violet-500/20 border-violet-500/50 text-white"
                        : "bg-[#131622] border-white/[0.08] text-white/60 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-medium text-white/70">Thời lượng mỗi clip</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: "15-30", label: "15–30 giây" },
                    { value: "30-60", label: "30–60 giây" },
                    { value: "60-90", label: "60–90 giây" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDurationRange(opt.value)}
                    className={`py-2 px-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      durationRange === opt.value
                        ? "bg-blue-500/20 border-blue-500/50 text-white"
                        : "bg-[#131622] border-white/[0.08] text-white/60 hover:text-white"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Rights confirmation */}
          <label className="flex items-start gap-3 pt-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-violet-500 rounded cursor-pointer"
            />
            <span className="text-xs text-white/65 leading-relaxed">
              Tôi xác nhận mình sở hữu hoặc có quyền sử dụng hợp pháp nội dung video này để cắt dựng và đăng tải lại.
            </span>
          </label>
        </div>

        {/* Runtime notice if Gemini isn't configured */}
        {capabilities && !capabilities.geminiConfigured && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.07] p-4 flex gap-3 text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Chưa phát hiện <code className="font-mono text-amber-100">GEMINI_API_KEY</code> trên máy chủ. Bạn vẫn có thể tải và xem video, nhưng cần cấu hình khóa API trong <strong>Settings &gt; Secrets</strong> của AI Studio (hoặc file <code className="font-mono">.env</code>) để chạy bước chép lời và phân tích AI.
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex gap-3 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="h-11 px-6 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50 transition-all cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {submitting
                ? mode === "upload"
                  ? "Đang tải video..."
                  : "Đang tạo dự án..."
                : "Tạo dự án & Phân tích bằng AI"}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
