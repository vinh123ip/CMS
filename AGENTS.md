# Phân công CMS

Codex phụ trách contracts, backend, migration, seed, AI, kiểm thử và tài liệu kỹ thuật. Antigravity phụ trách ứng dụng trong `apps/web-pos` và `apps/staff-mobile`.

- Cập nhật `contracts/openapi.yaml` cùng ví dụ trước khi nối một API mới. Đổi `x-implemented` thành `true` khi route và kiểm thử đã chạy được.
- Lấy vai trò và chi nhánh từ tài khoản đăng nhập. Chấm công và quyền bán hàng độc lập.
- MySQL/InnoDB giữ dữ liệu nghiệp vụ. Giá, công thức, trạng thái thanh toán và giao dịch kho do backend quyết định. Cuộc gọi AI nằm ngoài giao dịch bán.
- Chạy kiểm thử với schema riêng `cms_test`. Bảo toàn database demo và khóa trong `.env`.
