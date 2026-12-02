# Phép đo báo cáo doanh thu

MySQL 8.0.43. Bảng tạm InnoDB gồm 100.000 đơn tổng hợp, ba chi nhánh, một bản ghi mỗi hai phút. Dùng cùng câu SQL của daily_sales và cùng khoảng UTC [2026-03-01 17:00, 2026-03-02 17:00) cho chi nhánh 1. Mỗi lượt làm nóng một lần, sau đó lấy trung vị 15 lần qua SQLAlchemy trên loopback.

| Cấu hình | EXPLAIN type | key | rows ước tính | Extra | Trung vị |
|---|---|---|---:|---|---:|
| Trước khi thêm chỉ mục | ALL | NULL | 121697 | Using where | 157.226 ms |
| Sau khi thêm chỉ mục | range | ix_order_report | 206 | Using index condition | 3.080 ms |

Cả hai lượt trả 206 đơn đã thanh toán và 6,695,000 VND. Thời gian gồm chi phí client và phụ thuộc máy. Bảng benchmark tự giải phóng khi đóng kết nối.

Chạy lại từ thư mục gốc bằng `python -m scripts.benchmark_sales` trong venv.
