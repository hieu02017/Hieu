# ThreadsFlow AI — AI Threads Content Automation Platform

Hệ thống quản trị và tự động hóa sáng tạo nội dung end-to-end cho nền tảng **Meta Threads** (Next.js 16 + TypeScript + Tailwind CSS + Drizzle ORM + PostgreSQL/Supabase).

## Tính năng chính
- **Overview & System Health:** Theo dõi trạng thái hạ tầng PostgreSQL, AI Provider Vault, Meta Threads OAuth và audit log thời gian thực.
- **AI Idea Generator (Module A):** Sinh ý tưởng 7 nhóm nội dung, đọc RSS xu hướng công khai, chống trùng lặp và chấm điểm 4 chiều (0–100).
- **AI Content Writer & Brand Voice (Module B):** Viết bài ngắn, bài dài và chuỗi Threads nhiều phần bằng ngôn ngữ tự nhiên, áp dụng Brand Voice, kiểm tra chất lượng tự động (500 ký tự/phần, lọc văn mẫu AI, phát hiện trùng lặp).
- **Content Strategy & Calendar (Module C):** Quản lý Content Pillars (mục tiêu vs thực tế), lịch nội dung tháng, cảnh báo lặp chủ đề và lập kế hoạch 7/30/90 ngày.
- **Meta Threads Publisher & Approval Workbench (Module D & E):** Tích hợp chính thức Meta Threads Graph API qua OAuth 2.0, quy trình kiểm duyệt (`Draft` → `Pending Approval` → `Approved` → `Scheduled` → `Published` / `Failed`) và Background Scheduler có giới hạn Auto-Publish.
- **Threads Analytics & AI Optimization (Module F):** Đồng bộ Threads Insights API thật (không giả lập số liệu) và gợi ý tối ưu bằng AI.

---

## Triển khai nhanh lên Vercel + Supabase PostgreSQL

### 1. Khởi tạo Database trên Supabase
1. Tạo project mới tại [supabase.com](https://supabase.com).
2. Vào **SQL Editor** → chạy toàn bộ nội dung file [`supabase/migrations/0001_initial_schema.sql`](./supabase/migrations/0001_initial_schema.sql) để tạo 11 bảng & index.
3. Lấy chuỗi kết nối PostgreSQL tại **Project Settings → Database → Connection string (Transaction/Session Pooler)**.

### 2. Deploy lên Vercel
1. Truy cập [vercel.com/new](https://vercel.com/new) và chọn repository này.
2. Thêm các biến môi trường sau trong **Environment Variables**:
   - `DATABASE_URL`: Chuỗi kết nối PostgreSQL từ Supabase.
   - `APP_ENCRYPTION_KEY`: Chuỗi 64 ký tự hex (tạo bằng `openssl rand -hex 32`) để mã hóa AES-256-GCM cho API keys & OAuth tokens.
   - `NEXT_PUBLIC_APP_URL`: URL Vercel sau khi deploy (VD: `https://threadsflow-ai.vercel.app`).
   - `META_THREADS_REDIRECT_URI`: `https://<your-vercel-domain>/api/auth/threads/callback`
3. Bấm **Deploy**.

### 3. Chạy local (Development)
```bash
cp .env.example .env.local
# Điền APP_ENCRYPTION_KEY (openssl rand -hex 32) vào .env.local
docker compose up -d
docker exec -i threadsflow-postgres psql -U threadsflow -d threadsflow < supabase/migrations/0001_initial_schema.sql
npm install
npm run dev
```
