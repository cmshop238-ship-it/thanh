# ChangeMindset AI Clip Studio

Website SaaS full-stack tự động biến video dài thành loạt video ngắn **9:16** (TikTok, YouTube Shorts, Reels) với phân tích AI, phụ đề tiếng Việt có dấu, trình chỉnh sửa trực quan và xuất MP4 bằng **FFmpeg**.

## Cấu trúc thư mục

```text
├── shared/
│   └── types.ts              # Kiểu dữ liệu dùng chung giữa frontend & backend
├── server/
│   ├── store.ts              # Lưu trữ dự án JSON cục bộ & quản lý tiến trình xuất
│   ├── ffmpeg.ts             # Wrapper FFmpeg/FFprobe (trích âm thanh, ASS phụ đề, xuất MP4)
│   └── gemini.ts             # Kết nối Gemini API (chép lời, phân tích viral, caption)
├── server.ts                 # Backend Express + Vite middleware + API routes + ZIP export
├── src/
│   ├── api/client.ts         # API client phía frontend (có XHR upload progress thật)
│   ├── utils/format.ts       # Hàm định dạng thời gian, dung lượng, 5 mẫu phụ đề
│   ├── components/
│   │   ├── BrandLogo.tsx
│   │   ├── Sidebar.tsx
│   │   ├── WorkflowStepper.tsx
│   │   ├── DashboardView.tsx
│   │   ├── NewProjectView.tsx
│   │   ├── ClipsAnalyzerView.tsx
│   │   ├── VideoEditorView.tsx
│   │   ├── ExportView.tsx
│   │   └── GuideView.tsx
│   ├── App.tsx
│   ├── index.css
│   └── main.tsx
├── storage/                  # Tự tạo khi chạy (uploads, thumbs, exports, projects.json)
└── .env.example
```

## Tính năng chính

1. **Bảng điều khiển**: Dán link YouTube, kéo thả video MP4/MOV/WebM (tối đa 500MB), danh sách dự án gần đây và thống kê tổng số video, Shorts, clip đã xuất, thời gian tiết kiệm ước tính.
2. **Phân tích AI Viral**: Dùng `gemini-3.5-transcribe` để chép lời từng đoạn âm thanh có timestamp thật, sau đó dùng `gemini-helium` chọn phân đoạn tự nhiên (không cắt giữa câu), chấm điểm 0–100 cho Hook, Retention, Curiosity, Emotional Impact, Shareability (ghi rõ là dự đoán AI).
3. **Trình chỉnh sửa video**: Chơi/tạm dừng, kéo điểm cắt bắt đầu/kết thúc, đồng bộ lại phụ đề, chuyển tỷ lệ `9:16` / `16:9` / `1:1`, chỉnh zoom, vị trí X/Y, âm lượng, logo và tiêu đề màn hình.
4. **Phụ đề tiếng Việt**: 5 mẫu (`ChangeMindset Style`, `Viral Bold`, `Minimal`, `Podcast`, `Karaoke`), chỉnh font, kích thước, màu chữ, màu từ khóa nhấn, vị trí Y, hiệu ứng và chỉnh sửa từng câu phụ đề. Đốt cứng vào MP4 qua FFmpeg `libass`.
5. **AI Caption Generator**: Tự động tạo tiêu đề YouTube Shorts, câu hook, caption gợi bình luận (không clickbait gây hiểu lầm) và 5–7 hashtag luôn bao gồm `#Changemindset`. Có nút sao chép từng mục và nút tạo lại bằng AI.
6. **Xuất video thực tế**: Xuất từng clip MP4 (`720p` hoặc `1080p` nếu video gốc đủ độ phân giải) và xuất hàng loạt thành **ZIP** (kèm tệp `captions_changemindset.txt`) với tiến trình FFmpeg thật.

## Cài đặt & chạy thử cục bộ

### 1. Cài công cụ hệ thống (FFmpeg + font tiếng Việt)

Trên Ubuntu/Debian:
```bash
sudo apt update && sudo apt install -y ffmpeg fonts-noto-core
```

Trên macOS:
```bash
brew install ffmpeg
```

*(Tùy chọn để tải trực tiếp YouTube hoặc chép lời local miễn phí)*:
```bash
pip install yt-dlp openai-whisper
```

### 2. Cài đặt thư viện & biến môi trường

```bash
npm install
cp .env.example .env
```

Mở `.env` và điền `GEMINI_API_KEY` (lấy tại Google AI Studio). Khóa API **chỉ nằm trên máy chủ** và không bao giờ lộ ra trình duyệt.

### 3. Chạy ứng dụng

```bash
# Môi trường phát triển (cổng 3000)
npm run dev

# Build và chạy production
npm run build
npm start
```

## Lưu ý về giới hạn & chi phí

- **Gemini API Free Tier**: Có giới hạn lượt gọi theo phút và ngày (RPM/RPD). Nếu gặp lỗi `429`, hãy chờ hoặc nâng cấp gói thanh toán.
- **Bản quyền YouTube**: Chỉ xử lý video bạn sở hữu hoặc được phép sử dụng. Nếu môi trường không cài sẵn `yt-dlp`, hãy dùng phương án tải tệp MP4 hoặc dán lời thoại.
- **Triển khai tiết kiệm**:
  - Frontend + Backend Node.js có thể triển khai bằng Docker (có sẵn `ffmpeg`) trên **Render**, **Railway**, **Fly.io** hoặc một VPS Ubuntu cơ bản để giữ dung lượng đĩa bền vững và xử lý FFmpeg ổn định.
  - Không có dịch vụ cloud miễn phí vô hạn; các gói miễn phí thường có giới hạn RAM, thời gian chạy CPU và tự ngủ khi không hoạt động.
