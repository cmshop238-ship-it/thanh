import { Check } from "lucide-react";

export type ActiveView =
  | "dashboard"
  | "new"
  | "clips"
  | "editor"
  | "export"
  | "guide";

interface WorkflowStepperProps {
  currentView: ActiveView;
  hasProject: boolean;
  hasClips: boolean;
  hasSelectedClip: boolean;
  onNavigate: (view: ActiveView) => void;
}

const STEPS: Array<{ id: number; label: string; target: ActiveView }> = [
  { id: 1, label: "Nhập video", target: "new" },
  { id: 2, label: "AI phân tích", target: "clips" },
  { id: 3, label: "Chọn clip", target: "clips" },
  { id: 4, label: "Chỉnh sửa & Phụ đề", target: "editor" },
  { id: 5, label: "Xuất MP4", target: "export" },
];

export function WorkflowStepper({
  currentView,
  hasProject,
  hasClips,
  hasSelectedClip,
  onNavigate,
}: WorkflowStepperProps) {
  const activeStep =
    currentView === "new"
      ? 1
      : currentView === "clips"
        ? hasClips
          ? 3
          : 2
        : currentView === "editor"
          ? 4
          : currentView === "export"
            ? 5
            : 0;

  if (activeStep === 0) return null;

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 studio-scrollbar">
      {STEPS.map((step, idx) => {
        const isDone = activeStep > step.id;
        const isCurrent = activeStep === step.id;
        const canClick =
          step.target === "new" ||
          (step.target === "clips" && hasProject) ||
          (step.target === "editor" && hasSelectedClip) ||
          (step.target === "export" && hasClips);

        return (
          <div key={step.id} className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!canClick}
              onClick={() => canClick && onNavigate(step.target)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                isCurrent
                  ? "bg-violet-500/18 text-violet-200 border border-violet-500/40"
                  : isDone
                    ? "text-white/80 hover:text-white border border-transparent hover:bg-white/[0.05]"
                    : canClick
                      ? "text-white/50 hover:text-white/80 border border-transparent"
                      : "text-white/25 cursor-not-allowed border border-transparent"
              }`}
            >
              <span
                className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[10px] tabular-nums ${
                  isDone
                    ? "bg-blue-500 text-white"
                    : isCurrent
                      ? "bg-violet-500 text-white"
                      : "bg-white/10 text-white/60"
                }`}
              >
                {isDone ? <Check className="w-2.5 h-2.5" /> : step.id}
              </span>
              <span>{step.label}</span>
            </button>
            {idx < STEPS.length - 1 && (
              <span className="w-5 h-px bg-white/10 shrink-0" aria-hidden="true" />
            )}
          </div>
        );
      })}
    </div>
  );
}
