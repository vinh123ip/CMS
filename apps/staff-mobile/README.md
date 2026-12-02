# CMS Nhân viên — Chấm công Wi-Fi (`apps/staff-mobile`)

Ứng dụng Flutter Android cho nhân viên xem ca hôm nay và vào/kết ca qua Wi-Fi.

## Tính năng chính
- Đăng nhập tài khoản `staff` (`POST /api/v1/auth/login`).
- Màn hình **Ca hôm nay** (`GET /api/v1/shifts/today`) xử lý đủ trạng thái: không có ca, nhiều ca, chưa đến giờ, đang trong ca, đã kết ca/quá giờ; hiển thị giờ theo múi giờ cố định `Asia/Ho_Chi_Minh` (`UTC+7`).
- Chấm công vào/kết ca (`POST /api/v1/attendance/check-in` & `check-out`) với `request_id` UUID ổn định khi retry lỗi mạng, không báo thành công giả khi máy chủ từ chối (`403`/`409`/`422`).
- Đọc SSID/BSSID qua Android `MethodChannel` (`ACCESS_FINE_LOCATION`), xử lý thiếu quyền, tắt Location, chưa kết nối Wi-Fi và BSSID giữ chỗ (`02:00:00:00:00:00`, `00:00:00:00:00:00`, `ff:ff:ff:ff:ff:ff`).
- Cho phép đổi `API Base URL` ngay trong màn hình cấu hình (biểu tượng bánh răng) mà không cần sửa mã nguồn. Không lưu bất kỳ mật khẩu hay khóa bí mật nào trong APK.

## Cấu hình kết nối backend
1. **Android Emulator**:
   - Mặc định trỏ `http://10.0.2.2:5000` (hoặc dùng `adb reverse tcp:5000 tcp:5000` và chọn `http://127.0.0.1:5000`).
   - Do Emulator không có Wi-Fi vật lý thật, trong bản debug/demo (`--dart-define=CMS_DEMO_WIFI=true`) có nút **Đổi nguồn Wi-Fi** để chọn:
     - `CMS-Demo / 02:00:00:00:00:01` (hợp lệ)
     - `Khach-Guest / 02:00:00:00:00:99` (bị từ chối `403 wifi_denied`)
     và luôn hiển thị nhãn **`Wi-Fi mô phỏng`**.
2. **Điện thoại Android thật (cùng hotspot/Wi-Fi với laptop)**:
   - Chạy API nghiệp vụ lắng nghe LAN:
     ```powershell
     .\.venv\Scripts\python -m flask --app backend.app run --host 0.0.0.0 --port 5000
     ```
   - Đăng ký SSID/BSSID thực của hotspot với backend:
     ```powershell
     .\.venv\Scripts\python -m flask --app backend.app register-wifi --ssid "<SSID>" --bssid "<BSSID>"
     ```
   - Trên app Android, mở biểu tượng cấu hình và nhập `http://<IP_LAN_LAPTOP>:5000`, chọn chế độ `Wi-Fi thiết bị thật`.

## Lệnh kiểm tra & build APK
```powershell
cd E:\CMS_project\CMS\apps\staff-mobile
flutter analyze
flutter test
flutter build apk --debug
flutter build apk --release --dart-define=CMS_DEMO_WIFI=true
```
APK đầu ra nằm tại `build/app/outputs/flutter-apk/`.
