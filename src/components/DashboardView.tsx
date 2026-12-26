import { useRef, useState } from "react";
import {
  ArrowRight,
  Clock,
  Film,
  Link2,
  Plus,
  Scissors,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import type { DashboardStats, StudioProject } from "../../shared/types.ts";
import { formatRelativeDate, formatTimeShort } from "../utils/format.ts";

interface DashboardViewProps {
  projects: StudioProject[];
  stats: DashboardStats;
  loading: boolean;
  onCreateNew: (initialYoutubeUrl?: string, initialFile?: File) => void;
  onOpenProject: (project: StudioProject) => void;
  onDeleteProject: (projectId: string) => void;
}

const HERO_BACKDROP = "/src/assets/images/studio_hero_backdrop_1798285799615.jpg";

function statusLabel(status: StudioProject["status"]): { text: string; cls: string } {
  switch (status) {
    case "ready":
      return { text: "Sẵn sàng", cls: "text-emerald-400" };
    case "transcribing":
      return { text: "Đang chép lời", cls: "text-blue-400" };
    case "analyzing":
      return { text: "AI đang phân tích", cls: "text-violet-400" };
    case "error":
      return { text: "Cần kiểm tra", cls: "text-rose-400" };
    default:
      return { text: "Bản nháp", cls: "text-white/55" };
  }
}

export function DashboardView({
  projects,
  stats,
  loading,
  onCreateNew,
  onOpenProject,
  onDeleteProject,
}: DashboardViewProps) {
  const [ytUrl, setYtUrl] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleYtSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateNew(ytUrl.trim() || undefined);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onCreateNew(undefined, file);
    }
  };

  const hoursSaved = (stats.estimatedMinutesSaved / 60).toFixed(1);

  return (
    <div className="space-y-8">
      {/* Atmospheric Hero Input Surface */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0B0D14]">
        <img
          src={HERO_BACKDROP}
          alt="Không gian dựng video ChangeMindset AI"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#06070B]/95 via-[#06070B]/82 to-[#06070B]/58"
          aria-hidden="true"
        />

        <div className="relative p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <p className="text-xs font-medium tracking-wide text-violet-300">
                ChangeMindset AI Clip Studio
              </p>
              <h1
                className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-white leading-[1.16]"
                style={{ textWrap: "balance" }}
              >
                Biến video dài thành loạt Shorts 9:16 sẵn sàng đăng
              </h1>
              <p className="text-sm sm:text-[15px] text-white/68 max-w-xl leading-relaxed">
                Tự động tách lời thoại tiếng Việt, phát hiện hook mạnh, chấm điểm tiềm năng do AI dự đoán, tạo phụ đề có dấu và xuất MP4 trực tiếp bằng FFmpeg.
              </p>
            </div>

            <form onSubmit={handleYtSubmit} className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="url"
                  value={ytUrl}
                  onChange={(e) => setYtUrl(e.target.value)}
                  placeholder="Dán link YouTube (youtube.com/watch?v=...)"
                  className="w-full h-11 pl-10 pr-3.5 rounded-lg bg-[#0D0F18]/90 border border-white/14 text-sm text-white placeholder:text-white/38 focus:outline-none focus:border-violet-500 transition-colors"
                />
              </div>
              <button
                type="submit"
                className="h-11 px-5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <span>Bắt đầu</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Drag & drop video box */}
          <div className="lg:col-span-5 flex">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`w-full rounded-xl border border-dashed p-6 flex flex-col items-center justify-center text-center gap-3 cursor-pointer transition-colors backdrop-blur-md ${
                dragging
                  ? "border-violet-400 bg-violet-500/15"
                  : "border-white/20 bg-white/[0.03] hover:bg-white/[0.06] hover:border-violet-400/60"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv,.m4v"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onCreateNew(undefined, file);
                }}
              />
              <div className="w-11 h-11 rounded-xl bg-blue-500/15 border border-blue-400/25 flex items-center justify-center">
                <Upload className="w-5 h-5 text-blue-300" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Kéo thả video MP4 vào đây</p>
                <p className="text-xs text-white/50 mt-1">
                  Hỗ trợ MP4, MOV, WebM, MKV · Tối đa 500MB
                </p>
              </div>
              <span className="text-xs font-medium text-violet-300">
                Hoặc nhấn để chọn tệp từ máy tính
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Full-width KPI Strip (clean hairline grid, tabular figures) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-white/[0.08] rounded-xl bg-[#0D0F16] divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between text-white/50 text-xs font-medium mb-2">
            <span>Video đã xử lý</span>
            <Video className="w-4 h-4 text-white/35" />
          </div>
          <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
            {stats.totalVideos}
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between text-white/50 text-xs font-medium mb-2">
            <span>Shorts đã đề xuất</span>
            <Film className="w-4 h-4 text-violet-400/70" />
          </div>
          <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
            {stats.totalShorts}
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between text-white/50 text-xs font-medium mb-2">
            <span>Clip đã xuất MP4</span>
            <Scissors className="w-4 h-4 text-blue-400/70" />
          </div>
          <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
            {stats.exportedShorts}
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <div className="flex items-center justify-between text-white/50 text-xs font-medium mb-2">
            <span>Thời gian tiết kiệm ước tính</span>
            <Clock className="w-4 h-4 text-white/35" />
          </div>
          <p className="font-display text-2xl sm:text-3xl font-bold text-white tabular-nums">
            {hoursSaved} <span className="text-sm font-medium text-white/50">giờ</span>
          </p>
        </div>
      </section>

      {/* Recent Projects List */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Dự án gần đây</h2>
            <p className="text-xs text-white/48 mt-0.5">
              Chỉ xử lý video bạn sở hữu hoặc có quyền sử dụng hợp pháp.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCreateNew()}
            className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-white flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tạo dự án mới</span>
          </button>
        </div>

        {loading ? (
          <div className="border border-white/[0.08] rounded-xl bg-[#0D0F16] p-6 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-14 rounded-lg bg-white/[0.04] animate-pulse" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="border border-white/[0.08] rounded-xl bg-[#0D0F16] p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-xl bg-violet-500/12 border border-violet-500/25 flex items-center justify-center mx-auto">
              <Film className="w-6 h-6 text-violet-300" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h3 className="font-display text-base font-semibold text-white">
                Chưa có dự án nào trong Studio
              </h3>
              <p className="text-sm text-white/55">
                Tải lên một video MP4 của bạn hoặc dán lời thoại tiếng Việt để AI phân tích điểm hook, cắt clip 9:16 và tạo phụ đề tự động.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onCreateNew()}
              className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              Tạo dự án đầu tiên
            </button>
          </div>
        ) : (
          <div className="border border-white/[0.08] rounded-xl bg-[#0D0F16] overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="border-b border-white/[0.07] text-[12px] font-medium text-white/45">
                  <th className="py-3 px-4">Dự án</th>
                  <th className="py-3 px-4">Nguồn</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Thời lượng</th>
                  <th className="py-3 px-4 text-right">Số clip</th>
                  <th className="py-3 px-4 text-right">Cập nhật</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {projects.map((project) => {
                  const st = statusLabel(project.status);
                  return (
                    <tr
                      key={project.id}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                      onClick={() => onOpenProject(project)}
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-16 h-10 rounded-md overflow-hidden bg-white/[0.05] shrink-0 flex items-center justify-center">
                            {project.thumbnailUrl ? (
                              <img
                                src={project.thumbnailUrl}
                                alt={project.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Video className="w-4 h-4 text-white/30" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white truncate max-w-[260px]">
                              {project.name}
                            </p>
                            <p className="text-[11px] text-white/42 truncate max-w-[260px]">
                              {project.originalFileName || (project.videoUrl ? "MP4 cục bộ" : "Phân tích từ lời thoại")}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-white/60 whitespace-nowrap">
                        {project.sourceType === "youtube" ? "YouTube" : "Tải lên"}
                      </td>
                      <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${st.cls}`}>
                        {st.text}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-white/65 text-right font-mono tabular-nums whitespace-nowrap">
                        {project.metadata?.duration ? formatTimeShort(project.metadata.duration) : "—"}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-white font-mono tabular-nums text-right whitespace-nowrap">
                        {project.clips.length}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-white/48 text-right tabular-nums whitespace-nowrap">
                        {formatRelativeDate(project.updatedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenProject(project)}
                            className="px-3 py-1.5 rounded-md bg-white/[0.06] hover:bg-violet-600 text-xs font-medium text-white transition-colors cursor-pointer"
                          >
                            Mở
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProject(project.id)}
                            className="p-1.5 rounded-md text-white/40 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            aria-label={`Xóa dự án ${project.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
