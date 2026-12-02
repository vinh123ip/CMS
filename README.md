# Coffee Management System (CMS)

Hệ thống quản lý quán cà phê (1 chi nhánh) hỗ trợ bán hàng **Web POS / PWA (online & offline)**, **Web Quản lý** (doanh thu, tồn kho, đối soát, ca làm, trợ lý AI) và **Ứng dụng Android chấm công Wi-Fi** cho nhân viên.

## Kiến trúc tổng quan

- **Backend API (`backend/`)**: Python 3.12 + Flask, OpenAPI v1.1 + Swagger UI (`/docs/`), MySQL 8 (InnoDB) lưu nghiệp vụ.
- **Dịch vụ AI (`ai/`)**: Flask AI (`:5101`) dùng ONNX CPU encoder (`Xenova/paraphrase-multilingual-MiniLM-L12-v2`), Qdrant local trên đĩa cho SOP và Gemini cho trợ lý quản lý/SOP.
- **Web POS & Quản lý (`apps/web-pos/`)**: React 18 + TypeScript + Vite PWA (IndexedDB + Service Worker hỗ trợ bán hàng khi mất mạng).
- **App Nhân viên Android (`apps/staff-mobile/`)**: Flutter Android chấm công vào/kết ca theo SSID/BSSID Wi-Fi và đồng hồ máy chủ `UTC+7`.
- **Hợp đồng & Tài liệu (`contracts/`, `docs/`)**: OpenAPI spec, kiến trúc, ERD, benchmark và kịch bản demo.

---

## Yêu cầu môi trường (Cài đặt lần đầu)

Cài đặt sẵn các công cụ sau trên **Windows 10/11** (chạy lệnh trong PowerShell):

1. **Git**
2. **Python 3.12** (kiểm tra bằng `py -3.12 --version`)
3. **MySQL Server 8.0.16+** (đảm bảo `mysqld.exe` có trong `PATH`)
4. **Node.js 20+** và **npm 10+** (kiểm tra bằng `node -v` và `npm -v`)
5. **`curl.exe`** (có sẵn trên Windows 10/11, dùng để tải mô hình embedding ONNX lần đầu)
6. *(Tùy chọn — nếu build/chạy app Android)* **Flutter SDK (`>=3.5.0`)**, **Java JDK 21** và **Android SDK / Emulator**

---

## Hướng dẫn cài đặt lần đầu (từng bước)

Mở **PowerShell** tại thư mục gốc của dự án (`CMS/`):

```powershell
git clone https://github.com/vinh123ip/CMS.git
cd CMS
```

### Bước 1: Tạo môi trường ảo Python & cài đặt thư viện

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python -m pip install --upgrade pip
.\.venv\Scripts\python -m pip install -r requirements-dev.txt -r ai/requirements.txt
```

### Bước 2: Khởi tạo MySQL cục bộ & tạo file `.env`

Chạy script khởi tạo MySQL riêng trên cổng `127.0.0.1:3307`:

```powershell
.\.venv\Scripts\python scripts/local_mysql.py
```

Script sẽ tự động:
- Khởi tạo datadir tại `.runtime/mysql/data` và bật MySQL lắng nghe tại `127.0.0.1:3307`.
- Tạo 2 database `cms_demo` và `cms_test`.
- Sinh file `.env` kèm `MYSQL_DSN`, `TEST_MYSQL_DSN`, `SECRET_KEY`, `QR_CALLBACK_SECRET` và mật khẩu demo ngẫu nhiên.

> **Lưu ý cấu hình `.env`:**
> - Mở file `.env` vừa tạo để điền `GEMINI_API_KEY` (model mặc định: `gemini-3.1-flash-lite`) nếu muốn dùng trợ lý AI trực tuyến với Gemini. Nếu để trống hoặc mất kết nối Gemini, hệ thống tự fallback sang chế độ `source_only`.
> - Nếu muốn dùng mật khẩu đăng nhập cố định cho bản demo (`staff123` / `manager123`) khớp với [HUONG_DAN_TEST_HE_THONG.md](HUONG_DAN_TEST_HE_THONG.md), chỉnh lại trong `.env` trước khi chạy Bước 3:
>   ```env
>   STAFF_DEMO_PASSWORD=staff123
>   STAFF2_DEMO_PASSWORD=staff123
>   MANAGER_DEMO_PASSWORD=manager123
>   ```
> - Nếu bạn đã có sẵn MySQL Server 8 khác, hãy copy `.env.example` thành `.env`, điền `MYSQL_DSN`, `TEST_MYSQL_DSN` và các secret, rồi bỏ qua lệnh `scripts/local_mysql.py`.

### Bước 3: Chạy migration & nạp dữ liệu mẫu

```powershell
.\.venv\Scripts\python -m flask --app backend.app migrate
.\.venv\Scripts\python -m flask --app backend.app seed
.\.venv\Scripts\python -m flask --app backend.app demo-sample
.\.venv\Scripts\python -m flask --app backend.app demo-shift
```

Ý nghĩa các lệnh:
- `migrate`: Tạo toàn bộ bảng MySQL theo các file trong `backend/migrations/`.
- `seed`: Đồng bộ chi nhánh demo, 3 tài khoản (`manager`, `staff`, `staff2`), 5 nguyên liệu, 7 món thức uống (14 biến thể `M/L`) và điểm phát Wi-Fi mẫu `CMS-Demo` (`02:00:00:00:00:01`).
- `demo-sample`: Tạo dữ liệu đơn hàng mẫu 7 ngày trước đến hôm qua (giữ **hôm nay = 0 đơn / 0 đ**).
- `demo-shift`: Tạo ca làm 8 giờ đang diễn ra cho `staff` và `staff2`.

### Bước 4: Tải model AI & dựng chỉ mục Qdrant SOP

> Chạy bước này khi tiến trình AI (`:5101`) đang **tắt** để không bị khóa thư mục Qdrant trên đĩa.

```powershell
.\.venv\Scripts\python -m ai.ingest.build_index
.\.venv\Scripts\python -m ai.evals.check_retrieval
```

Lệnh `build_index` sẽ tự tải bộ mã hóa ONNX `paraphrase-multilingual-MiniLM-L12-v2` về `.runtime/models/`, kiểm tra checksum SHA-256 và nạp các đoạn SOP đã duyệt trong `data/sop/approved.json` vào Qdrant local.

### Bước 5: Cài đặt & build Web POS PWA (`apps/web-pos`)

```powershell
npm --prefix apps/web-pos install
npm run web:build
```

### Bước 6 *(Tùy chọn)*: Build ứng dụng Android (`apps/staff-mobile`)

Nếu cần build file APK cho máy ảo hoặc điện thoại Android thật:

```powershell
cd apps/staff-mobile
flutter pub get
flutter build apk --release --dart-define=CMS_DEMO_WIFI=true
cd ../..
```

File APK đầu ra nằm tại `apps/staff-mobile/build/app/outputs/flutter-apk/app-release.apk`. Xem chi tiết cấu hình tại [apps/staff-mobile/README.md](apps/staff-mobile/README.md).

---

## Khởi chạy hệ thống

### Cách 1: Khởi chạy toàn bộ bằng 1 lệnh (Khuyên dùng)

Từ thư mục gốc `CMS/`, chạy:

```powershell
npm start
```

Lệnh này tự động kiểm tra/khởi động tuần tự:
1. **MySQL** tại `127.0.0.1:3307`
2. **Đồng bộ seed, sample 7 ngày & ca demo**
3. **Dịch vụ AI** tại `http://127.0.0.1:5101`
4. **Backend Flask API** tại `http://0.0.0.0:5000` (Swagger UI: `http://127.0.0.1:5000/docs/`)
5. **Web POS & Quản lý (Production PWA)** tại **`http://127.0.0.1:4173`**

Để mở thêm máy ảo Android (cần có AVD `cms_pixel_34` và SDK đã cấu hình trong `scripts/start-android-emulator.ps1`), mở một cửa sổ PowerShell thứ hai:

```powershell
npm run android:emulator
```

### Cách 2: Chạy thủ công từng tiến trình (cho phát triển)

Mở các cửa sổ PowerShell riêng tại thư mục gốc:

```powershell
# Cửa sổ 1: Khởi động MySQL (nếu chưa chạy)
.\.venv\Scripts\python scripts/local_mysql.py

# Cửa sổ 2: Dịch vụ AI
.\.venv\Scripts\python -m flask --app ai.service.app run --host 127.0.0.1 --port 5101

# Cửa sổ 3: Backend Flask API (dùng --host 0.0.0.0 nếu kết nối từ điện thoại thật qua LAN)
.\.venv\Scripts\python -m flask --app backend.app run --host 127.0.0.1 --port 5000

# Cửa sổ 4: Web POS dev server (http://127.0.0.1:5173)
npm --prefix apps/web-pos run dev
```

---

## Kiểm thử & Nghiệm thu

```powershell
# Backend unit & integration tests (dùng schema cms_test)
.\.venv\Scripts\python -m pytest -q backend/tests

# Lint Python
.\.venv\Scripts\ruff check backend ai scripts tests/e2e

# Web POS typecheck, lint & unit tests
npm --prefix apps/web-pos run typecheck
npm --prefix apps/web-pos run lint
npm --prefix apps/web-pos test

# Flutter analyze & test (nếu đã cài Flutter)
flutter --suppress-analytics test apps/staff-mobile

# Benchmark & diễn tập E2E
.\.venv\Scripts\python -m scripts.benchmark_sales
.\.venv\Scripts\python -m scripts.rehearse
```

---

## Mô phỏng thanh toán QR & cấu hình Wi-Fi thật

- **Xác nhận thanh toán QR mô phỏng** (khi tạo đơn QR trên Web POS):
  ```powershell
  $orderId = "<UUID đơn QR>"
  $eventId = [guid]::NewGuid().ToString().ToLower()
  npm run qr:confirm -- $orderId 70000 $eventId
  ```
- **Đăng ký Wi-Fi thật cho điện thoại Android**:
  ```powershell
  .\.venv\Scripts\python -m flask --app backend.app register-wifi --ssid "<Tên Wi-Fi>" --bssid "<BSSID aa:bb:cc:dd:ee:ff>"
  ```

---

## Tài liệu liên quan

- [Hướng dẫn kiểm thử hệ thống theo luồng thực tế](HUONG_DAN_TEST_HE_THONG.md)
- [Kiến trúc và luồng dữ liệu](docs/architecture.md)
- [ERD và tính nhất quán dữ liệu](docs/database.md)
- [Kết quả EXPLAIN và benchmark](docs/benchmark.md)
- [Kịch bản bảo vệ](docs/demo.md)
- [Tài liệu Web POS PWA](apps/web-pos/README.md)
- [Tài liệu App Android chấm công](apps/staff-mobile/README.md)
