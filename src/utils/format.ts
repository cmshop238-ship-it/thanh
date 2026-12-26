import type { ClipEditorSettings, SubtitleTemplateId } from "../../shared/types.ts";

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatTimeShort(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const SUBTITLE_TEMPLATES: Array<{
  id: SubtitleTemplateId;
  name: string;
  desc: string;
  defaults: Partial<ClipEditorSettings>;
}> = [
  {
    id: "changemindset",
    name: "ChangeMindset Style",
    desc: "Nền tối mờ, từ khóa tím neon sắc nét",
    defaults: {
      subtitleFont: "Noto Sans",
      subtitleColor: "#FFFFFF",
      subtitleHighlightColor: "#8B5CF6",
      subtitleSize: 28,
      subtitleAnimation: "pop",
    },
  },
  {
    id: "viral-bold",
    name: "Viral Bold",
    desc: "Chữ đậm nổi bật, viền đen dày, nhấn vàng",
    defaults: {
      subtitleFont: "Plus Jakarta Sans",
      subtitleColor: "#FFFFFF",
      subtitleHighlightColor: "#FACC15",
      subtitleSize: 32,
      subtitleAnimation: "pop",
    },
  },
  {
    id: "minimal",
    name: "Minimal",
    desc: "Tinh gọn hiện đại, đổ bóng nhẹ thanh lịch",
    defaults: {
      subtitleFont: "Manrope",
      subtitleColor: "#F4F5F8",
      subtitleHighlightColor: "#60A5FA",
      subtitleSize: 24,
      subtitleAnimation: "fade",
    },
  },
  {
    id: "podcast",
    name: "Podcast",
    desc: "Hộp chữ tương phản cao cho video trò chuyện",
    defaults: {
      subtitleFont: "Noto Sans",
      subtitleColor: "#FFFFFF",
      subtitleHighlightColor: "#3B82F6",
      subtitleSize: 26,
      subtitleAnimation: "slide",
    },
  },
  {
    id: "karaoke",
    name: "Karaoke",
    desc: "Chạy màu từng từ đồng bộ nhịp nói",
    defaults: {
      subtitleFont: "Plus Jakarta Sans",
      subtitleColor: "#E2E8F0",
      subtitleHighlightColor: "#38BDF8",
      subtitleSize: 30,
      subtitleAnimation: "none",
    },
  },
];

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  }
}
