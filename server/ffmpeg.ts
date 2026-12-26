import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import type {
  ClipEditorSettings,
  ExportResolution,
  StudioCapabilities,
  SubtitleCue,
  SubtitleTemplateId,
  VideoMetadata,
} from "../shared/types.ts";
import { EXPORTS_DIR, TMP_DIR, ensureStorageDirs, generateId } from "./store.ts";

function runBinary(
  cmd: string,
  args: string[],
  options?: { cwd?: string; timeoutMs?: number }
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const proc = spawn(cmd, args, {
      cwd: options?.cwd,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let killed = false;

    const timer = options?.timeoutMs
      ? setTimeout(() => {
          killed = true;
          proc.kill("SIGKILL");
        }, options.timeoutMs)
      : undefined;

    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });

    proc.on("error", () => {
      if (timer) clearTimeout(timer);
      resolve({ stdout, stderr, code: -1 });
    });

    proc.on("close", (code) => {
      if (timer) clearTimeout(timer);
      resolve({ stdout, stderr, code: killed ? -2 : (code ?? -1) });
    });
  });
}

let cachedCaps: Omit<StudioCapabilities, "geminiConfigured"> | null = null;

export async function detectCapabilities(): Promise<StudioCapabilities> {
  if (!cachedCaps) {
    const [ffmpegRes, ffprobeRes, ytDlpRes, whisperRes, fontsRes] = await Promise.all([
      runBinary("which", ["ffmpeg"], { timeoutMs: 3000 }),
      runBinary("which", ["ffprobe"], { timeoutMs: 3000 }),
      runBinary("which", ["yt-dlp"], { timeoutMs: 3000 }),
      runBinary("which", ["whisper"], { timeoutMs: 3000 }),
      runBinary("fc-list", [":", "family"], { timeoutMs: 4000 }),
    ]);

    const fontsSet = new Set<string>();
    if (fontsRes.code === 0) {
      for (const line of fontsRes.stdout.split("\n")) {
        const clean = line.split(",")[0]?.trim();
        if (clean) fontsSet.add(clean);
      }
    }

    const preferredFonts = ["Noto Sans", "JetBrains Mono", "Liberation Sans", "DejaVu Sans"];
    const fontsAvailable = preferredFonts.filter((f) => fontsSet.has(f));
    if (fontsAvailable.length === 0) {
      fontsAvailable.push("Noto Sans");
    }

    cachedCaps = {
      ffmpegAvailable: ffmpegRes.code === 0,
      ffprobeAvailable: ffprobeRes.code === 0,
      ytDlpAvailable: ytDlpRes.code === 0,
      whisperAvailable: whisperRes.code === 0,
      fontsAvailable,
      maxUploadBytes: 500 * 1024 * 1024,
    };
  }

  return {
    ...cachedCaps,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 5),
  };
}

export async function probeVideo(filePath: string, mimeType = "video/mp4"): Promise<VideoMetadata> {
  const stats = fs.statSync(filePath);
  const res = await runBinary(
    "ffprobe",
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ],
    { timeoutMs: 15000 }
  );

  if (res.code !== 0) {
    throw new Error("Không thể đọc thông số video. Vui lòng kiểm tra lại định dạng MP4/MOV/WebM.");
  }

  const parsed = JSON.parse(res.stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
    }>;
  };

  const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
  const audioStream = parsed.streams?.find((s) => s.codec_type === "audio");
  const duration = Math.max(0, Number.parseFloat(parsed.format?.duration ?? "0") || 0);

  let fps = 30;
  if (videoStream?.r_frame_rate) {
    const [numStr, denStr] = videoStream.r_frame_rate.split("/");
    const num = Number.parseFloat(numStr ?? "30");
    const den = Number.parseFloat(denStr ?? "1");
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
      fps = Math.round((num / den) * 100) / 100;
    }
  }

  return {
    duration,
    width: videoStream?.width ?? 1280,
    height: videoStream?.height ?? 720,
    fps: fps > 0 && fps <= 120 ? fps : 30,
    hasAudio: Boolean(audioStream),
    fileSizeBytes: stats.size,
    mimeType,
  };
}

export async function generateThumbnail(
  videoPath: string,
  outputPath: string,
  durationSeconds: number
): Promise<boolean> {
  const seekAt = Math.min(Math.max(1, durationSeconds * 0.12), Math.max(0.5, durationSeconds - 0.5));
  const res = await runBinary(
    "ffmpeg",
    [
      "-y",
      "-ss",
      seekAt.toFixed(2),
      "-i",
      videoPath,
      "-vframes",
      "1",
      "-vf",
      "scale=640:-2",
      "-q:v",
      "3",
      outputPath,
    ],
    { timeoutMs: 20000 }
  );
  return res.code === 0 && fs.existsSync(outputPath);
}

export interface AudioChunk {
  index: number;
  start: number;
  end: number;
  filePath: string;
}

export async function extractAudioChunks(
  videoPath: string,
  durationSeconds: number,
  chunkDurationSeconds = 60,
  maxChunks = 10
): Promise<{ chunks: AudioChunk[]; cleanupDir: string }> {
  ensureStorageDirs();
  const cleanupDir = path.join(TMP_DIR, generateId("audio"));
  fs.mkdirSync(cleanupDir, { recursive: true });

  const totalChunks = Math.min(maxChunks, Math.max(1, Math.ceil(durationSeconds / chunkDurationSeconds)));
  const chunks: AudioChunk[] = [];

  for (let i = 0; i < totalChunks; i++) {
    const start = i * chunkDurationSeconds;
    const end = Math.min(durationSeconds, start + chunkDurationSeconds);
    const length = Math.max(1, end - start);
    const outPath = path.join(cleanupDir, `chunk_${i}.mp3`);

    const res = await runBinary(
      "ffmpeg",
      [
        "-y",
        "-ss",
        start.toFixed(2),
        "-t",
        length.toFixed(2),
        "-i",
        videoPath,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        "32k",
        outPath,
      ],
      { timeoutMs: 60000 }
    );

    if (res.code === 0 && fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
      chunks.push({ index: i, start, end, filePath: outPath });
    }
  }

  return { chunks, cleanupDir };
}

export function safeRemoveDir(dirPath: string): void {
  try {
    if (fs.existsSync(dirPath)) {
      fs.rmSync(dirPath, { recursive: true, force: true });
    }
  } catch {
    // Ignore cleanup errors
  }
}

function hexToAssColor(hex: string, alpha = "00"): string {
  const cleaned = hex.replace("#", "").trim();
  if (cleaned.length !== 6) {
    return `&H${alpha}FFFFFF`;
  }
  const r = cleaned.slice(0, 2).toUpperCase();
  const g = cleaned.slice(2, 4).toUpperCase();
  const b = cleaned.slice(4, 6).toUpperCase();
  return `&H${alpha}${b}${g}${r}`;
}

function formatAssTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

function resolveFfmpegFont(fontName: string): string {
  // Match guaranteed installed Vietnamese-capable fonts inside the Linux runtime
  if (fontName === "JetBrains Mono") return "JetBrains Mono";
  return "Noto Sans";
}

function getTemplateAssStyle(template: SubtitleTemplateId): {
  bold: number;
  borderStyle: number;
  outline: number;
  shadow: number;
  backAlpha: string;
  backHex: string;
} {
  switch (template) {
    case "viral-bold":
      return { bold: -1, borderStyle: 1, outline: 4, shadow: 1, backAlpha: "80", backHex: "#000000" };
    case "minimal":
      return { bold: 0, borderStyle: 1, outline: 1.5, shadow: 1.5, backAlpha: "90", backHex: "#000000" };
    case "podcast":
      return { bold: -1, borderStyle: 3, outline: 8, shadow: 0, backAlpha: "40", backHex: "#0B0D14" };
    case "karaoke":
      return { bold: -1, borderStyle: 1, outline: 3.5, shadow: 1, backAlpha: "70", backHex: "#000000" };
    case "changemindset":
    default:
      return { bold: -1, borderStyle: 3, outline: 6, shadow: 0, backAlpha: "35", backHex: "#0D1020" };
  }
}

export function buildAssSubtitles(
  cues: SubtitleCue[],
  editor: ClipEditorSettings,
  width: number,
  height: number
): string {
  const font = resolveFfmpegFont(editor.subtitleFont);
  const scaleFactor = height / 640;
  const fontSize = Math.round(Math.max(20, editor.subtitleSize * scaleFactor * 0.92));
  const primaryColor = hexToAssColor(editor.subtitleColor, "00");
  const highlightColor = hexToAssColor(editor.subtitleHighlightColor, "00");
  const styleCfg = getTemplateAssStyle(editor.subtitleTemplate);
  const backColor = hexToAssColor(styleCfg.backHex, styleCfg.backAlpha);
  const outlineColor =
    styleCfg.borderStyle === 3 ? backColor : hexToAssColor("#050608", "10");

  // Alignment 5 = middle center, placed explicitly via \pos(x, y)
  const posX = Math.round(width / 2);
  const posY = Math.round((Math.min(90, Math.max(15, editor.subtitlePositionY)) / 100) * height);

  const lines: string[] = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${font},${fontSize},${primaryColor},${highlightColor},${outlineColor},${backColor},${styleCfg.bold},0,0,0,100,100,0,0,${styleCfg.borderStyle},${styleCfg.outline},${styleCfg.shadow},5,48,48,40,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  for (const cue of cues) {
    if (!cue.text.trim()) continue;
    const start = formatAssTime(cue.start);
    const end = formatAssTime(Math.max(cue.start + 0.3, cue.end));
    const highlightSet = new Set(
      (cue.highlightWords ?? []).map((w) => w.toLowerCase().replace(/[.,!?;:"'()]/g, ""))
    );

    const animPrefix =
      editor.subtitleAnimation === "fade"
        ? "\\fad(160,120)"
        : editor.subtitleAnimation === "pop"
          ? "\\t(0,110,\\fscx108\\fscy108)\\t(110,220,\\fscx100\\fscy100)"
          : editor.subtitleAnimation === "slide"
            ? `\\move(${posX},${posY + 24},${posX},${posY},0,180)`
            : "";

    const posTag = editor.subtitleAnimation === "slide" ? "" : `\\pos(${posX},${posY})`;
    const words = cue.text.trim().split(/\s+/);
    const durationCs = Math.max(20, Math.round((Math.max(0.3, cue.end - cue.start) * 100) / Math.max(1, words.length)));

    const formattedWords = words.map((rawWord) => {
      const normalized = rawWord.toLowerCase().replace(/[.,!?;:"'()]/g, "");
      const escaped = escapeAssText(rawWord);
      if (editor.subtitleTemplate === "karaoke") {
        return `{\\k${durationCs}}${escaped}`;
      }
      if (highlightSet.has(normalized)) {
        return `{\\c${highlightColor}}${escaped}{\\c${primaryColor}}`;
      }
      return escaped;
    });

    const dialogueText = `{${posTag}${animPrefix}}${formattedWords.join(" ")}`;
    lines.push(`Dialogue: 0,${start},${end},Default,,0,0,0,,${dialogueText}`);
  }

  return lines.join("\n");
}

function getOutputDimensions(
  aspectRatio: ClipEditorSettings["aspectRatio"],
  resolution: ExportResolution,
  sourceWidth: number,
  sourceHeight: number
): { width: number; height: number } {
  const high = resolution === "1080p";
  if (aspectRatio === "9:16") {
    return high ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  if (aspectRatio === "1:1") {
    const dim = high ? Math.min(1080, Math.max(720, Math.min(sourceWidth, sourceHeight))) : 720;
    const even = dim % 2 === 0 ? dim : dim - 1;
    return { width: even, height: even };
  }
  // 16:9
  return high ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

function parseFfmpegTimeToSeconds(line: string): number | null {
  const match = line.match(/time=(\d{2}):(\d{2}):(\d{2}\.\d{1,3})/);
  if (!match) return null;
  const hrs = Number.parseInt(match[1], 10);
  const mins = Number.parseInt(match[2], 10);
  const secs = Number.parseFloat(match[3]);
  return hrs * 3600 + mins * 60 + secs;
}

export interface RenderClipOptions {
  sourceVideoPath: string;
  sourceMeta: VideoMetadata;
  startTime: number;
  endTime: number;
  editor: ClipEditorSettings;
  subtitles: SubtitleCue[];
  resolution: ExportResolution;
  outputFileName: string;
  onProgress: (percent: number, stage: string) => void;
}

export async function renderClipToMp4(opts: RenderClipOptions): Promise<{
  outputPath: string;
  fileSizeBytes: number;
}> {
  ensureStorageDirs();
  const workDir = path.join(TMP_DIR, generateId("render"));
  fs.mkdirSync(workDir, { recursive: true });

  const duration = Math.max(1, opts.endTime - opts.startTime);
  const { width, height } = getOutputDimensions(
    opts.editor.aspectRatio,
    opts.resolution,
    opts.sourceMeta.width,
    opts.sourceMeta.height
  );

  const zoom = Math.min(1.8, Math.max(1.0, opts.editor.zoom || 1));
  const scaledW = Math.round(width * zoom);
  const scaledH = Math.round(height * zoom);

  // Offset maps -100..100 across available overflow after cover scaling
  const xRatio = Math.min(1, Math.max(0, 0.5 + (opts.editor.offsetX || 0) / 200));
  const yRatio = Math.min(1, Math.max(0, 0.5 + (opts.editor.offsetY || 0) / 200));

  const filters: string[] = [
    `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase`,
    `crop=${width}:${height}:(iw-${width})*${xRatio.toFixed(3)}:(ih-${height})*${yRatio.toFixed(3)}`,
    "setsar=1",
  ];

  // Subtitle file in isolated temp workDir (safe ASCII filename)
  if (opts.editor.showSubtitles && opts.subtitles.length > 0) {
    const assContent = buildAssSubtitles(opts.subtitles, opts.editor, width, height);
    fs.writeFileSync(path.join(workDir, "subs.ass"), assContent, "utf8");
    filters.push("ass=subs.ass");
  }

  // Logo overlay via textfile (100% safe against Vietnamese chars & special characters)
  if (opts.editor.showLogo && opts.editor.logoText.trim()) {
    fs.writeFileSync(path.join(workDir, "logo.txt"), opts.editor.logoText.trim(), "utf8");
    const fontSize = Math.round(height * 0.024);
    const pad = Math.round(width * 0.045);
    const logoX =
      opts.editor.logoPosition === "top-left" ? `${pad}` : `w-tw-${pad}`;
    const logoY =
      opts.editor.logoPosition === "bottom-right" ? `h-th-${pad}` : `${pad}`;
    filters.push(
      `drawtext=textfile=logo.txt:font=Noto Sans:fontsize=${fontSize}:fontcolor=white@0.92:box=1:boxcolor=black@0.48:boxborderw=10:x=${logoX}:y=${logoY}`
    );
  }

  // Top title overlay via textfile
  if (opts.editor.showTitle && opts.editor.overlayTitle.trim()) {
    const wrappedTitle = wrapTextLines(opts.editor.overlayTitle.trim(), 28);
    fs.writeFileSync(path.join(workDir, "title.txt"), wrappedTitle, "utf8");
    const titleSize = Math.round(width * 0.056);
    const titleY = Math.round(height * 0.11);
    const cleanHex = opts.editor.titleColor.replace("#", "").trim();
    const safeColor = /^[0-9a-fA-F]{6}$/.test(cleanHex) ? `0x${cleanHex}` : "white";
    filters.push(
      `drawtext=textfile=title.txt:font=Noto Sans:fontsize=${titleSize}:fontcolor=${safeColor}:borderw=3:bordercolor=black@0.85:line_spacing=8:x=(w-text_w)/2:y=${titleY}`
    );
  }

  const outputPath = path.join(EXPORTS_DIR, opts.outputFileName);
  const volumeFactor = Math.min(2, Math.max(0, (opts.editor.volume ?? 100) / 100));

  const args: string[] = [
    "-y",
    "-ss",
    opts.startTime.toFixed(2),
    "-t",
    duration.toFixed(2),
    "-i",
    opts.sourceVideoPath,
    "-vf",
    filters.join(","),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    opts.resolution === "1080p" ? "21" : "23",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
  ];

  if (opts.sourceMeta.hasAudio) {
    args.push("-af", `volume=${volumeFactor.toFixed(2)}`, "-c:a", "aac", "-b:a", "128k");
  } else {
    args.push("-an");
  }

  args.push(outputPath);

  opts.onProgress(5, "Đang khởi tạo FFmpeg...");

  await new Promise<void>((resolve, reject) => {
    const proc = spawn("ffmpeg", args, {
      cwd: workDir,
      shell: false,
      stdio: ["ignore", "ignore", "pipe"],
    });

    let stderrTail = "";

    proc.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderrTail = (stderrTail + text).slice(-2000);
      const t = parseFfmpegTimeToSeconds(text);
      if (t !== null && duration > 0) {
        const pct = Math.min(97, Math.max(5, Math.round((t / duration) * 95)));
        opts.onProgress(pct, `Đang xuất khung hình (${pct}%)...`);
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`Không thể chạy FFmpeg: ${err.message}`));
    });

    proc.on("close", (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        opts.onProgress(100, "Hoàn tất xuất video MP4.");
        resolve();
      } else {
        reject(new Error(`FFmpeg xuất video thất bại (mã ${code}). ${stderrTail.split("\n").slice(-3).join(" ")}`));
      }
    });
  }).finally(() => {
    safeRemoveDir(workDir);
  });

  const stat = fs.statSync(outputPath);
  return {
    outputPath,
    fileSizeBytes: stat.size,
  };
}

function wrapTextLines(input: string, maxChars: number): string {
  const words = input.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = w;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3).join("\n");
}
