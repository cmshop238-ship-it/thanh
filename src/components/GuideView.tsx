import { CheckCircle2, Info, Server, Terminal, XCircle } from "lucide-react";
import type { StudioCapabilities } from "../../shared/types.ts";

interface GuideViewProps {
  capabilities: StudioCapabilities | null;
}

export function GuideView({ capabilities }: GuideViewProps) {
  const checks = [
    {
      label: "FFmpeg (cắt, chuyển 9:16, đốt phụ đề MP4)",
      ok: Boolean(capabilities?.ffmpegAvailable),
    },
    {
      label: "FFprobe (đọc độ phân giải, thời lượng, âm thanh)",
      ok: Boolean(capabilities?.ffprobeAvailable),
    },
    {
      label: "Gemini API phía máy chủ (GEMINI_API_KEY)",
      ok: Boolean(capabilities?.geminiConfigured),
    },
    {
      label: "yt-dlp (nhập trực tiếp luồng YouTube)",
      ok: Boolean(capabilities?.ytDlpAvailable),
    },
    {
      label: "Whisper local (chép lời miễn phí trên máy)",
      ok: Boolean(capabilities?.whisperAvailable),
    },
  ];

  return (
    <div className="max-w-4xl space-y-8">
      <div className="space-y-1.5">
        <h1 className="font-display text-2xl font-bold text-white tracking-tight">
          Hướng dẫn cài đặt, giới hạn miễn phí &amp; triển khai
        </h1>
        <p className="text-sm text-white/55">
          Minh bạch toàn bộ năng lực thực tế của máy chủ, chi phí sử dụng và cách tự triển khai kèm FFmpeg / Whisper local.
        </p>
      </div>

      {/* Live Capabilities Table */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D0F16] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center gap-2.5">
          <Server className="w-4 h-4 text-violet-400" />
          <h2 className="font-display text-sm font-semibold text-white">
            Trạng thái thành phần trên máy chủ hiện tại
          </h2>
        </div>
        <div className="divide-y divide-white/[0.06]">
          {checks.map((item) => (
            <div key={item.label} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
              <span className="text-white/80">{item.label}</span>
              <span
                className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${
                  item.ok ? "text-emerald-400" : "text-white/42"
                }`}
              >
                {item.ok ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Sẵn sàng
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" />
                    Chưa cài đặt
                  </>
                )}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Honest Cost & API Limits */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D0F16] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Info className="w-4 h-4 text-blue-400" />
          <h2 className="font-display text-base font-semibold text-white">
            Minh bạch về Gemini API &amp; tối ưu chi phí
          </h2>
        </div>
        <ul className="space-y-2.5 text-sm text-white/70 list-disc pl-5 leading-relaxed">
          <li>
            Khóa <code className="font-mono text-xs text-violet-300">GEMINI_API_KEY</code> chỉ được đọc ở phía máy chủ (<code className="font-mono text-xs">server.ts</code>), không bao giờ hiển thị trên trình duyệt. Trong AI Studio, hãy cấu hình biến này trong mục <strong>Settings &gt; Secrets</strong>.
          </li>
          <li>
            Gói miễn phí (Free Tier) của Gemini API có giới hạn số yêu cầu mỗi phút và mỗi ngày (RPM/RPD). Nếu gặp thông báo <code className="font-mono text-xs">429</code>, hãy chờ ít phút hoặc chuyển sang khóa có thanh toán.
          </li>
          <li>
            Không có dịch vụ cloud miễn phí vô hạn. Để xử lý video dài hoàn toàn không tốn phí API chép lời, bạn có thể cài <strong>Whisper</strong> cục bộ trên máy cá nhân hoặc VPS.
          </li>
          <li>
            Với liên kết YouTube: do hạn chế bản quyền và môi trường máy chủ chưa cài sẵn <code className="font-mono text-xs">yt-dlp</code>, website hỗ trợ kiểm tra thông tin video hợp lệ và hướng dẫn tải tệp MP4 video bạn sở hữu để cắt xuất an toàn.
          </li>
        </ul>
      </section>

      {/* Local Setup & Deployment */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#0D0F16] p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Terminal className="w-4 h-4 text-violet-400" />
          <h2 className="font-display text-base font-semibold text-white">
            Chạy cục bộ với FFmpeg + Whisper &amp; triển khai
          </h2>
        </div>

        <pre className="p-4 rounded-xl bg-[#07080D] border border-white/[0.07] text-xs font-mono text-white/80 overflow-x-auto leading-relaxed">
{`# 1. Cài FFmpeg & font tiếng Việt (Ubuntu/Debian)
sudo apt update && sudo apt install -y ffmpeg fonts-noto-core

# 2. (Tùy chọn) Cài yt-dlp & Whisper local miễn phí
pip install yt-dlp openai-whisper

# 3. Cài đặt dependencies & tạo file .env
npm install
cp .env.example .env
# Điền GEMINI_API_KEY của bạn vào .env

# 4. Chạy phát triển hoặc build production
npm run dev
npm run build && npm start`}
        </pre>

        <p className="text-xs text-white/55 leading-relaxed">
          Gợi ý triển khai tiết kiệm: Chạy frontend + backend Node.js bằng Docker trên Render Free (lưu ý sleep khi không dùng, ổ đĩa tạm thời), Railway Trial, Fly.io hoặc VPS Ubuntu giá rẻ (có ổ đĩa bền vững cho tệp MP4 và xử lý FFmpeg mượt mà hơn). Xem chi tiết đầy đủ trong tệp <code className="font-mono text-white/80">README.md</code> của dự án.
        </p>
      </section>
    </div>
  );
}
