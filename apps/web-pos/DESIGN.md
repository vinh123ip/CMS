# CMS Web POS & Manager Design System

Tham chiếu từ `getdesign` (`starbucks`) kết hợp `cms-cafe-pos-ui` và `ui-ux-pro-max`, bản địa hóa cho quán cà phê Việt hiện đại.

- **Nền & bề mặt**: Kem ấm (`#F5F1EA`), ceramic (`#EDE8DF`), thẻ trắng (`#FFFFFF`, radius `12px`, viền `#E2DAD0`, bóng mềm 2 lớp).
- **Chữ**: Nâu espresso đậm (`#2B1B12`), chữ phụ `#5C4738`, ghi chú `#7A6555`, font `Be Vietnam Pro` đóng gói cục bộ hỗ trợ đầy đủ dấu tiếng Việt, bật `tabular-nums` cho tiền VND (`70.000 đ`) và số liệu kho (`g`, `ml`, `-20 g`).
- **Màu thương hiệu (4 tầng xanh)**:
  - House Green `#1E3932`: thanh điều hướng / dải thương hiệu.
  - Starbucks Green `#006241`: tiêu đề nhấn, tab đang chọn, viền chọn.
  - Green Accent `#00754A`: nút CTA chính full-pill (`9999px`), trạng thái nhấn `scale(0.97)`.
  - Green Light `#D4E9E2`: nền trạng thái thành công / đã thanh toán / đã đồng bộ.
- **Trạng thái ngữ nghĩa**:
  - Thành công (`paid`, `Đã đồng bộ`, `answered`): `#006241` trên `#D4E9E2`
  - Chờ / Cảnh báo (`pending`, `Đã lưu trên máy`, `Đang đồng bộ`, `Offline`, `source_only`, `clarification_required`): `#92400E` trên `#FEF3C7`
  - Lỗi / Tồn âm / Xung đột (`-20 g`, `Cần đối soát`, `Cần xử lý`, `409`, `unavailable`): `#991B1B` trên `#FEE2E2`
