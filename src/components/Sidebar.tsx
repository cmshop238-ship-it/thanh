import {
  BookOpen,
  Download,
  Film,
  LayoutDashboard,
  PlusCircle,
  Scissors,
  X,
} from "lucide-react";
import { BrandLogo } from "./BrandLogo.tsx";
import type { ActiveView } from "./WorkflowStepper.tsx";

interface SidebarProps {
  activeView: ActiveView;
  hasProject: boolean;
  hasClips: boolean;
  projectName?: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: (view: ActiveView) => void;
}

const CREATOR_AVATAR = "/src/assets/images/creator_avatar_1798285798180.jpg";

export function Sidebar({
  activeView,
  hasProject,
  hasClips,
  projectName,
  mobileOpen,
  onCloseMobile,
  onNavigate,
}: SidebarProps) {
  const navItems: Array<{
    id: ActiveView;
    label: string;
    icon: typeof LayoutDashboard;
    disabled?: boolean;
  }> = [
    { id: "dashboard", label: "Bảng điều khiển", icon: LayoutDashboard },
    { id: "new", label: "Tạo dự án mới", icon: PlusCircle },
    { id: "clips", label: "Phân tích AI", icon: Film, disabled: !hasProject },
    { id: "editor", label: "Trình chỉnh sửa", icon: Scissors, disabled: !hasClips },
    { id: "export", label: "Xuất video MP4", icon: Download, disabled: !hasClips },
    { id: "guide", label: "Hướng dẫn & Chi phí", icon: BookOpen },
  ];

  const content = (
    <div className="flex flex-col h-full bg-[#090B11] border-r border-white/[0.07]">
      <div className="flex items-center justify-between px-5 h-16 border-b border-white/[0.06] shrink-0">
        <button
          type="button"
          onClick={() => {
            onNavigate("dashboard");
            onCloseMobile();
          }}
          className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-md"
        >
          <BrandLogo />
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-white/60 hover:text-white rounded-md"
          aria-label="Đóng thanh điều hướng"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto studio-scrollbar" aria-label="Điều hướng chính">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={item.disabled}
              onClick={() => {
                if (!item.disabled) {
                  onNavigate(item.id);
                  onCloseMobile();
                }
              }}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? "bg-violet-500/14 text-white border border-violet-500/30"
                  : item.disabled
                    ? "text-white/25 cursor-not-allowed border border-transparent"
                    : "text-white/65 hover:text-white hover:bg-white/[0.04] border border-transparent"
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? "text-violet-400" : item.disabled ? "text-white/20" : "text-white/50"
                }`}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}

        {projectName && (
          <div className="mt-6 pt-5 border-t border-white/[0.06] px-2">
            <p className="text-[11px] font-medium text-white/40 mb-1.5">Dự án đang mở</p>
            <p className="text-xs font-medium text-white/85 truncate" title={projectName}>
              {projectName}
            </p>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-white/[0.06] shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full overflow-hidden bg-gradient-to-br from-violet-600/40 to-blue-600/40 shrink-0 border border-white/10">
            <img
              src={CREATOR_AVATAR}
              alt="Nhà sáng tạo ChangeMindset"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">ChangeMindset Studio</p>
            <p className="text-[11px] text-white/45 truncate">Tối ưu cho Shorts &amp; TikTok</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0 z-30">
        {content}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[264px] max-w-[82vw] h-full z-10">{content}</aside>
        </div>
      )}
    </>
  );
}
