# Hướng dẫn kiểm thử hệ thống CMS theo luồng người dùng thực tế

Tài liệu này hướng dẫn từng bước để bạn tự tay chạy và kiểm tra trọn vẹn hệ thống Coffee Management System (CMS) trên **Web POS**, **Web Quản lý** và **Ứng dụng Android (trên máy ảo khi chưa có điện thoại thật, hoặc trên điện thoại thật)** trong khoảng 8–10 phút.

---

## 1. Khởi chạy toàn bộ hệ thống bằng 1 lệnh duy nhất

Mở PowerShell tại thư mục gốc `E:\CMS_project\CMS` và chạy:

```powershell
npm start
```

Lệnh này tự động kiểm tra, chuẩn bị dữ liệu và bật tuần tự các dịch vụ (nếu cổng nào đã bật từ trước thì tái sử dụng, không báo lỗi trùng):
1. **MySQL riêng** tại `127.0.0.1:3307`
2. **Đồng bộ menu & tài khoản** (`flask seed`): 5 nguyên liệu (`Cà phê`, `Sữa tươi`, `Trà đen`, `Bột matcha`, `Kem béo`), 7 món thức uống (14 biến thể `M/L`) và 3 tài khoản demo khớp `.env`.
3. **Dữ liệu đơn hàng mẫu 7 ngày qua** (`flask demo-sample`): tạo sẵn đơn hàng đã thanh toán từ **7 ngày trước đến hôm qua** để xem biểu đồ tuần & hỏi AI ngay lập tức; riêng **ngày hôm nay giữ sạch `0 đơn / 0 đ`** để phục vụ bảo vệ trực tiếp.
4. **Ca làm demo hôm nay** (`flask demo-shift`): tạo ca cho cả `staff` và `staff2`.
5. **Dịch vụ AI** tại `http://127.0.0.1:5101`
6. **Backend Flask API** tại `http://0.0.0.0:5000` (Swagger: `http://127.0.0.1:5000/docs/`)
7. **Web POS & Quản lý (bản build production + PWA offline)** tại **`http://127.0.0.1:4173`**

Để mở thêm **máy ảo Android (Pixel 6 - Android 14)** có giao diện trực quan để bấm thử khi chưa có điện thoại thật, mở một cửa sổ PowerShell thứ hai tại `E:\CMS_project\CMS` và chạy:

```powershell
npm run android:emulator
```

---

## 2. Tài khoản demo để đăng nhập (1 Quản lý + 2 Nhân viên)

| Vai trò | Tên đăng nhập (`username`) | Mật khẩu | Biến cấu hình trong `.env` | Nơi sử dụng |
|---|---|---|---|---|
| **Quản lý quán** | `manager` | `manager123` | `MANAGER_DEMO_PASSWORD` | Web Quản lý (`http://127.0.0.1:4173`) |
| **Nhân viên 1 (Thu ngân / Pha chế)** | `staff` | `staff123` | `STAFF_DEMO_PASSWORD` | Web POS (`http://127.0.0.1:4173`) & App Android |
| **Nhân viên 2 (Thu ngân / Pha chế)** | `staff2` | `staff123` | `STAFF2_DEMO_PASSWORD` | Web POS (test 2 nhân viên) & App Android |

*(Lưu ý: Nếu cần đổi mật khẩu trên máy khác, sửa trong `E:\CMS_project\CMS\.env` rồi chạy lại `npm start` hoặc `.\.venv\Scripts\python -m flask --app backend.app seed`.)*

---

## 3. Luồng test từng bước như người dùng thật (Kịch bản 8–10 phút)

### Kịch bản 1: Nhân viên chấm công trên Android (kiểm tra sai Wi-Fi `403` & đồng hồ `UTC+7`)
> **Mục đích:** Chứng minh app Android hiển thị giờ quán `UTC+7` + tiến trình ca 3 bước, kiểm tra đúng điểm phát Wi-Fi, không báo thành công giả khi bị từ chối `403`, và đồng bộ sang màn hình Quản lý.

1. Mở máy ảo bằng `npm run android:emulator`. Ứng dụng **CMS Ca làm** sẽ tự bật lên.
2. **Nếu chưa có điện thoại thật (dùng Emulator):**
   - Bấm biểu tượng **bánh răng** ở góc trên bên phải màn hình đăng nhập (hoặc góc trên màn hình Ca hôm nay).
   - Kiểm tra mục **Địa chỉ Flask API Base URL** đang là `http://10.0.2.2:5000`.
   - Ở mục **Nguồn Wi-Fi (Chế độ Demo / Debug)**, chọn trước **`Wi-Fi mô phỏng · Điểm phát lạ (Bị từ chối 403)`**, rồi bấm **Lưu cấu hình**.
3. Đăng nhập với **`staff`** / **`staff123`** (hoặc `staff2` / `staff123`).
4. Trên màn hình **Ca hôm nay**, quan sát đồng hồ **`Giờ quán (UTC+7)`**, thanh tiến trình **`1. Mở ca → 2. Trong ca → 3. Hoàn tất`**, nhãn màu vàng **`Wi-Fi mô phỏng`** và `SSID: Khach-Guest`.
5. Bấm **`Vào ca`**:
   - **Kỳ vọng:** Hệ thống báo lỗi đỏ **`Điểm phát Wi-Fi bị từ chối (403)`**, trạng thái ca giữ nguyên chưa vào ca, nút vẫn là **`Vào ca`**.
6. Bấm lại biểu tượng **cài đặt** (góc trên bên phải) → chuyển sang **`Wi-Fi mô phỏng · CMS-Demo (Hợp lệ)`** → bấm **Lưu cấu hình**.
7. Bấm **`Vào ca`** lần nữa:
   - **Kỳ vọng:** Hiện thông báo xanh **`Đã xác nhận Vào ca`** kèm giờ máy chủ theo `UTC+7`, bước 2 sáng lên và nút chuyển thành **`Kết ca`**.
8. **Đối chiếu trên Web:** Mở trình duyệt vào `http://127.0.0.1:4173`, đăng nhập **`manager`** / **`manager123`** → vào tab **`Ca làm & Nhập bù`** → thấy ca hôm nay của `staff` đã ghi nhận giờ vào ca với huy hiệu nguồn **`Wi-Fi`** trên dải thống kê ca.

---

### Kịch bản 2: Thu ngân bán hàng trên Web POS 7 món (QR 2 ly L & chống cộng trùng callback)
> **Mục đích:** Kiểm chứng bộ lọc nhóm món, tìm kiếm nhanh, giỏ hàng không gộp nhầm tùy chọn khác nhau, QR không tự chuyển `paid` khi chưa có callback, và gửi callback 2 lần chỉ trừ kho / cộng tiền 1 lần.

1. Mở một cửa sổ trình duyệt mới (hoặc profile khác) vào `http://127.0.0.1:4173`, đăng nhập **`staff`** / **`staff123`**.
2. Thử nhanh **thanh lọc nhóm món** (`Tất cả`, `Cà phê Việt`, `Espresso & Ý`, `Trà & Matcha`) và **ô tìm kiếm nhanh** (ví dụ gõ `muối` để lọc **Cà phê muối** hoặc `matcha` để lọc **Matcha Latte**), sau đó bấm lại `Tất cả`.
3. Ở thẻ **Cà phê sữa**:
   - Chọn **Size L** (`35.000 đ`) → giữ nguyên `Nhiều sữa: Không` → bấm **Thêm vào giỏ**.
   - Bấm bật **Nhiều sữa (Miễn phí)** sang `Đang chọn` → bấm **Thêm vào giỏ** lần nữa.
   - **Kỳ vọng:** Giỏ hàng bên phải hiển thị **2 dòng tách biệt** (`Chuẩn` và `Nhiều sữa · Miễn phí`), tổng cộng **`70.000 đ`**.
4. Chọn phương thức **`QR mô phỏng`** → bấm **`Tạo đơn QR chờ thanh toán`**.
5. Trên phiếu bán đang hiện **`Chờ thanh toán QR`**, bấm **`Sao chép mã đơn`** (mã đơn cũng nằm trong mục **`Đơn vừa tạo trong phiên`** để mở lại nhanh khi cần).
6. Mở PowerShell tại `E:\CMS_project\CMS` và chạy cổng QR mô phỏng **2 lần với cùng 1 Event UUID**:
   ```powershell
   $orderId = "<Dán mã đơn vừa copy>"
   $eventId = [guid]::NewGuid().ToString().ToLower()
   npm run qr:confirm -- $orderId 70000 $eventId
   npm run qr:confirm -- $orderId 70000 $eventId
   ```
7. Quay lại Web POS, bấm **`Kiểm tra trạng thái`** trên phiếu bán:
   - **Kỳ vọng:** Trạng thái chuyển sang **`Đã thanh toán (QR)`**.
8. Chuyển sang cửa sổ **`manager`**, bấm **`Làm mới tất cả`**:
   - **Kỳ vọng:** Doanh thu **hôm nay** tăng từ `0 đ` lên **`70.000 đ`** (`1 đơn`), tồn **Cà phê** giảm `40 g` (`2.000 g → 1.960 g`), tồn **Sữa tươi** giảm `70 ml` (`3.000 ml → 2.930 ml`).

---

### Kịch bản 3: Hai POS mất mạng cùng bán → Reload offline → Đồng bộ → Cảnh báo tồn âm `-20 g`
> **Mục đích:** Kiểm chứng PWA chạy được khi ngắt mạng, dữ liệu lưu bền trong IndexedDB qua reload, đồng bộ đúng tài khoản (`staff` vs `staff2`), và phát hiện tồn âm khi 2 máy cùng bán lúc mất mạng.

1. Trên màn hình **`manager`** (tab `Doanh thu & Kho`), ở khung **Kiểm kê & Điều chỉnh tồn kho**:
   - Chọn nguyên liệu **Cà phê (g)**, nhập **Số kiểm thực tế** là `20`, lý do `"Kiểm đếm trước khi thử hai POS offline"` → bấm **Xác nhận điều chỉnh kho**.
   - **Kỳ vọng:** Tồn Cà phê còn **`20 g`** (thanh sức khỏe tồn kho chuyển màu cảnh báo).
2. Mở **2 trình duyệt / profile độc lập** cùng vào `http://127.0.0.1:4173` (ví dụ: Tab 1 dùng Chrome bình thường, Tab 2 dùng **Cửa sổ Khách / Guest** hoặc **Microsoft Edge** — *không dùng 2 tab cùng 1 cửa sổ Chrome thường vì sẽ dùng chung IndexedDB*):
   - Đăng nhập **`staff`** / **`staff123`** trên cả 2 cửa sổ (hoặc thử `staff2` / `staff123` để kiểm tra tách outbox theo user) và chờ thấy **`Menu offline sẵn sàng (14 món)`**.
3. Ngắt mạng trên cả 2 cửa sổ bằng DevTools: nhấn **`F12`** → tab **`Network`** → đổi `No throttling` thành **`Offline`** (cả 2 cửa sổ hiện nhãn vàng **`Offline — Chỉ tiền mặt`** và nút `QR mô phỏng` bị khóa).
4. Trên **POS 1**: thêm 1 ly **Cà phê sữa Size L**, bấm chip **`50.000 đ`** → bấm **`Xác nhận thu tiền mặt (Lưu máy)`**.
   - **Kỳ vọng:** Hiện **`Đã lưu trên máy · Chờ đồng bộ`**, tiền thừa `15.000 đ`, **`Hàng đợi đồng bộ (1)`**.
5. **Kiểm chứng reload khi còn mất mạng:** Trên **POS 1**, nhấn **`F5`** tải lại trang trong khi DevTools vẫn đang `Offline`:
   - **Kỳ vọng:** Trang POS vẫn mở bình thường và **`Hàng đợi đồng bộ (1)`** vẫn còn nguyên.
6. Trên **POS 2**: cũng bán 1 ly **Cà phê sữa Size L**, thu `50.000 đ` khi đang Offline.
7. Tắt chế độ `Offline` (`No throttling`) trên cả 2 cửa sổ (hoặc bấm **`Đồng bộ lại`**):
   - **Kỳ vọng:** Cả 2 máy về **`Hàng đợi đồng bộ (0)`**.
8. Quay lại cửa sổ **`manager`**, bấm **`Làm mới tất cả`**:
   - **Kỳ vọng (tính từ đầu ngày sạch):** Doanh thu hôm nay đạt **`3 đơn` / `140.000 đ`**, tồn **Cà phê** là **`-20 g`** và xuất hiện khối cảnh báo đỏ **`Cần đối soát — Phát hiện tồn kho âm`** ghi rõ thiếu `20 g`.

---

### Kịch bản 4: Biểu đồ doanh thu 7 ngày qua & Hai trợ lý AI (SOP + Quản lý tuần)
1. Trên màn hình **`manager`** (tab `Doanh thu & Kho`):
   - Quan sát khối **`Xu hướng doanh thu 7 ngày qua & hôm nay`** gồm 8 cột từ `7 ngày trước` đến `Hôm nay` (do `demo-sample` tạo sẵn).
   - Bấm nút nhanh **`Hôm qua`** hoặc bấm trực tiếp vào bất kỳ cột ngày nào trên biểu đồ → thẻ số liệu chi tiết phía trên cập nhật theo đúng ngày đó; bấm **`Hôm nay`** để quay lại hôm nay (`3 đơn / 140.000 đ`).
2. Trên màn hình **`staff`** (POS), bấm nút **`Trợ lý SOP`**:
   - Bấm chip **`"Mất mạng lúc bán thì làm gì?"`** → bấm thẻ trích dẫn **`pos-offline:1.0:01`** bên dưới câu trả lời để đọc nguyên văn SOP đã duyệt.
3. Trên màn hình **`manager`**, sang tab **`Trợ lý Quản lý & SOP`** → chọn **`Doanh thu quản lý`**:
   - Bấm **`"Doanh thu 7 ngày qua bao nhiêu?"`** (hoặc **`"Thống kê doanh thu 1 tuần qua"`**):
     - **Kỳ vọng:** AI trả lời tổng doanh thu và số đơn trong 7 ngày qua kèm thời điểm đọc dữ liệu (`data_as_of`).
   - Bấm **`"Doanh thu hôm nay bao nhiêu?"`** → trả lời khớp **`3 đơn` / `140.000 đ`**, bấm **`Đối chiếu trên màn hình Báo cáo`** sẽ nhảy về đúng bảng số liệu hôm nay.
   - Bấm **`"Doanh thu hôm qua bao nhiêu?"`** → trả lời khớp số đơn/doanh thu ngày hôm qua trong `demo-sample`.
   - Bấm **`"Doanh thu bao nhiêu?"`** (thiếu ngày) → hệ thống hiện **`Cần làm rõ ngày`** và gợi ý hỏi rõ `hôm nay`, `hôm qua`, `7 ngày qua`, hoặc `YYYY-MM-DD`.

---

### Kịch bản 5: Quên điện thoại & Quản lý nhập bù theo phiếu giấy (`staff2`)
1. Thu ngân **`staff2`** chưa chấm công vẫn bán hàng trên Web POS bình thường (chỉ hiện banner nhắc nhẹ `"Bạn chưa chấm công"` có thể bấm `Đã hiểu`).
2. Trên **`manager`** → tab **`Ca làm & Nhập bù`**:
   - Chọn ca của **`staff2`** (hoặc ca hôm trước) ở mục **Chọn ca làm**, chọn hành động **`Vào ca`**, nhập lý do **`"Quên điện thoại"`** → bấm **`Lưu xác nhận nhập bù`**.
   - **Kỳ vọng:** Hiển thị đầy đủ giờ thực tế, giờ ghi nhận, người ghi `#2`, lý do và badge **`Quản lý xác nhận`** (khác biệt rõ với badge **`Wi-Fi`**). Nếu chọn lại ca đã có bản ghi, form sẽ cảnh báo màu vàng ngay lập tức.

---

### Kịch bản 6: Test xung đột kiểm kho (`409 stock_changed`)
1. Trên **`manager`** đang mở form **Kiểm kê & Điều chỉnh tồn kho** (chưa bấm xác nhận).
2. Trên **`staff`** POS, bán thêm 1 ly bất kỳ (ví dụ **Trà sữa trân châu** hoặc **Cà phê muối**) bằng tiền mặt để tồn kho trên máy chủ thay đổi.
3. Quay lại **`manager`** và bấm **`Xác nhận điều chỉnh kho`**:
   - **Kỳ vọng:** Nhận `409`, giao diện báo **`Tồn kho đã thay đổi`**, tự nạp lại số dư mới nhất và **giữ nguyên `request_id`** để quản lý kiểm tra lại rồi bấm xác nhận lần nữa là thành công (`200`).

---

## 4. Khi mượn được điện thoại Android thật

1. Cài file APK [app-release.apk](file:///E:/CMS_project/CMS/apps/staff-mobile/build/app/outputs/flutter-apk/app-release.apk) lên điện thoại.
2. Cho điện thoại và laptop kết nối **cùng một điểm phát Wi-Fi / hotspot**.
3. Xem IP LAN của laptop bằng `ipconfig` trong PowerShell (ví dụ `192.168.1.93`).
4. Đăng ký SSID/BSSID thật của Wi-Fi quán với backend (chạy tại `E:\CMS_project\CMS`):
   ```powershell
   .\.venv\Scripts\python -m flask --app backend.app register-wifi --ssid "<Tên Wi-Fi>" --bssid "<BSSID aa:bb:cc:dd:ee:ff>"
   ```
5. Trên app điện thoại: bấm biểu tượng **cài đặt** → nhập `http://<IP_LAN_LAPTOP>:5000` → chọn **`Wi-Fi thiết bị thật (Android SDK)`** → Lưu → cấp quyền Vị trí khi Android hỏi và bật GPS/Location của máy → đăng nhập `staff / staff123` (hoặc `staff2 / staff123`) và chấm công thật.

---

## 5. Đặt lại dữ liệu sạch để diễn tập lại từ đầu
- Nếu chỉ muốn **diễn tập tự động trên DB tạm** (không ảnh hưởng dữ liệu đang test trong `cms_demo`):
  ```powershell
  .\.venv\Scripts\python -m scripts.rehearse
  ```
- Nếu muốn **nạp lại dữ liệu mẫu 7 ngày qua** sau khi reset DB `cms_demo`:
  ```powershell
  .\.venv\Scripts\python -m flask --app backend.app seed
  .\.venv\Scripts\python -m flask --app backend.app demo-sample --force
  .\.venv\Scripts\python -m flask --app backend.app demo-shift
  ```
