import fs from "node:fs";
import { GoogleGenAI } from "@google/genai";
import type {
  ClipCountOption,
  ClipDurationRange,
  GeneratedClip,
  SubtitleCue,
  TranscriptSegment,
} from "../shared/types.ts";
import type { AudioChunk } from "./ffmpeg.ts";
import { generateId } from "./store.ts";

let sharedAi: GoogleGenAI | null = null;
let sharedAudioAi: GoogleGenAI | null = null;

function requireApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error(
      "Chưa có GEMINI_API_KEY trên máy chủ. Hãy cấu hình khóa API trong Settings > Secrets của AI Studio hoặc file .env khi tự triển khai."
    );
  }
  return key;
}

function getAi(): GoogleGenAI {
  const apiKey = requireApiKey();
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return sharedAi;
}

function getAudioAi(): GoogleGenAI {
  const apiKey = requireApiKey();
  if (!sharedAudioAi) {
    sharedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return sharedAudioAi;
}

function mapGeminiError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (/403|PERMISSION_DENIED|API_KEY_INVALID|400/i.test(msg)) {
    return new Error(
      "Khóa Gemini API không hợp lệ hoặc chưa được kích hoạt. Vui lòng kiểm tra GEMINI_API_KEY trong Settings > Secrets."
    );
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return new Error(
      "Đã vượt giới hạn lượt gọi (quota) của Gemini API. Vui lòng chờ một lát hoặc nâng cấp gói API có thanh toán."
    );
  }
  return new Error(`Lỗi kết nối Gemini API: ${msg}`);
}

function splitChunkIntoSegments(
  text: string,
  chunkStart: number,
  chunkEnd: number
): TranscriptSegment[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  // Split by sentence punctuation while preserving natural Vietnamese phrasing
  const rawParts = clean
    .split(/(?<=[.!?…])\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 1);

  const sentences = rawParts.length > 0 ? rawParts : [clean];
  const totalChars = sentences.reduce((acc, s) => acc + s.length, 0) || 1;
  const duration = Math.max(1, chunkEnd - chunkStart);

  let cursor = chunkStart;
  return sentences.map((s, idx) => {
    const share = (s.length / totalChars) * duration;
    const segEnd = idx === sentences.length - 1 ? chunkEnd : Math.min(chunkEnd, cursor + share);
    const segment: TranscriptSegment = {
      start: Math.round(cursor * 10) / 10,
      end: Math.round(Math.max(cursor + 0.5, segEnd) * 10) / 10,
      text: s,
    };
    cursor = segEnd;
    return segment;
  });
}

export async function transcribeAudioChunks(
  chunks: AudioChunk[],
  onProgress?: (current: number, total: number) => void
): Promise<TranscriptSegment[]> {
  const audioAi = getAudioAi();
  const segments: TranscriptSegment[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    onProgress?.(i + 1, chunks.length);

    const base64Audio = fs.readFileSync(chunk.filePath).toString("base64");
    try {
      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: base64Audio,
            mime_type: "audio/mp3",
          },
          {
            type: "text",
            text: "Hãy chép lời chính xác đoạn âm thanh này (ưu tiên tiếng Việt có đầy đủ dấu câu và dấu tiếng Việt). Chỉ trả về nội dung lời thoại, không thêm lời bình luận.",
          },
        ],
        store: false,
      });

      const chunkText = interaction.output_text?.trim() ?? "";
      if (chunkText) {
        segments.push(...splitChunkIntoSegments(chunkText, chunk.start, chunk.end));
      }
    } catch (err) {
      throw mapGeminiError(err);
    }
  }

  return segments;
}

export function buildSubtitlesFromTranscript(
  segments: TranscriptSegment[],
  clipStart: number,
  clipEnd: number,
  highlightTerms: string[] = []
): SubtitleCue[] {
  const relevant = segments.filter((s) => s.end > clipStart && s.start < clipEnd);
  const cues: SubtitleCue[] = [];
  const lowerHighlights = highlightTerms
    .map((h) => h.toLowerCase().trim())
    .filter((h) => h.length > 2);

  for (const seg of relevant) {
    const clampedStart = Math.max(0, seg.start - clipStart);
    const clampedEnd = Math.min(clipEnd - clipStart, seg.end - clipStart);
    const segDur = Math.max(0.8, clampedEnd - clampedStart);

    // Split long sentences into readable short-form captions (~6-8 words per cue)
    const words = seg.text.trim().split(/\s+/).filter(Boolean);
    const chunkSize = 7;
    const pieces: string[] = [];
    for (let i = 0; i < words.length; i += chunkSize) {
      pieces.push(words.slice(i, i + chunkSize).join(" "));
    }

    const totalLen = pieces.reduce((acc, p) => acc + p.length, 0) || 1;
    let cursor = clampedStart;
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      const dur = (piece.length / totalLen) * segDur;
      const end = i === pieces.length - 1 ? clampedEnd : Math.min(clampedEnd, cursor + dur);
      const foundHighlights = piece
        .split(/\s+/)
        .map((w) => w.replace(/[.,!?;:"'()]/g, ""))
        .filter((w) => lowerHighlights.some((h) => h.includes(w.toLowerCase()) && w.length >= 3))
        .slice(0, 2);

      cues.push({
        id: generateId("cue"),
        start: Math.round(cursor * 100) / 100,
        end: Math.round(Math.max(cursor + 0.4, end) * 100) / 100,
        text: piece,
        highlightWords: foundHighlights,
      });
      cursor = end;
    }
  }

  return cues;
}

interface RawAiClip {
  title: string;
  youtubeShortTitle: string;
  hookLine: string;
  caption: string;
  hashtags: string[];
  reason: string;
  category: "Tâm lý" | "Tiền bạc" | "Xã hội" | "Kinh doanh" | "Tư duy";
  startTime: number;
  endTime: number;
  highlightKeywords: string[];
  scores: {
    overall: number;
    hook: number;
    retention: number;
    curiosity: number;
    emotionalImpact: number;
    shareability: number;
  };
}

function getDurationBounds(range: ClipDurationRange): { min: number; max: number } {
  if (range === "15-30") return { min: 15, max: 30 };
  if (range === "60-90") return { min: 60, max: 90 };
  return { min: 30, max: 60 };
}

function ensureChangeMindsetHashtag(tags: string[]): string[] {
  const cleaned = tags
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t.replace(/\s+/g, "")}`));

  const hasBrand = cleaned.some((t) => t.toLowerCase() === "#changemindset");
  const result = hasBrand ? cleaned : ["#Changemindset", ...cleaned];
  return Array.from(new Set(result)).slice(0, 7);
}

export async function analyzeTranscriptForViralClips(params: {
  projectName: string;
  segments: TranscriptSegment[];
  videoDuration: number;
  clipCountOption: ClipCountOption;
  durationRange: ClipDurationRange;
}): Promise<{ clips: GeneratedClip[]; note: string }> {
  const ai = getAi();
  const bounds = getDurationBounds(params.durationRange);
  const requestedCountText =
    params.clipCountOption === "auto"
      ? "từ 3 đến 6 phân đoạn tốt nhất dựa trên chất lượng nội dung"
      : `đúng ${params.clipCountOption} phân đoạn (hoặc tối đa số đoạn phù hợp nếu video ngắn hơn)`;

  const transcriptFormatted = params.segments
    .map((s) => `[${s.start.toFixed(1)}s - ${s.end.toFixed(1)}s] ${s.text}`)
    .join("\n");

  const effectiveDuration =
    params.videoDuration > 0
      ? params.videoDuration
      : (params.segments[params.segments.length - 1]?.end ?? 60);

  const systemInstruction = `Bạn là Giám đốc Nội dung Video Ngắn & Chiến lược gia AI của thương hiệu ChangeMindset (chủ đề: Tâm lý, Tiền bạc, Xã hội, Kinh doanh, Tư duy khác biệt).
Nhiệm vụ: Phân tích bản ghi lời thoại có timestamp và đề xuất ${requestedCountText} tiềm năng nhất cho TikTok / YouTube Shorts.

Quy tắc bắt buộc:
1. Thời lượng mỗi clip nằm trong khoảng ${bounds.min}–${bounds.max} giây (nếu video gốc ngắn hơn ${bounds.min} giây thì chọn toàn bộ nội dung có ý nghĩa).
2. Chọn điểm bắt đầu (startTime) và kết thúc (endTime) TỰ NHIÊN theo ranh giới câu, KHÔNG cắt giữa câu. Mọi timestamp phải nằm trong khoảng [0, ${effectiveDuration.toFixed(1)}].
3. Ưu tiên đoạn có hook mạnh trong 3 giây đầu, thông tin bất ngờ, góc nhìn khác biệt, tranh luận lành mạnh, truyền cảm hứng, giá trị kiến thức cao, dễ hiểu độc lập.
4. Chấm điểm 0–100 cho: overall, hook, retention, curiosity, emotionalImpact, shareability. Hãy đánh giá khách quan (thực tế, không mặc định 99).
5. Viết toàn bộ bằng tiếng Việt tự nhiên, sắc sảo, phong cách ChangeMindset (khơi gợi tò mò nhưng KHÔNG clickbait gây hiểu lầm).
6. Mỗi clip phải có:
   - title: tiêu đề ngắn gọn cho thẻ clip (tối đa 10 từ)
   - youtubeShortTitle: tiêu đề tối ưu YouTube Shorts
   - hookLine: câu hook ngắn hiển thị trên màn hình (tối đa 9 từ)
   - caption: caption hoàn chỉnh thu hút bình luận & chia sẻ
   - hashtags: 5–7 hashtag liên quan, LUÔN có "#Changemindset"
   - reason: lý do cụ thể AI chọn phân đoạn này
   - highlightKeywords: 3–6 từ khóa quan trọng xuất hiện trong lời thoại để highlight phụ đề.`;

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: systemInstruction,
      input: `Tên dự án: ${params.projectName}\nTổng thời lượng video: ${effectiveDuration.toFixed(1)} giây\n\nBản ghi lời thoại:\n${transcriptFormatted}`,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            analysisNote: {
              type: "string",
              description: "Tóm tắt ngắn gọn góc nhìn tổng thể của video.",
            },
            clips: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  youtubeShortTitle: { type: "string" },
                  hookLine: { type: "string" },
                  caption: { type: "string" },
                  hashtags: { type: "array", items: { type: "string" } },
                  reason: { type: "string" },
                  category: {
                    type: "string",
                    enum: ["Tâm lý", "Tiền bạc", "Xã hội", "Kinh doanh", "Tư duy"],
                  },
                  startTime: { type: "number" },
                  endTime: { type: "number" },
                  highlightKeywords: { type: "array", items: { type: "string" } },
                  scores: {
                    type: "object",
                    properties: {
                      overall: { type: "number" },
                      hook: { type: "number" },
                      retention: { type: "number" },
                      curiosity: { type: "number" },
                      emotionalImpact: { type: "number" },
                      shareability: { type: "number" },
                    },
                    required: [
                      "overall",
                      "hook",
                      "retention",
                      "curiosity",
                      "emotionalImpact",
                      "shareability",
                    ],
                  },
                },
                required: [
                  "title",
                  "youtubeShortTitle",
                  "hookLine",
                  "caption",
                  "hashtags",
                  "reason",
                  "category",
                  "startTime",
                  "endTime",
                  "highlightKeywords",
                  "scores",
                ],
              },
            },
          },
          required: ["analysisNote", "clips"],
        },
      },
    });

    const rawJson = interaction.output_text?.trim() ?? "{}";
    const parsed = JSON.parse(rawJson) as { analysisNote?: string; clips?: RawAiClip[] };
    const aiClips = Array.isArray(parsed.clips) ? parsed.clips : [];

    if (aiClips.length === 0) {
      throw new Error("AI không tìm thấy phân đoạn phù hợp từ bản ghi lời thoại.");
    }

    const normalized: GeneratedClip[] = aiClips.map((c) => {
      const start = Math.max(0, Math.min(effectiveDuration - 1, Number(c.startTime) || 0));
      const end = Math.max(start + 1, Math.min(effectiveDuration, Number(c.endTime) || effectiveDuration));
      const clampScore = (v: number) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

      return {
        id: generateId("clip"),
        title: c.title?.trim() || "Phân đoạn nổi bật",
        youtubeShortTitle: c.youtubeShortTitle?.trim() || c.title?.trim() || "Shorts ChangeMindset",
        hookLine: c.hookLine?.trim() || "Đừng bỏ qua góc nhìn này",
        caption: c.caption?.trim() || "",
        hashtags: ensureChangeMindsetHashtag(Array.isArray(c.hashtags) ? c.hashtags : []),
        reason: c.reason?.trim() || "",
        category: c.category || "Tư duy",
        startTime: Math.round(start * 10) / 10,
        endTime: Math.round(end * 10) / 10,
        scores: {
          overall: clampScore(c.scores?.overall),
          hook: clampScore(c.scores?.hook),
          retention: clampScore(c.scores?.retention),
          curiosity: clampScore(c.scores?.curiosity),
          emotionalImpact: clampScore(c.scores?.emotionalImpact),
          shareability: clampScore(c.scores?.shareability),
        },
        subtitles: buildSubtitlesFromTranscript(
          params.segments,
          start,
          end,
          Array.isArray(c.highlightKeywords) ? c.highlightKeywords : []
        ),
        selected: true,
        editor: {
          aspectRatio: "9:16",
          offsetX: 0,
          offsetY: 0,
          zoom: 1.0,
          volume: 100,
          showLogo: true,
          logoText: "ChangeMindset",
          logoPosition: "top-right",
          showTitle: true,
          overlayTitle: c.hookLine?.trim() || c.title?.trim() || "",
          titleColor: "#FFFFFF",
          showSubtitles: true,
          subtitleTemplate: "changemindset",
          subtitleFont: "Noto Sans",
          subtitleSize: 28,
          subtitleColor: "#FFFFFF",
          subtitleHighlightColor: "#8B5CF6",
          subtitlePositionY: 74,
          subtitleAnimation: "pop",
        },
        exportInfo: {
          status: "idle",
          progress: 0,
          resolution: "720p",
        },
      };
    });

    normalized.sort((a, b) => b.scores.overall - a.scores.overall);

    return {
      clips: normalized,
      note:
        parsed.analysisNote?.trim() ||
        "Hoàn tất phân tích nội dung. Các điểm số viral là dự đoán do AI ước lượng, không phải số liệu đảm bảo kết quả thực tế.",
    };
  } catch (err) {
    throw mapGeminiError(err);
  }
}

export async function regenerateClipCaption(params: {
  title: string;
  transcriptText: string;
  category: string;
}): Promise<{
  youtubeShortTitle: string;
  hookLine: string;
  caption: string;
  hashtags: string[];
}> {
  const ai = getAi();
  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction:
        "Bạn là chuyên gia sáng tạo nội dung ChangeMindset. Hãy viết lại bộ tiêu đề YouTube Shorts, câu hook màn hình (tối đa 9 từ), caption gợi suy nghĩ & bình luận (KHÔNG clickbait gây hiểu lầm) và 5–7 hashtag (LUÔN bao gồm #Changemindset). Toàn bộ bằng tiếng Việt.",
      input: `Chủ đề: ${params.category}\nTiêu đề clip: ${params.title}\nLời thoại đoạn clip:\n${params.transcriptText}`,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            youtubeShortTitle: { type: "string" },
            hookLine: { type: "string" },
            caption: { type: "string" },
            hashtags: { type: "array", items: { type: "string" } },
          },
          required: ["youtubeShortTitle", "hookLine", "caption", "hashtags"],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() ?? "{}") as {
      youtubeShortTitle?: string;
      hookLine?: string;
      caption?: string;
      hashtags?: string[];
    };

    return {
      youtubeShortTitle: parsed.youtubeShortTitle?.trim() || params.title,
      hookLine: parsed.hookLine?.trim() || params.title,
      caption: parsed.caption?.trim() || "",
      hashtags: ensureChangeMindsetHashtag(parsed.hashtags ?? []),
    };
  } catch (err) {
    throw mapGeminiError(err);
  }
}
