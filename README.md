# EduMind AI — Hệ thống Trợ lý Học tập Thông minh & Tự nghiên cứu

**EduMind AI** là nền tảng hỗ trợ học tập và ôn thi thông minh dành cho sinh viên, chạy **100% AI cục bộ (Local LLM với Ollama `qwen2.5:3b`)** kết hợp **PostgreSQL**, **React + Tailwind CSS** và **Python AI Service (RAG + Fine-tuned Extractive QA)**.

---

## 1. Tính năng nổi bật

### Dành cho Sinh viên (`student`)
- **Xác thực & Hồ sơ cá nhân**: Đăng ký, đăng nhập (JWT), chặn tài khoản bị khóa (`locked`), cập nhật hồ sơ, tải ảnh đại diện (Avatar), đổi mật khẩu, và luồng **Quên mật khẩu / Đặt lại mật khẩu** (mã xác nhận hiệu lực 15 phút).
- **Quản lý Môn học & Giáo trình**: Thêm/sửa/xóa/tìm kiếm môn học; tải lên giáo trình đa định dạng (`.pdf`, `.docx`, `.pptx` PowerPoint từng slide, `.txt`, `.md`, `.csv`, `.json` — tối đa 100MB) và tự động trích xuất văn bản.
- **Trợ lý AI theo ngữ cảnh tài liệu (Streaming SSE thời gian thực)**:
  - **Hỏi đáp (AI Chat)** lưu lịch sử theo từng tài liệu.
  - **Tóm tắt tài liệu** tự động & lưu lịch sử các bản tóm tắt cũ.
  - **Tạo & Làm bài Trắc nghiệm (Quiz)**: Chọn 5 / 10 / 20 câu, chọn ngôn ngữ **Tiếng Việt** hoặc **Tiếng Anh**, chống trùng lặp câu hỏi, tạo thêm 5 câu mới, chấm điểm & giải thích chi tiết.
  - **Tự luận AI & Thẻ Flashcard**: Tự động sinh và lưu bộ Flashcard vào PostgreSQL.
- **Giải bài tập & Giải thích kiến thức AI**:
  - Hỗ trợ **dán ảnh trực tiếp (`Ctrl + V`)**, kéo thả hoặc chọn ảnh đề bài → tự động nhận diện chữ (**OCR `tesseract.js` Tiếng Việt & Anh** ngay trên trình duyệt) và giải từng bước theo thời gian thực.
  - Tự động lưu lịch sử bài đã giải.
- **Lộ trình học tập (Study Planner) & Pomodoro**:
  - Tạo danh sách nhiệm vụ thủ công hoặc nhờ AI sinh lộ trình kèm Deadline, đánh dấu tiến độ, tự động nhắc deadline vào **Chuông thông báo**.
  - Widget đồng hồ tập trung **Pomodoro** (25 phút học / 5 phút nghỉ).
- **Ghi chú cá nhân (Notes) & Xuất tài liệu**: Quản lý ghi chú gắn theo môn học, hỗ trợ **Xuất Markdown (`.md`)** và **Xuất PDF** cho Tóm tắt, Ghi chú và Bộ đề Quiz.
- **Thư viện Cộng đồng (Chia sẻ Tài liệu & Đề thi các năm)**: Chia sẻ tài liệu học tập, slide, đề thi theo từng năm học; tìm kiếm, tải về, tóm tắt nhanh bằng AI hoặc **Lưu trực tiếp vào môn học cá nhân** để luyện Quiz.
- **Dashboard Thống kê tiến độ**: Theo dõi số môn học, tài liệu, ghi chú, hoạt động 7 ngày gần nhất và lịch sử điểm Quiz.

### Dành cho Quản trị viên (`admin` — `/admin`)
- **Phân quyền RBAC & Chống spam API**: Middleware `requireAdmin` bảo vệ `/api/admin/*` và `express-rate-limit` giới hạn chống brute-force đăng nhập (15 lượt/phút) & chống spam AI (10 lượt/phút).
- **Thống kê hệ thống & Trạng thái AI**: KPI tổng quan, dung lượng lưu trữ, biểu đồ 7 ngày, trạng thái kết nối thực tế PostgreSQL / Ollama / Python AI Service và **bảng đánh giá mô hình Extractive QA (Fine-tune)** (`Loss`, `Exact Match`, `Token F1`).
- **Quản lý Người dùng**: Tìm kiếm, lọc trạng thái, đổi vai trò (`student` / `admin`), khóa/mở khóa tài khoản, cấp mã đặt lại mật khẩu 15 phút.
- **Quản lý Môn học & Tài liệu toàn hệ thống**: Giám sát và xóa nội dung không hợp lệ (xóa cả DB và file vật lý).
- **Duyệt Tài liệu Cộng đồng**: **Xem trước trực tiếp file PDF / văn bản trích xuất** trước khi bấm **Duyệt** hoặc **Từ chối (kèm lý do)** — tự động gửi thông báo về chuông của sinh viên.
- **Quản lý Thông báo & Nhật ký quản trị (Audit Logs)**: Phát thông báo tới toàn bộ sinh viên; ghi nhận tự động mọi thao tác của Admin và hỗ trợ **Xuất báo cáo CSV**.

---

## 2. Cấu trúc thư mục

```text
StudyAI/
├── backend/          # Node.js + Express + PostgreSQL REST API & SSE Streaming
├── frontend/         # React 18 + Vite + Tailwind CSS + Tesseract.js OCR
├── ai_service/       # (Tùy chọn) Python FastAPI RAG, OCR PDF scan & Fine-tune Extractive QA
├── scripts/          # Script dev.js chạy đồng thời Backend & Frontend trên 1 lệnh
├── package.json      # Workspace scripts (npm run dev, build, seed)
└── README.md
```

---

## 3. Yêu cầu môi trường

Trước khi cài đặt, cần chuẩn bị sẵn trên máy:
1. **Node.js** `>= 18.x` (khuyên dùng Node 20 LTS)
2. **PostgreSQL** `>= 14` (kèm pgAdmin 4 hoặc `psql`)
3. **Ollama** (chạy AI cục bộ):
   - Tải tại: https://ollama.com/download
   - Tải model ngôn ngữ chính:
     ```bash
     ollama pull qwen2.5:3b
     ```
4. *(Tùy chọn)* **Python 3.11+** nếu muốn chạy thêm `ai_service` (RAG embeddings & Extractive QA checkpoint).

---

## 4. Hướng dẫn cài đặt chi tiết

### Bước 1: Clone repository
```bash
git clone https://github.com/quangtrong72/DACS4_EduMind-AI.git
cd DACS4_EduMind-AI
```

### Bước 2: Tạo Database PostgreSQL
Mở **pgAdmin 4** hoặc `psql` và tạo 1 database trống tên `studyai_db`:
```sql
CREATE DATABASE studyai_db;
```
> **Lưu ý:** Không cần chạy file SQL thủ công — khi Backend khởi động lần đầu, [initDb.js](backend/config/initDb.js) sẽ tự động tạo toàn bộ 17 bảng dữ liệu và tài khoản Admin mặc định.

### Bước 3: Cấu hình biến môi trường (`.env`)
1. **Backend**: Tạo file `backend/.env` từ `backend/.env.example`:
   ```bash
   cp backend/.env.example backend/.env
   ```
   Mở `backend/.env` và điền đúng mật khẩu PostgreSQL (`DB_PASSWORD`) của máy bạn:
   ```env
   PORT=5000
   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=mat_khau_postgres_cua_ban
   DB_NAME=studyai_db

   JWT_SECRET=chuoi_bi_mat_bat_ky_dai_hon_32_ky_tu
   JWT_EXPIRES_IN=7d

   DEFAULT_ADMIN_EMAIL=admin@edumind.vn
   DEFAULT_ADMIN_PASSWORD=Admin@123

   OLLAMA_URL=http://localhost:11434
   OLLAMA_MODEL=qwen2.5:3b
   OLLAMA_TIMEOUT_MS=300000
   ```
2. **Frontend**: Tạo file `frontend/.env` từ `frontend/.env.example`:
   ```env
   VITE_API_BASE_URL=http://localhost:5000/api
   ```

### Bước 4: Cài đặt thư viện (Dependencies)
```bash
# Cài thư viện Backend
cd backend
npm install

# Cài thư viện Frontend
cd ../frontend
npm install
cd ..
```

---

## 5. Cách chạy dự án

### Cách nhanh nhất (Khuyên dùng — chạy cả Backend & Frontend trong 1 lệnh)
Đảm bảo **PostgreSQL** và **Ollama** (`ollama serve`) đang chạy, sau đó tại thư mục gốc chạy:
```bash
npm run dev
```
Sau khi chạy thành công:
- **Frontend (Giao diện web)**: `http://localhost:5173`
- **Backend API**: `http://localhost:5000/api`
- **Kiểm tra trạng thái AI**: `http://localhost:5000/api/health/ai`

### Chạy riêng từng phần (nếu muốn mở 2 terminal)
```bash
# Terminal 1 - Backend
npm run server

# Terminal 2 - Frontend
npm run client
```

### Nạp dữ liệu mẫu để demo (Tùy chọn)
```bash
npm run seed
```

### Chạy Python AI Service (Tùy chọn — cho RAG & Extractive QA)
```bash
cd ai_service
python -m venv .venv
# Windows:
.\.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

---

## 6. Tài khoản đăng nhập mặc định

Khi Backend chạy lần đầu, hệ thống tự động khởi tạo tài khoản Quản trị viên:
- **Email Admin**: `admin@edumind.vn`
- **Mật khẩu**: `Admin@123`

*(Sinh viên có thể bấm **Đăng nhập → Đăng ký mới** trực tiếp trên giao diện web để tạo tài khoản học tập).*

---

## 7. Xử lý một số lỗi thường gặp

| Lỗi gặp phải | Nguyên nhân & Cách khắc phục |
| :--- | :--- |
| `password authentication failed for user "postgres"` | Sai mật khẩu trong `backend/.env` (`DB_PASSWORD`). Kiểm tra lại mật khẩu PostgreSQL của máy. |
| `Không thể kết nối đến Ollama (ECONNREFUSED)` | Chưa bật Ollama. Chạy `ollama serve` hoặc mở ứng dụng Ollama trên Windows, đảm bảo đã chạy `ollama pull qwen2.5:3b`. |
| Vượt giới hạn `429 Too Many Requests` | Cơ chế chống spam (`express-rate-limit`) đang hoạt động (15 lượt/phút với Auth, 10 lượt/phút với AI). Chờ 1 phút rồi thử lại. |
| Quên mật khẩu trên máy Local | Bấm **Quên mật khẩu?** ngoài màn hình đăng nhập để lấy mã 15 phút hiển thị trực tiếp (chế độ Local Dev) hoặc nhờ Admin cấp mã trong `/admin`. |
