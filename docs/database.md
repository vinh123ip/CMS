# ERD và quy tắc ghi sổ

```mermaid
erDiagram
    branches ||--o{ users : employs
    users ||--o{ shifts : works
    branches ||--o{ access_points : registers
    branches ||--o{ stock : holds
    ingredients ||--o{ stock : measured_in
    variants ||--|{ recipes : requires
    ingredients ||--o{ recipes : supplies
    branches ||--o{ orders : receives
    users ||--o{ orders : sells
    orders ||--|{ order_items : contains
    variants ||--o{ order_items : selected_as
    order_items ||--|{ item_consumption : snapshots
    ingredients ||--o{ item_consumption : consumed_as
    item_consumption ||--o| stock_movements : posts
    orders ||--o| payments : settles
    orders ||--o| offline_imports : imported_at
    stock ||--o| stock_alerts : requires_reconciliation
    stock ||--o{ stock_adjustments : counted
    users ||--o{ stock_adjustments : verifies
    shifts ||--o{ attendance_events : records
    access_points |o--o{ attendance_events : wifi
    users ||--o{ attendance_events : confirms
    users ||--o{ attendance_denials : attempts
    users ||--o{ ai_requests : asks
    branches ||--o{ ai_requests : scopes
```

Các migration trong `backend/migrations/` tạo bảng, khóa ngoại và chỉ mục. Migration bổ sung nhận diện cả số dư âm có từ trước khi triển khai cảnh báo. Đơn vị tiền là đồng nguyên, cà phê tính bằng gram và sữa tính bằng ml. Tất cả mốc giờ lưu theo UTC. Ngày doanh thu dùng khoảng nửa mở từ 00:00 đến 00:00 hôm sau theo Asia/Ho_Chi_Minh.

| Dữ kiện | Ràng buộc và cách kiểm tra |
|---|---|
| Cùng yêu cầu checkout | PK orders.id là UUID của POS. Nếu người bán và hash nội dung trùng, server trả phiếu đã ghi. UUID trùng với nội dung khác trả 409. |
| Giá và tùy chọn tại lúc bán | order_items lưu tên, size, giá, số lượng, cờ nhiều sữa. item_consumption chốt lượng từng nguyên liệu cho cả dòng trước khi khách trả QR. |
| Thanh toán | payments.order_id là PK, provider_event_id là UNIQUE. Callback dùng SELECT FOR UPDATE trên đơn, kiểm số tiền, phương thức và event. |
| Tiêu hao | PK stock_movements là (item_id, ingredient_id). Mỗi dòng công thức đã chốt tạo đúng một khoản âm sau khi thanh toán. |
| Số dư | stock.on_hand bằng opening_qty cộng tổng delta tiêu hao và tổng (after_qty − before_qty) của phiếu kiểm kê theo chi nhánh và nguyên liệu. Các giao dịch cập nhật số dư theo cùng thứ tự nguyên liệu. |
| Doanh thu | Tổng total_vnd của đơn paid trong ngày. ix_order_report bao phủ điều kiện branch_id, status và paid_at. Kết quả EXPLAIN và số đo trên 100.000 đơn nằm trong [benchmark](benchmark.md). |
| Seed | Một quán, hai tài khoản, hai size, một Wi-Fi mẫu và hai ca thu ngân. Chạy lại seed giữ lịch sử tài chính. |

Một đơn đã thu tiền ghi đủ tiêu hao, kể cả khi số dư trên sổ thành âm. Cảnh báo duy nhất cho mỗi cặp chi nhánh/nguyên liệu được ghi cùng transaction. Phiếu điều chỉnh khóa dòng số dư, kiểm tra expected_qty, lưu số cũ/mới, lý do và quản lý xác nhận rồi đóng cảnh báo. UUID của phiếu ngăn ghi lặp. Giá M là 30.000 đồng với 15 g cà phê và 20 ml sữa, giá L là 35.000 đồng với 20 g và 30 ml. Nhiều sữa cộng 10 ml cho mỗi ly.
