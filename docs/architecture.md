# Kiến trúc chạy trên laptop

Người dùng demo gồm nhân viên kiêm thu ngân và quản lý của một chi nhánh. POS và Android tích hợp qua cùng hợp đồng REST. Sơ đồ thể hiện ranh giới tiến trình, kho dữ liệu và điểm tích hợp của hai client.

```mermaid
flowchart LR
    POS[POS / PWA] -->|REST + Bearer| API[Flask CMS :5000]
    Mobile[Flutter Android] -->|Ca và Wi-Fi| API
    Manager[Quản lý / Swagger] --> API
    Gateway[Cổng QR mô phỏng] -->|Callback ký HMAC| API
    API -->|Giao dịch InnoDB| DB[(MySQL :3307)]
    API -->|HTTP nội bộ + scope đã ký| AI[Flask AI :5101]
    AI --> Encoder[ONNX CPU]
    AI --> Vector[(Qdrant local)]
    AI -->|HTTPS| Gemini[Gemini]
    Registry[SOP tiếng Việt đã duyệt] --> Ingest[Tác vụ ingest]
    Ingest --> Vector
    Registry --> AI
```

**Luồng bán hàng.** Order chốt giá, tùy chọn và công thức. Payment xác nhận tiền mặt hoặc kiểm chữ ký QR. Inventory ghi sổ tiêu hao và cập nhật số dư trong cùng transaction. Báo cáo chỉ đọc đơn paid. Checkout, callback và import đều có khóa chống trùng. POS lưu đơn offline và outbox ở phía client. Server xác minh chữ ký menu đã lưu, ghi doanh thu theo giờ bán gốc, ghi thời điểm nhập riêng và mở cảnh báo khi tồn âm.

**Chấm công.** Backend đọc vai trò, chi nhánh, người được phân ca và cửa sổ ca từ MySQL. Chấm công Wi-Fi cần SSID/BSSID đã đăng ký, giờ máy chủ và đúng thứ tự vào/kết ca. Đây là tín hiệu do thiết bị báo cáo. Quản lý có thể nhập bù thời điểm trên giấy với lý do. Hệ thống giữ riêng giờ làm thực, giờ ghi, người ghi, nguồn và dấu vết bị từ chối. Quyền bán hàng độc lập với trạng thái ca.

**SOP.** Bộ nạp kiểm checksum encoder và tokenizer, mã hóa câu hỏi/chủ đề đại diện cho từng đoạn rồi upsert theo ID ổn định. Tên collection gắn revision model và dấu vân tay registry. Khi hỏi, Qdrant lọc chi nhánh, vai trò và trạng thái duyệt, tìm đoạn gần nhất theo cosine; ngưỡng demo là 0,48. Dịch vụ kiểm lại phiên bản và quyền với registry trước khi gửi các câu nguồn tới Gemini. Gemini chọn các câu phù hợp. Server ghép câu từ nguyên văn và cấp citation. CMS kiểm lại citation khi trả kết quả và khi người dùng mở nguồn. Thiếu bằng chứng trả `no_evidence`; provider lỗi trả `source_only` với trích đoạn đã tìm thấy.

**Doanh thu.** Flask kiểm quyền quản lý trước khi gọi dịch vụ AI hoặc SQL. Mẫu câu demo hỗ trợ hôm nay, hôm qua hoặc ngày ISO. Câu thiếu kỳ trả `clarification_required`. Gemini chọn công cụ ngày từ danh sách giới hạn. Module Reporting thực hiện truy vấn tham số hóa với chi nhánh từ token. Backend định dạng số trực tiếp từ kết quả và trả cả báo cáo, thời điểm đọc. Khi AI gián đoạn, quản lý vẫn nhận báo cáo với `source_only`.

**Ranh giới vận hành.** Qdrant local ở trong tiến trình AI và lưu trên đĩa; tác vụ ingest chạy riêng trước buổi demo. MySQL không nhận truy vấn do mô hình sinh. Audit AI lưu request ID, người dùng, chi nhánh, tính năng, trạng thái, model và thời điểm. Bản local dùng HTTP loopback và shared signing secret với salt riêng cho scope AI. TLS, secret manager, tài khoản DB theo đặc quyền, index phân tán và giám sát tập trung là phần thiết kế production v2.1.
