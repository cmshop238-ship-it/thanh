import { useCallback, useEffect, useState } from "react";
import { Menu, Plus } from "lucide-react";
import type {
  ClipCountOption,
  ClipDurationRange,
  DashboardStats,
  GeneratedClip,
  StudioCapabilities,
  StudioProject,
} from "../shared/types.ts";
import {
  analyzeProject,
  deleteProject,
  fetchCapabilities,
  fetchProject,
  fetchProjects,
  saveProject,
} from "./api/client.ts";
import { Sidebar } from "./components/Sidebar.tsx";
import { WorkflowStepper, type ActiveView } from "./components/WorkflowStepper.tsx";
import { DashboardView } from "./components/DashboardView.tsx";
import { NewProjectView } from "./components/NewProjectView.tsx";
import { ClipsAnalyzerView } from "./components/ClipsAnalyzerView.tsx";
import { VideoEditorView } from "./components/VideoEditorView.tsx";
import { ExportView } from "./components/ExportView.tsx";
import { GuideView } from "./components/GuideView.tsx";

const EMPTY_STATS: DashboardStats = {
  totalVideos: 0,
  totalShorts: 0,
  exportedShorts: 0,
  estimatedMinutesSaved: 0,
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [capabilities, setCapabilities] = useState<StudioCapabilities | null>(null);
  const [projects, setProjects] = useState<StudioProject[]>([]);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [loadingList, setLoadingList] = useState(true);

  const [activeProject, setActiveProject] = useState<StudioProject | null>(null);
  const [activeClipId, setActiveClipId] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [pendingYoutubeUrl, setPendingYoutubeUrl] = useState<string | undefined>();
  const [pendingFile, setPendingFile] = useState<File | undefined>();
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const refreshDashboard = useCallback(async () => {
    try {
      const data = await fetchProjects();
      setProjects(data.projects);
      setStats(data.stats);
    } catch {
      // silent retry on user action
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void refreshDashboard();
    void fetchCapabilities()
      .then((caps) => setCapabilities(caps))
      .catch(() => null);
  }, [refreshDashboard]);

  const handleOpenNewProject = (youtubeUrl?: string, file?: File) => {
    setPendingYoutubeUrl(youtubeUrl);
    setPendingFile(file);
    setActiveView("new");
  };

  const handleOpenProject = async (project: StudioProject) => {
    setAnalyzeError(null);
    try {
      const fresh = await fetchProject(project.id);
      setActiveProject(fresh);
      setActiveClipId(fresh.clips[0]?.id ?? "");
      setActiveView("clips");
    } catch {
      setActiveProject(project);
      setActiveClipId(project.clips[0]?.id ?? "");
      setActiveView("clips");
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await deleteProject(projectId);
      if (activeProject?.id === projectId) {
        setActiveProject(null);
        setActiveClipId("");
        setActiveView("dashboard");
      }
      await refreshDashboard();
      showToast("Đã xóa dự án.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Không thể xóa dự án.");
    }
  };

  const handleRunAnalyze = useCallback(
    async (
      targetProject: StudioProject,
      opts?: {
        clipCountOption?: ClipCountOption;
        durationRange?: ClipDurationRange;
        manualTranscript?: string;
      }
    ) => {
      setAnalyzing(true);
      setAnalyzeError(null);
      try {
        const result = await analyzeProject(targetProject.id, opts);
        setActiveProject(result);
        setActiveClipId(result.clips[0]?.id ?? "");
        await refreshDashboard();
        showToast(`AI đã đề xuất ${result.clips.length} clip tiềm năng.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Phân tích AI thất bại.";
        setAnalyzeError(msg);
        await refreshDashboard();
      } finally {
        setAnalyzing(false);
      }
    },
    [refreshDashboard, showToast]
  );

  const handleProjectCreated = async (project: StudioProject, autoAnalyze: boolean) => {
    setActiveProject(project);
    setPendingYoutubeUrl(undefined);
    setPendingFile(undefined);
    setActiveView("clips");
    await refreshDashboard();

    if (autoAnalyze) {
      void handleRunAnalyze(project);
    }
  };

  const handleToggleClipSelect = (clipId: string) => {
    if (!activeProject) return;
    const next: StudioProject = {
      ...activeProject,
      clips: activeProject.clips.map((c) =>
        c.id === clipId ? { ...c, selected: !c.selected } : c
      ),
    };
    setActiveProject(next);
    void saveProject(next).catch(() => null);
  };

  const handleUpdateClip = (updatedClip: GeneratedClip) => {
    if (!activeProject) return;
    setActiveProject({
      ...activeProject,
      clips: activeProject.clips.map((c) => (c.id === updatedClip.id ? updatedClip : c)),
    });
  };

  const handleSaveProject = async () => {
    if (!activeProject) return;
    const saved = await saveProject(activeProject);
    setActiveProject(saved);
    await refreshDashboard();
  };

  const breadcrumbLabel =
    activeView === "dashboard"
      ? "Bảng điều khiển"
      : activeView === "new"
        ? "Tạo dự án mới"
        : activeView === "clips"
          ? "Phân tích AI & Chọn clip"
          : activeView === "editor"
            ? "Trình chỉnh sửa & Phụ đề"
            : activeView === "export"
              ? "Xuất video MP4"
              : "Hướng dẫn & Chi phí";

  return (
    <div className="min-h-screen bg-[#06070B] text-white flex">
      <Sidebar
        activeView={activeView}
        hasProject={Boolean(activeProject)}
        hasClips={Boolean(activeProject && activeProject.clips.length > 0)}
        projectName={activeProject?.name}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNavigate={(view) => setActiveView(view)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-white/[0.07] bg-[#06070B]/90 backdrop-blur-md sticky top-0 z-20 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-white/70 hover:text-white rounded-md"
              aria-label="Mở menu điều hướng"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-white/45 hidden sm:inline whitespace-nowrap">
                Studio
              </span>
              <span className="text-white/25 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-white truncate">{breadcrumbLabel}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleOpenNewProject()}
            className="h-9 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Dự án mới</span>
          </button>
        </header>

        {/* Main workspace */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-[1440px] w-full mx-auto space-y-6">
          {activeView !== "dashboard" && activeView !== "guide" && (
            <WorkflowStepper
              currentView={activeView}
              hasProject={Boolean(activeProject)}
              hasClips={Boolean(activeProject && activeProject.clips.length > 0)}
              hasSelectedClip={Boolean(activeProject && activeProject.clips.length > 0)}
              onNavigate={(view) => setActiveView(view)}
            />
          )}

          {activeView === "dashboard" && (
            <DashboardView
              projects={projects}
              stats={stats}
              loading={loadingList}
              onCreateNew={handleOpenNewProject}
              onOpenProject={handleOpenProject}
              onDeleteProject={handleDeleteProject}
            />
          )}

          {activeView === "new" && (
            <NewProjectView
              capabilities={capabilities}
              initialYoutubeUrl={pendingYoutubeUrl}
              initialFile={pendingFile}
              onProjectCreated={handleProjectCreated}
            />
          )}

          {activeView === "clips" && activeProject && (
            <ClipsAnalyzerView
              project={activeProject}
              analyzing={analyzing}
              analyzeError={analyzeError}
              onRunAnalyze={(opts) => void handleRunAnalyze(activeProject, opts)}
              onToggleSelect={handleToggleClipSelect}
              onOpenEditor={(clipId) => {
                setActiveClipId(clipId);
                setActiveView("editor");
              }}
              onGoToExport={() => setActiveView("export")}
            />
          )}

          {activeView === "editor" && activeProject && (
            <VideoEditorView
              project={activeProject}
              activeClipId={activeClipId}
              onSelectClip={(clipId) => setActiveClipId(clipId)}
              onUpdateClip={handleUpdateClip}
              onSaveProject={handleSaveProject}
              onGoToExport={() => setActiveView("export")}
            />
          )}

          {activeView === "export" && activeProject && (
            <ExportView
              project={activeProject}
              onProjectRefreshed={(updated) => {
                setActiveProject(updated);
                void refreshDashboard();
              }}
              onOpenEditor={(clipId) => {
                setActiveClipId(clipId);
                setActiveView("editor");
              }}
            />
          )}

          {activeView === "guide" && <GuideView capabilities={capabilities} />}
        </main>
      </div>

      {/* Transient toast notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-[#151824] border border-violet-500/40 text-xs font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
