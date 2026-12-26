import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZipArchive } from "archiver";
import { z } from "zod";
import {
  EXPORTS_DIR,
  THUMBS_DIR,
  UPLOADS_DIR,
  ensureStorageDirs,
  generateId,
  isValidId,
  resolveSafePath,
  store,
} from "./server/store.ts";
import {
  detectCapabilities,
  extractAudioChunks,
  generateThumbnail,
  probeVideo,
  renderClipToMp4,
  safeRemoveDir,
} from "./server/ffmpeg.ts";
import {
  analyzeTranscriptForViralClips,
  buildSubtitlesFromTranscript,
  regenerateClipCaption,
  transcribeAudioChunks,
} from "./server/gemini.ts";
import type {
  ClipCountOption,
  ClipDurationRange,
  ExportResolution,
  StudioProject,
  TranscriptSegment,
  YouTubeInspectResult,
} from "./shared/types.ts";

ensureStorageDirs();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "4mb" }));

// Allowed video extensions and safe Multer disk storage
const ALLOWED_EXTS = new Set([".mp4", ".mov", ".webm", ".mkv", ".m4v"]);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureStorageDirs();
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const safeExt = ALLOWED_EXTS.has(ext) ? ext : ".mp4";
      cb(null, `${generateId("vid")}${safeExt}`);
    },
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isVideoMime = file.mimetype.startsWith("video/");
    if (ALLOWED_EXTS.has(ext) || isVideoMime) {
      cb(null, true);
    } else {
      cb(new Error("Chỉ hỗ trợ tệp video MP4, MOV, WebM, MKV hoặc M4V."));
    }
  },
});

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    let candidate = "";
    if (host === "youtu.be") {
      candidate = parsed.pathname.slice(1).split("/")[0] ?? "";
    } else if (
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "m.youtube.com"
    ) {
      if (parsed.pathname.startsWith("/shorts/")) {
        candidate = parsed.pathname.split("/shorts/")[1]?.split("/")[0] ?? "";
      } else {
        candidate = parsed.searchParams.get("v") ?? "";
      }
    } else {
      return null;
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function parsePlainTranscriptToSegments(
  rawText: string,
  totalDuration?: number
): TranscriptSegment[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  // Check if user pasted lines with timestamps like [00:12] or 0:12 - text
  const timedPattern = /^\[?(\d{1,2}):(\d{2})(?::(\d{2}))?\]?\s*[-–—]?\s*(.+)$/;
  const parsedTimed: TranscriptSegment[] = [];
  for (const line of lines) {
    const m = line.match(timedPattern);
    if (m) {
      const a = Number.parseInt(m[1], 10);
      const b = Number.parseInt(m[2], 10);
      const c = m[3] ? Number.parseInt(m[3], 10) : null;
      const startSec = c !== null ? a * 3600 + b * 60 + c : a * 60 + b;
      parsedTimed.push({ start: startSec, end: startSec + 6, text: m[4].trim() });
    }
  }

  if (parsedTimed.length >= 2) {
    for (let i = 0; i < parsedTimed.length - 1; i++) {
      parsedTimed[i].end = Math.max(parsedTimed[i].start + 1, parsedTimed[i + 1].start);
    }
    if (totalDuration && totalDuration > parsedTimed[parsedTimed.length - 1].start) {
      parsedTimed[parsedTimed.length - 1].end = totalDuration;
    }
    return parsedTimed;
  }

  // Fallback: split sentences evenly across totalDuration (or ~2.6 words/sec estimate)
  const joined = lines.join(" ");
  const sentences = joined
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);
  const items = sentences.length > 0 ? sentences : [joined];
  const wordCount = joined.split(/\s+/).filter(Boolean).length;
  const duration = totalDuration && totalDuration > 0 ? totalDuration : Math.max(45, wordCount / 2.6);
  const totalChars = items.reduce((sum, s) => sum + s.length, 0) || 1;

  let cursor = 0;
  return items.map((s, idx) => {
    const share = (s.length / totalChars) * duration;
    const end = idx === items.length - 1 ? duration : cursor + share;
    const seg: TranscriptSegment = {
      start: Math.round(cursor * 10) / 10,
      end: Math.round(Math.max(cursor + 1, end) * 10) / 10,
      text: s,
    };
    cursor = end;
    return seg;
  });
}

// Serve uploaded/generated media strictly from dedicated subdirectories with safe filename validation
function serveMediaFromDir(baseDir: string, contentTypeFallback?: string) {
  return (req: Request, res: Response) => {
    const fileName = req.params.fileName;
    if (!fileName || fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) {
      res.status(400).json({ error: "Tên tệp không hợp lệ." });
      return;
    }
    try {
      const target = resolveSafePath(baseDir, fileName);
      if (!fs.existsSync(target)) {
        res.status(404).json({ error: "Không tìm thấy tệp." });
        return;
      }
      if (contentTypeFallback && !fileName.endsWith(".zip")) {
        res.type(contentTypeFallback);
      }
      if (req.query.download === "1") {
        res.download(target, fileName);
        return;
      }
      res.sendFile(target);
    } catch {
      res.status(400).json({ error: "Đường dẫn không hợp lệ." });
    }
  };
}

app.get("/media/uploads/:fileName", serveMediaFromDir(UPLOADS_DIR));
app.get("/media/thumbs/:fileName", serveMediaFromDir(THUMBS_DIR, "image/jpeg"));
app.get("/media/exports/:fileName", serveMediaFromDir(EXPORTS_DIR));

// Health & runtime capabilities
app.get("/api/capabilities", async (_req, res) => {
  try {
    const caps = await detectCapabilities();
    res.json(caps);
  } catch {
    res.status(500).json({ error: "Không thể kiểm tra năng lực máy chủ." });
  }
});

// Dashboard stats & project list
app.get("/api/projects", (_req, res) => {
  res.json({
    projects: store.listProjects(),
    stats: store.getStats(),
  });
});

app.get("/api/projects/:id", (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: "Mã dự án không hợp lệ." });
    return;
  }
  const project = store.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Không tìm thấy dự án." });
    return;
  }
  res.json(project);
});

app.delete("/api/projects/:id", (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: "Mã dự án không hợp lệ." });
    return;
  }
  const ok = store.deleteProject(id);
  if (!ok) {
    res.status(404).json({ error: "Không tìm thấy dự án." });
    return;
  }
  res.json({ success: true });
});

// Inspect YouTube URL safely via official oEmbed endpoint (strict hostname + 11-char ID allowlist)
app.post("/api/youtube/inspect", async (req, res) => {
  const schema = z.object({ url: z.string().min(5).max(500) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Vui lòng nhập liên kết YouTube hợp lệ." });
    return;
  }

  const videoId = extractYouTubeVideoId(parsed.data.url);
  if (!videoId) {
    const out: YouTubeInspectResult = {
      valid: false,
      canDirectImport: false,
      message: "Liên kết YouTube không hợp lệ. Vui lòng dùng dạng youtube.com/watch?v=... hoặc youtu.be/...",
    };
    res.status(400).json(out);
    return;
  }

  const caps = await detectCapabilities();
  const canonicalUrl = `https://www.youtube.com/watch?v=${videoId}`;

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(oembedUrl, { signal: controller.signal });
    clearTimeout(timer);

    if (!resp.ok) {
      throw new Error("oEmbed error");
    }

    const data = (await resp.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };

    const result: YouTubeInspectResult = {
      valid: true,
      videoId,
      title: data.title || `Video YouTube ${videoId}`,
      authorName: data.author_name || "YouTube Creator",
      thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      canDirectImport: caps.ytDlpAvailable,
      message: caps.ytDlpAvailable
        ? "Đã xác minh video YouTube."
        : "Máy chủ hiện chưa có yt-dlp để tải trực tiếp từ YouTube. Hãy tải file MP4 video bạn sở hữu lên để cắt & xuất tự động bằng FFmpeg, hoặc dán lời thoại để AI phân tích trước.",
    };
    res.json(result);
  } catch {
    const result: YouTubeInspectResult = {
      valid: true,
      videoId,
      title: `Video YouTube (${videoId})`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      canDirectImport: false,
      message:
        "Không thể tải trực tiếp luồng YouTube trong môi trường này. Hãy tải file MP4 video gốc bạn sở hữu lên để xử lý đầy đủ bằng FFmpeg.",
    };
    res.json(result);
  }
});

// Upload real MP4/MOV/WebM video file
app.post("/api/projects/upload", upload.single("video"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "Vui lòng chọn một tệp video để tải lên." });
    return;
  }

  const nameRaw = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const rightsConfirmed = req.body?.rightsConfirmed === "true";
  const clipCountRaw = req.body?.clipCountOption;
  const durationRangeRaw = req.body?.durationRange;

  if (!rightsConfirmed) {
    try {
      fs.unlinkSync(req.file.path);
    } catch {
      // ignore
    }
    res.status(400).json({ error: "Vui lòng xác nhận bạn sở hữu hoặc có quyền sử dụng video này." });
    return;
  }

  const clipCountOption: ClipCountOption =
    clipCountRaw === "3" || clipCountRaw === "5" || clipCountRaw === "10"
      ? (Number(clipCountRaw) as 3 | 5 | 10)
      : "auto";
  const durationRange: ClipDurationRange =
    durationRangeRaw === "15-30" || durationRangeRaw === "60-90"
      ? durationRangeRaw
      : "30-60";

  try {
    const metadata = await probeVideo(req.file.path, req.file.mimetype);
    const thumbFileName = `${generateId("thumb")}.jpg`;
    const thumbPath = path.join(THUMBS_DIR, thumbFileName);
    const thumbOk = await generateThumbnail(req.file.path, thumbPath, metadata.duration);

    const project: StudioProject = {
      id: generateId("prj"),
      name: nameRaw || path.basename(req.file.originalname, path.extname(req.file.originalname)),
      sourceType: "upload",
      originalFileName: req.file.originalname,
      videoUrl: `/media/uploads/${path.basename(req.file.path)}`,
      thumbnailUrl: thumbOk ? `/media/thumbs/${thumbFileName}` : undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: "draft",
      metadata,
      transcript: [],
      fullTranscriptText: "",
      clipCountOption,
      durationRange,
      clips: [],
      rightsConfirmed: true,
    };

    store.saveProject(project);
    res.status(201).json(project);
  } catch (err) {
    try {
      fs.unlinkSync(req.file.path);
    } catch {
      // ignore
    }
    const message = err instanceof Error ? err.message : "Không thể xử lý video vừa tải lên.";
    res.status(400).json({ error: message });
  }
});

// Create a transcript-first / YouTube metadata project for immediate Gemini AI analysis
app.post("/api/projects/transcript", (req, res) => {
  const schema = z.object({
    name: z.string().min(1).max(160),
    sourceUrl: z.string().max(500).optional(),
    thumbnailUrl: z.string().max(500).optional(),
    transcriptText: z.string().min(20, "Vui lòng nhập ít nhất 20 ký tự lời thoại để AI phân tích."),
    clipCountOption: z.enum(["3", "5", "10", "auto"]).default("auto"),
    durationRange: z.enum(["15-30", "30-60", "60-90"]).default("30-60"),
    rightsConfirmed: z.literal(true),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || "Dữ liệu không hợp lệ." });
    return;
  }

  const segments = parsePlainTranscriptToSegments(parsed.data.transcriptText);
  const clipCountOption: ClipCountOption =
    parsed.data.clipCountOption === "auto"
      ? "auto"
      : (Number(parsed.data.clipCountOption) as 3 | 5 | 10);

  let safeThumb: string | undefined;
  if (parsed.data.thumbnailUrl && /^https:\/\/(i\.ytimg\.com|img\.youtube\.com)\//.test(parsed.data.thumbnailUrl)) {
    safeThumb = parsed.data.thumbnailUrl;
  }

  const project: StudioProject = {
    id: generateId("prj"),
    name: parsed.data.name.trim(),
    sourceType: parsed.data.sourceUrl ? "youtube" : "upload",
    sourceUrl: parsed.data.sourceUrl,
    thumbnailUrl: safeThumb,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "draft",
    transcript: segments,
    fullTranscriptText: parsed.data.transcriptText.trim(),
    clipCountOption,
    durationRange: parsed.data.durationRange,
    clips: [],
    rightsConfirmed: true,
  };

  store.saveProject(project);
  res.status(201).json(project);
});

// Analyze project with real Gemini API (transcribes audio via FFmpeg + gemini-3.5-transcribe when video exists and no transcript yet)
app.post("/api/projects/:id/analyze", async (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: "Mã dự án không hợp lệ." });
    return;
  }

  const project = store.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Không tìm thấy dự án." });
    return;
  }

  const schema = z.object({
    clipCountOption: z.union([z.literal(3), z.literal(5), z.literal(10), z.literal("auto")]).optional(),
    durationRange: z.enum(["15-30", "30-60", "60-90"]).optional(),
    manualTranscript: z.string().optional(),
  });
  const body = schema.safeParse(req.body ?? {});
  const clipCountOption = body.success && body.data.clipCountOption ? body.data.clipCountOption : project.clipCountOption;
  const durationRange = body.success && body.data.durationRange ? body.data.durationRange : project.durationRange;
  const manualTranscript = body.success ? body.data.manualTranscript?.trim() : "";

  try {
    let segments: TranscriptSegment[] = project.transcript;

    if (manualTranscript && manualTranscript.length >= 20) {
      segments = parsePlainTranscriptToSegments(manualTranscript, project.metadata?.duration);
      project.fullTranscriptText = manualTranscript;
    } else if (segments.length === 0 && project.videoUrl) {
      if (!project.metadata?.hasAudio) {
        throw new Error(
          "Video không có kênh âm thanh để tự động chép lời. Bạn có thể nhập lời thoại thủ công để AI phân tích."
        );
      }

      store.saveProject({
        ...project,
        status: "transcribing",
        errorMessage: undefined,
        clipCountOption,
        durationRange,
      });

      const videoPath = resolveSafePath(UPLOADS_DIR, path.basename(project.videoUrl));
      const { chunks, cleanupDir } = await extractAudioChunks(
        videoPath,
        project.metadata.duration,
        60,
        10
      );

      try {
        if (chunks.length === 0) {
          throw new Error("Không trích xuất được âm thanh từ video.");
        }
        segments = await transcribeAudioChunks(chunks);
      } finally {
        safeRemoveDir(cleanupDir);
      }

      if (segments.length === 0) {
        throw new Error("Không nhận diện được lời nói trong video. Vui lòng thử video có giọng nói rõ ràng hơn hoặc nhập lời thoại.");
      }

      project.transcript = segments;
      project.fullTranscriptText = segments.map((s) => s.text).join(" ");
    }

    if (segments.length === 0) {
      throw new Error("Chưa có lời thoại để phân tích. Vui lòng tải video có âm thanh hoặc nhập lời thoại.");
    }

    store.saveProject({
      ...project,
      status: "analyzing",
      transcript: segments,
      fullTranscriptText: project.fullTranscriptText || segments.map((s) => s.text).join(" "),
      errorMessage: undefined,
      clipCountOption,
      durationRange,
    });

    const result = await analyzeTranscriptForViralClips({
      projectName: project.name,
      segments,
      videoDuration: project.metadata?.duration ?? 0,
      clipCountOption,
      durationRange,
    });

    const updated = store.saveProject({
      ...project,
      status: "ready",
      errorMessage: undefined,
      analysisNote: result.note,
      transcript: segments,
      fullTranscriptText: project.fullTranscriptText || segments.map((s) => s.text).join(" "),
      clipCountOption,
      durationRange,
      clips: result.clips,
    });

    res.json(updated);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Phân tích AI thất bại.";
    store.saveProject({
      ...project,
      status: "error",
      errorMessage: message,
    });
    res.status(500).json({ error: message });
  }
});

// Save project edits (clip selection, trim points, editor settings, subtitle edits, captions)
app.put("/api/projects/:id", (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: "Mã dự án không hợp lệ." });
    return;
  }
  const existing = store.getProject(id);
  if (!existing) {
    res.status(404).json({ error: "Không tìm thấy dự án." });
    return;
  }

  const incoming = req.body as Partial<StudioProject>;
  const updated: StudioProject = {
    ...existing,
    name: typeof incoming.name === "string" && incoming.name.trim() ? incoming.name.trim().slice(0, 160) : existing.name,
    clips: Array.isArray(incoming.clips) ? incoming.clips : existing.clips,
  };

  store.saveProject(updated);
  res.json(updated);
});

// Re-slice subtitles for a clip when user drags start/end trim points
app.post("/api/projects/:id/clips/:clipId/reslice-subtitles", (req, res) => {
  const { id, clipId } = req.params;
  if (!isValidId(id) || !isValidId(clipId)) {
    res.status(400).json({ error: "Mã không hợp lệ." });
    return;
  }
  const project = store.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Không tìm thấy dự án." });
    return;
  }
  const clip = project.clips.find((c) => c.id === clipId);
  if (!clip) {
    res.status(404).json({ error: "Không tìm thấy clip." });
    return;
  }

  const startTime = Math.max(0, Number(req.body?.startTime ?? clip.startTime));
  const endTime = Math.max(startTime + 1, Number(req.body?.endTime ?? clip.endTime));
  const existingHighlights = clip.subtitles.flatMap((s) => s.highlightWords);
  const subtitles = buildSubtitlesFromTranscript(project.transcript, startTime, endTime, existingHighlights);

  clip.startTime = Math.round(startTime * 10) / 10;
  clip.endTime = Math.round(endTime * 10) / 10;
  clip.subtitles = subtitles;
  store.saveProject(project);
  res.json(clip);
});

// Regenerate ChangeMindset AI caption & hashtags for one clip
app.post("/api/projects/:id/clips/:clipId/caption", async (req, res) => {
  const { id, clipId } = req.params;
  if (!isValidId(id) || !isValidId(clipId)) {
    res.status(400).json({ error: "Mã không hợp lệ." });
    return;
  }
  const project = store.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Không tìm thấy dự án." });
    return;
  }
  const clip = project.clips.find((c) => c.id === clipId);
  if (!clip) {
    res.status(404).json({ error: "Không tìm thấy clip." });
    return;
  }

  try {
    const transcriptText =
      clip.subtitles.map((s) => s.text).join(" ") ||
      project.transcript
        .filter((s) => s.end > clip.startTime && s.start < clip.endTime)
        .map((s) => s.text)
        .join(" ");

    const next = await regenerateClipCaption({
      title: clip.title,
      category: clip.category,
      transcriptText,
    });

    clip.youtubeShortTitle = next.youtubeShortTitle;
    clip.hookLine = next.hookLine;
    clip.caption = next.caption;
    clip.hashtags = next.hashtags;
    store.saveProject(project);
    res.json(clip);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Không thể tạo lại caption.";
    res.status(500).json({ error: message });
  }
});

// Export single clip to MP4 using real FFmpeg progress tracking
app.post("/api/projects/:id/clips/:clipId/export", (req, res) => {
  const { id, clipId } = req.params;
  if (!isValidId(id) || !isValidId(clipId)) {
    res.status(400).json({ error: "Mã không hợp lệ." });
    return;
  }
  const project = store.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Không tìm thấy dự án." });
    return;
  }
  if (!project.videoUrl || !project.metadata) {
    res.status(400).json({
      error: "Dự án này chưa có tệp video gốc MP4 để xuất. Hãy tải video MP4 lên để xuất clip thực tế.",
    });
    return;
  }
  const clip = project.clips.find((c) => c.id === clipId);
  if (!clip) {
    res.status(404).json({ error: "Không tìm thấy clip." });
    return;
  }

  const resolution: ExportResolution = req.body?.resolution === "1080p" ? "1080p" : "720p";
  const jobId = generateId("job");
  const outputFileName = `${project.id}_${clip.id}_${resolution}.mp4`;

  const job = store.createJob({
    id: jobId,
    projectId: project.id,
    clipId: clip.id,
    kind: "single",
    status: "processing",
    progress: 1,
    stage: "Đang chuẩn bị lệnh FFmpeg...",
    resolution,
    createdAt: new Date().toISOString(),
  });

  clip.exportInfo = {
    status: "processing",
    progress: 1,
    resolution,
  };
  store.saveProject(project);

  // Fire async real FFmpeg render
  const videoPath = resolveSafePath(UPLOADS_DIR, path.basename(project.videoUrl));
  void renderClipToMp4({
    sourceVideoPath: videoPath,
    sourceMeta: project.metadata,
    startTime: clip.startTime,
    endTime: clip.endTime,
    editor: clip.editor,
    subtitles: clip.subtitles,
    resolution,
    outputFileName,
    onProgress: (percent, stage) => {
      store.updateJob(jobId, { progress: percent, stage });
      const latest = store.getProject(id);
      const targetClip = latest?.clips.find((c) => c.id === clipId);
      if (latest && targetClip && percent < 100) {
        targetClip.exportInfo = {
          ...targetClip.exportInfo,
          status: "processing",
          progress: percent,
          resolution,
        };
      }
    },
  })
    .then(({ fileSizeBytes }) => {
      const downloadUrl = `/media/exports/${outputFileName}`;
      store.updateJob(jobId, {
        status: "done",
        progress: 100,
        stage: "Đã sẵn sàng tải xuống MP4.",
        downloadUrl,
        fileSizeBytes,
      });
      const latest = store.getProject(id);
      const targetClip = latest?.clips.find((c) => c.id === clipId);
      if (latest && targetClip) {
        targetClip.exportInfo = {
          status: "done",
          progress: 100,
          resolution,
          downloadUrl,
          fileSizeBytes,
          exportedAt: new Date().toISOString(),
        };
        store.saveProject(latest);
      }
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : "Xuất video thất bại.";
      store.updateJob(jobId, {
        status: "error",
        stage: "Có lỗi khi xuất video.",
        error: message,
      });
      const latest = store.getProject(id);
      const targetClip = latest?.clips.find((c) => c.id === clipId);
      if (latest && targetClip) {
        targetClip.exportInfo = {
          status: "error",
          progress: 0,
          resolution,
          error: message,
        };
        store.saveProject(latest);
      }
    });

  res.status(202).json(job);
});

// Export all selected clips into one real ZIP archive
app.post("/api/projects/:id/export-zip", (req, res) => {
  const { id } = req.params;
  if (!isValidId(id)) {
    res.status(400).json({ error: "Mã dự án không hợp lệ." });
    return;
  }
  const project = store.getProject(id);
  if (!project) {
    res.status(404).json({ error: "Không tìm thấy dự án." });
    return;
  }
  if (!project.videoUrl || !project.metadata) {
    res.status(400).json({ error: "Dự án chưa có tệp video gốc MP4 để xuất ZIP." });
    return;
  }

  const selectedClips = project.clips.filter((c) => c.selected);
  if (selectedClips.length === 0) {
    res.status(400).json({ error: "Vui lòng chọn ít nhất một clip để xuất ZIP." });
    return;
  }

  const resolution: ExportResolution = req.body?.resolution === "1080p" ? "1080p" : "720p";
  const jobId = generateId("zip");
  const zipFileName = `${project.id}_changemindset_shorts_${resolution}.zip`;
  const zipPath = path.join(EXPORTS_DIR, zipFileName);

  const job = store.createJob({
    id: jobId,
    projectId: project.id,
    kind: "zip",
    status: "processing",
    progress: 2,
    stage: `Đang chuẩn bị xuất ${selectedClips.length} clip...`,
    resolution,
    createdAt: new Date().toISOString(),
  });

  const videoPath = resolveSafePath(UPLOADS_DIR, path.basename(project.videoUrl));
  const sourceMeta = project.metadata;

  void (async () => {
    const renderedPaths: Array<{ path: string; name: string }> = [];

    for (let i = 0; i < selectedClips.length; i++) {
      const clip = selectedClips[i];
      const basePct = Math.round((i / selectedClips.length) * 88);
      const spanPct = Math.round(88 / selectedClips.length);
      const mp4Name = `${project.id}_${clip.id}_${resolution}.mp4`;

      const { outputPath, fileSizeBytes } = await renderClipToMp4({
        sourceVideoPath: videoPath,
        sourceMeta,
        startTime: clip.startTime,
        endTime: clip.endTime,
        editor: clip.editor,
        subtitles: clip.subtitles,
        resolution,
        outputFileName: mp4Name,
        onProgress: (pct) => {
          const overall = Math.min(89, basePct + Math.round((pct / 100) * spanPct));
          store.updateJob(jobId, {
            progress: overall,
            stage: `Đang xuất clip ${i + 1}/${selectedClips.length}: ${clip.title}`,
          });
        },
      });

      renderedPaths.push({
        path: outputPath,
        name: `${String(i + 1).padStart(2, "0")}_${clip.id}_${resolution}.mp4`,
      });

      const latest = store.getProject(id);
      const targetClip = latest?.clips.find((c) => c.id === clip.id);
      if (latest && targetClip) {
        targetClip.exportInfo = {
          status: "done",
          progress: 100,
          resolution,
          downloadUrl: `/media/exports/${mp4Name}`,
          fileSizeBytes,
          exportedAt: new Date().toISOString(),
        };
        store.saveProject(latest);
      }
    }

    store.updateJob(jobId, { progress: 92, stage: "Đang nén tệp ZIP..." });

    await new Promise<void>((resolve, reject) => {
      const output = fs.createWriteStream(zipPath);
      const archive = new ZipArchive({ zlib: { level: 5 } });

      output.on("close", () => resolve());
      archive.on("error", (err: Error) => reject(err));
      archive.pipe(output);

      for (const item of renderedPaths) {
        archive.file(item.path, { name: item.name });
      }
      // Include a UTF-8 captions & hashtags sheet inside the ZIP
      const summary = selectedClips
        .map(
          (c, idx) =>
            `=== CLIP ${idx + 1}: ${c.title} ===\nTiêu đề Shorts: ${c.youtubeShortTitle}\nHook: ${c.hookLine}\nCaption:\n${c.caption}\nHashtags: ${c.hashtags.join(" ")}\n`
        )
        .join("\n");
      archive.append(summary, { name: "captions_changemindset.txt" });

      void archive.finalize();
    });

    const stat = fs.statSync(zipPath);
    store.updateJob(jobId, {
      status: "done",
      progress: 100,
      stage: "Đã hoàn tất gói ZIP.",
      downloadUrl: `/media/exports/${zipFileName}`,
      fileSizeBytes: stat.size,
    });
  })().catch((err) => {
    const message = err instanceof Error ? err.message : "Xuất ZIP thất bại.";
    store.updateJob(jobId, {
      status: "error",
      stage: "Lỗi đóng gói ZIP.",
      error: message,
    });
  });

  res.status(202).json(job);
});

app.get("/api/jobs/:jobId", (req, res) => {
  const { jobId } = req.params;
  if (!isValidId(jobId)) {
    res.status(400).json({ error: "Mã tiến trình không hợp lệ." });
    return;
  }
  const job = store.getJob(jobId);
  if (!job) {
    res.status(404).json({ error: "Không tìm thấy tiến trình." });
    return;
  }
  res.json(job);
});

// Express error handler (handles Multer limits cleanly)
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    res.status(400).json({ error: "Tệp vượt quá dung lượng cho phép (tối đa 500MB)." });
    return;
  }
  res.status(400).json({ error: err.message || "Có lỗi xảy ra ở máy chủ." });
});

// Mount Vite in dev or serve built assets in production
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/media/")) {
        res.status(404).json({ error: "Not found" });
        return;
      }
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ChangeMindset AI Clip Studio server running on http://localhost:${PORT}`);
  });
}

void startServer();
