import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileArchive,
  Film,
  Loader2,
} from "lucide-react";
import type {
  ExportJob,
  ExportResolution,
  StudioProject,
} from "../../shared/types.ts";
import {
  fetchExportJob,
  fetchProject,
  startSingleExport,
  startZipExport,
} from "../api/client.ts";
import { formatBytes, formatTime } from "../utils/format.ts";

interface ExportViewProps {
  project: StudioProject;
  onProjectRefreshed: (project: StudioProject) => void;
  onOpenEditor: (clipId: string) => void;
}

export function ExportView({
  project,
  onProjectRefreshed,
  onOpenEditor,
}: ExportViewProps) {
  const [resolution, setResolution] = useState<ExportResolution>("720p");
  const [activeJobs, setActiveJobs] = useState<Record<string, ExportJob>>({});
  const [zipJob, setZipJob] = useState<ExportJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const selectedClips = project.clips.filter((c) => c.selected);
  const canRender1080 =
    !project.metadata ||
    Math.max(project.metadata.width, project.metadata.height) >= 1080;

  // Poll all active processing jobs using real backend status
  useEffect(() => {
    const runningClipJobs = Object.values(activeJobs).filter(
      (j) => j.status === "processing" || j.status === "queued"
    );
    const runningZip =
      zipJob && (zipJob.status === "processing" || zipJob.status === "queued")
        ? [zipJob]
        : [];
    const allRunning = [...runningClipJobs, ...runningZip];

    if (allRunning.length === 0) {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }

    if (pollRef.current) return;

    pollRef.current = window.setInterval(async () => {
      let finishedAny = false;
      for (const job of allRunning) {
        try {
          const latest = await fetchExportJob(job.id);
          if (job.kind === "zip") {
            setZipJob(latest);
          } else if (job.clipId) {
            setActiveJobs((prev) => ({ ...prev, [job.clipId!]: latest }));
          }
          if (latest.status === "done" || latest.status === "error") {
            finishedAny = true;
          }
        } catch {
          // Retry on next tick
        }
      }
      if (finishedAny) {
        try {
          const refreshed = await fetchProject(project.id);
          onProjectRefreshed(refreshed);
        } catch {
          // ignore
        }
      }
    }, 900);

    return () => {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [activeJobs, zipJob, project.id, onProjectRefreshed]);

  const handleExportOne = async (clipId: string) => {
    setError(null);
    try {
      const job = await startSingleExport(project.id, clipId, resolution);
      setActiveJobs((prev) => ({ ...prev, [clipId]: job }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể bắt đầu xuất video.");
    }
  };

  const handleExportZip = async () => {
    setError(null);
    try {
      const job = await startZipExport(project.id, resolution);
      setZipJob(job);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo gói ZIP.");
    }
  };

  const hasSourceVideo = Boolean(project.videoUrl && project.metadata);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            Xuất video MP4 &amp; ZIP
          </h1>
          <p className="text-sm text-white/55">
            Xử lý trực tiếp bằng FFmpeg trên máy chủ với thanh tiến trình thực tế theo khung hình.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex p-1 rounded-lg bg-[#0D0F16] border border-white/[0.08]">
            {(["720p", "1080p"] as ExportResolution[]).map((res) => (
              <button
                key={res}
                type="button"
                disabled={res === "1080p" && !canRender1080}
                onClick={() => setResolution(res)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                  resolution === res
                    ? "bg-violet-600 text-white"
                    : "text-white/60 hover:text-white"
                }`}
              >
                {res}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={
              !hasSourceVideo ||
              selectedClips.length === 0 ||
              zipJob?.status === "processing"
            }
            onClick={() => void handleExportZip()}
            className="h-9 px-4 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 hover:from-violet-500 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-2 whitespace-nowrap disabled:opacity-40 cursor-pointer transition-all"
          >
            {zipJob?.status === "processing" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileArchive className="w-4 h-4" />
            )}
            <span>Xuất tất cả ({selectedClips.length}) thành ZIP</span>
          </button>
        </div>
      </div>

      {!hasSourceVideo && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-4 flex gap-3 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Dự án này được tạo từ lời thoại văn bản (chưa có tệp video MP4 gốc). Bạn vẫn có thể sao chép tiêu đề, hook, caption và hashtag; để xuất file MP4 bằng FFmpeg, hãy tạo dự án mới bằng cách tải tệp MP4 lên.
          </p>
        </div>
      )}

      {!canRender1080 && hasSourceVideo && (
        <p className="text-xs text-white/48">
          Video gốc có độ phân giải {project.metadata?.width}×{project.metadata?.height} nên hệ thống mặc định xuất ở mức 720p để tránh làm mờ hình ảnh.
        </p>
      )}

      {error && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex gap-3 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Batch ZIP Real Progress Banner */}
      {zipJob && (
        <div className="rounded-xl border border-violet-500/35 bg-[#0D0F16] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-white">
              {zipJob.status === "done" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              ) : zipJob.status === "error" ? (
                <AlertCircle className="w-5 h-5 text-rose-400" />
              ) : (
                <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
              )}
              <span>{zipJob.stage}</span>
            </div>

            {zipJob.status === "done" && zipJob.downloadUrl ? (
              <a
                href={`${zipJob.downloadUrl}?download=1`}
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải ZIP ({formatBytes(zipJob.fileSizeBytes)})</span>
              </a>
            ) : (
              <span className="font-mono text-xs tabular-nums text-violet-300">
                {zipJob.progress}%
              </span>
            )}
          </div>

          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-200 ${
                zipJob.status === "error"
                  ? "bg-rose-500"
                  : zipJob.status === "done"
                    ? "bg-emerald-500"
                    : "bg-gradient-to-r from-violet-500 to-blue-500"
              }`}
              style={{ width: `${zipJob.progress}%` }}
            />
          </div>

          {zipJob.error && <p className="text-xs text-rose-300">{zipJob.error}</p>}
        </div>
      )}

      {/* Individual Clip Export List */}
      <div className="border border-white/[0.08] rounded-2xl bg-[#0D0F16] divide-y divide-white/[0.07]">
        {project.clips.map((clip, idx) => {
          const liveJob = activeJobs[clip.id];
          const status = liveJob?.status ?? clip.exportInfo.status;
          const progress =
            liveJob?.progress ?? (status === "done" ? 100 : clip.exportInfo.progress);
          const downloadUrl = liveJob?.downloadUrl ?? clip.exportInfo.downloadUrl;
          const fileSize = liveJob?.fileSizeBytes ?? clip.exportInfo.fileSizeBytes;
          const errMsg = liveJob?.error ?? clip.exportInfo.error;

          return (
            <div key={clip.id} className="p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-xs text-white/48 font-mono tabular-nums">
                    <Film className="w-3.5 h-3.5 text-violet-400" />
                    <span>Clip #{idx + 1}</span>
                    <span aria-hidden="true">·</span>
                    <span>{clip.editor.aspectRatio}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {formatTime(clip.startTime)} – {formatTime(clip.endTime)}
                    </span>
                    {clip.selected && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans text-blue-300">Trong gói ZIP</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold text-white truncate">{clip.title}</h3>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenEditor(clip.id)}
                    className="h-8 px-3 rounded-md bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-white/80 whitespace-nowrap cursor-pointer"
                  >
                    Sửa
                  </button>

                  {status === "done" && downloadUrl && (
                    <a
                      href={`${downloadUrl}?download=1`}
                      className="h-8 px-3 rounded-md bg-emerald-600/90 hover:bg-emerald-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Tải MP4 {fileSize ? `(${formatBytes(fileSize)})` : ""}</span>
                    </a>
                  )}

                  <button
                    type="button"
                    disabled={!hasSourceVideo || status === "processing"}
                    onClick={() => void handleExportOne(clip.id)}
                    className="h-8 px-3.5 rounded-md bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 cursor-pointer"
                  >
                    {status === "processing" ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span className="font-mono tabular-nums">{progress}%</span>
                      </>
                    ) : (
                      <span>{status === "done" ? "Xuất lại" : `Xuất ${resolution}`}</span>
                    )}
                  </button>
                </div>
              </div>

              {status === "processing" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-white/60">
                    <span>{liveJob?.stage || "Đang xử lý bằng FFmpeg..."}</span>
                    <span className="font-mono tabular-nums">{progress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 to-blue-500 transition-[width] duration-200"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              {status === "error" && errMsg && (
                <p className="text-xs text-rose-300">{errMsg}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
