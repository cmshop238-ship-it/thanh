export type AspectRatioMode = "9:16" | "16:9" | "1:1";

export type SubtitleTemplateId =
  | "viral-bold"
  | "minimal"
  | "podcast"
  | "karaoke"
  | "changemindset";

export type SubtitleAnimation = "none" | "pop" | "fade" | "slide";

export type ClipCountOption = 3 | 5 | 10 | "auto";

export type ClipDurationRange = "15-30" | "30-60" | "60-90";

export type ExportResolution = "720p" | "1080p";

export type WorkflowStep =
  | "input"
  | "analyzing"
  | "clips"
  | "editor"
  | "export";

export interface SubtitleCue {
  id: string;
  start: number; // seconds relative to clip start
  end: number;   // seconds relative to clip start
  text: string;
  highlightWords: string[];
}

export interface ViralScoreBreakdown {
  overall: number;
  hook: number;
  retention: number;
  curiosity: number;
  emotionalImpact: number;
  shareability: number;
}

export interface ClipEditorSettings {
  aspectRatio: AspectRatioMode;
  offsetX: number; // -100 to 100 (%)
  offsetY: number; // -100 to 100 (%)
  zoom: number;    // 1.0 to 1.8
  volume: number;  // 0 to 150 (%)
  showLogo: boolean;
  logoText: string;
  logoPosition: "top-left" | "top-right" | "bottom-right";
  showTitle: boolean;
  overlayTitle: string;
  titleColor: string;
  showSubtitles: boolean;
  subtitleTemplate: SubtitleTemplateId;
  subtitleFont: "Plus Jakarta Sans" | "Manrope" | "Noto Sans" | "JetBrains Mono";
  subtitleSize: number; // 18 to 44 px (preview scale mapped for FFmpeg ASS)
  subtitleColor: string;
  subtitleHighlightColor: string;
  subtitlePositionY: number; // 15 to 90 (% from top)
  subtitleAnimation: SubtitleAnimation;
}

export interface ClipExportInfo {
  status: "idle" | "processing" | "done" | "error";
  progress: number;
  resolution: ExportResolution;
  downloadUrl?: string;
  fileSizeBytes?: number;
  error?: string;
  exportedAt?: string;
}

export interface GeneratedClip {
  id: string;
  title: string;
  youtubeShortTitle: string;
  hookLine: string;
  caption: string;
  hashtags: string[];
  reason: string;
  category: "Tâm lý" | "Tiền bạc" | "Xã hội" | "Kinh doanh" | "Tư duy";
  startTime: number; // seconds in source video
  endTime: number;   // seconds in source video
  scores: ViralScoreBreakdown;
  subtitles: SubtitleCue[];
  selected: boolean;
  editor: ClipEditorSettings;
  exportInfo: ClipExportInfo;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface VideoMetadata {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  fileSizeBytes: number;
  mimeType: string;
}

export interface StudioProject {
  id: string;
  name: string;
  sourceType: "upload" | "youtube";
  sourceUrl?: string;
  originalFileName?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  createdAt: string;
  updatedAt: string;
  status: "draft" | "transcribing" | "analyzing" | "ready" | "error";
  errorMessage?: string;
  analysisNote?: string;
  metadata?: VideoMetadata;
  transcript: TranscriptSegment[];
  fullTranscriptText: string;
  clipCountOption: ClipCountOption;
  durationRange: ClipDurationRange;
  clips: GeneratedClip[];
  rightsConfirmed: boolean;
}

export interface StudioCapabilities {
  ffmpegAvailable: boolean;
  ffprobeAvailable: boolean;
  ytDlpAvailable: boolean;
  whisperAvailable: boolean;
  geminiConfigured: boolean;
  fontsAvailable: string[];
  maxUploadBytes: number;
}

export interface DashboardStats {
  totalVideos: number;
  totalShorts: number;
  exportedShorts: number;
  estimatedMinutesSaved: number;
}

export interface ExportJob {
  id: string;
  projectId: string;
  clipId?: string; // undefined when exporting ZIP
  kind: "single" | "zip";
  status: "queued" | "processing" | "done" | "error";
  progress: number;
  stage: string;
  downloadUrl?: string;
  fileSizeBytes?: number;
  error?: string;
  resolution: ExportResolution;
  createdAt: string;
}

export interface YouTubeInspectResult {
  valid: boolean;
  videoId?: string;
  title?: string;
  authorName?: string;
  thumbnailUrl?: string;
  canDirectImport: boolean;
  message: string;
}
