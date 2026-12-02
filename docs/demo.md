# Diễn tập bảo vệ

## Kịch bản xuyên suốt 8–10 phút

| Thời lượng | Thao tác | Bằng chứng |
|---|---|---|
| 1 phút | Mở sơ đồ trong architecture.md, Swagger và menu | Một backend nghiệp vụ, một tiến trình AI, MySQL và Qdrant local |
| 1 phút | Thu ngân lấy ca hiện tại, thử sai Wi-Fi rồi vào ca bằng điểm phát đã đăng ký | 403 khi sai Wi-Fi, giờ máy chủ và nguồn wifi khi đúng. Nếu dùng Swagger hoặc emulator, nêu rõ Wi-Fi đang mô phỏng. |
| 2 phút | Bán QR hai ly L, một nhiều sữa, gửi callback hai lần | +70.000 đồng, −40 g cà phê và −70 ml sữa |
| 2 phút | Quản lý kiểm kê về 20 g cà phê. Lấy menu offline, tạo hai đơn tiền mặt UUID khác nhau, mỗi đơn một ly L, gửi cả hai rồi gửi lại đơn đầu | Thêm hai đơn và 70.000 đồng. Tồn cà phê −20 g. Cảnh báo hiện trong /inventory/reconciliations. |
| 2 phút | Nhân viên hỏi “Mất mạng lúc bán thì làm gì?” và mở nguồn. Quản lý hỏi “Doanh thu hôm nay bao nhiêu?” | Kết quả SOP dẫn về cùng chunk/version. Trên dữ liệu sạch, báo cáo và trợ lý cùng trả 3 đơn, 140.000 đồng. Thử cùng câu hỏi quản lý bằng tài khoản nhân viên sẽ nhận 403. |
| 1–2 phút | Quản lý nhập bù ca hôm trước theo phiếu giấy, mở danh sách ca và tài liệu benchmark | Có giờ thực tế, giờ nhập, nguồn, người xác nhận và lý do. EXPLAIN cho thấy MySQL dùng ix_order_report. |

Khi thử bằng API, dùng Bearer theo đúng vai trò. Chọn shift_id từ danh sách ca thực tế. Điền sold_at có múi giờ và catalog_token từ menu đã cache. Sau khi thu tiền mặt, chỉ xác nhận đồng bộ khi API trả 200 hoặc 201 cho đúng UUID. Cho màn hình POS/Android, Antigravity nối các thao tác tương ứng trong OpenAPI.

Cả hai lượt diễn tập HTTP trên MySQL mới đều đã trả **3 đơn, 140.000 đồng và −20 g cà phê**. Lượt online trả `answered` qua Gemini. Lượt gián đoạn trả `source_only`, vẫn mở được `pos-offline:1.0:01` và đọc được báo cáo. Lệnh `python -m scripts.rehearse` tái hiện hai lượt. Lượt kiểm tra quota HTTP 429 riêng nằm trong bộ pytest.

## Thử riêng tiền mặt và QR bằng Swagger UI

Kịch bản ngắn dưới đây tính chênh lệch từ số dư ngay trước khi thử.

1. Đăng nhập bằng `manager`. Ghi lại kết quả `GET /reports/sales` và `GET /inventory/stock` trước khi bán.
2. Đăng nhập bằng `staff` và thay Bearer trong **Authorize**. Gọi `GET /menu`, kiểm tra `ca-phe-sua-l` giá 35.000 đồng.
3. Ở `POST /orders`, dùng ví dụ tiền mặt trong Swagger. Hai dòng cùng size L có `extra_milk` lần lượt là false và true. Với 100.000 đồng khách đưa, kết quả là paid, tổng 70.000 đồng, tiền thừa 30.000 đồng. Gửi nguyên body lần nữa nhận 200 cùng phiếu bán. Đổi tiền khách đưa và giữ UUID nhận 409.
4. Cho giao dịch QR, tạo UUID mới (PowerShell `[guid]::NewGuid()`), giữ hai dòng, chọn `method: qr` và bỏ trường `received_vnd`. Đơn trả pending. Đăng nhập quản lý để thấy doanh thu và kho vẫn ở mức sau bước tiền mặt.
5. Trong PowerShell, khai báo biến dưới đây rồi gửi callback hai lần. Thay giá trị `$orderId` bằng UUID đơn QR đã tạo.

```powershell
$orderId = '<UUID đơn QR>'
$eventId = [guid]::NewGuid().ToString()
.\.venv\Scripts\python scripts/confirm_qr.py $orderId 70000 $eventId
.\.venv\Scripts\python scripts/confirm_qr.py $orderId 70000 $eventId
```

6. Mở `GET /orders/{order_id}`. Phiếu QR hiện paid, hai giá bán 35.000 đồng và hai tùy chọn riêng. Gọi lại báo cáo và tồn kho bằng `manager`.

| Chênh lệch so với trước bước 1 | Đơn đã trả | Doanh thu | Cà phê | Sữa |
|---|---:|---:|---:|---:|
| Sau tiền mặt, kể cả gửi lại | +1 | +70.000 đ | −40 g | −70 ml |
| Thêm QR đang chờ | +1 | +70.000 đ | −40 g | −70 ml |
| Sau hai callback cùng sự kiện | +2 | +140.000 đ | −80 g | −140 ml |

Lượt diễn tập tiếp theo dùng UUID đơn mới. Bộ kiểm thử tự động tạo UUID riêng và còn kiểm tra hai request đến đồng thời, callback sai số tiền, đổi công thức khi QR đang chờ và rollback sau khi đã ghi kho.
