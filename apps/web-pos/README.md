# CMS Web POS & Quản lý (`apps/web-pos`)

Ứng dụng React + TypeScript PWA cho thu ngân bán hàng (online/offline) và quản lý (doanh thu, tồn kho, đối soát, ca làm, trợ lý AI).

## Yêu cầu
- Node.js 20+ và npm 10+
- Backend Flask (`http://127.0.0.1:5000`) và tiến trình AI (`http://127.0.0.1:5101`) đang chạy theo [README gốc](../../README.md).

## Cài đặt & Kiểm tra
```powershell
cd E:\CMS_project\CMS\apps\web-pos
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

## Chạy phục vụ phát triển (Dev)
```powershell
npm run dev
```
- Mở `http://127.0.0.1:5173`.
- Vite tự proxy `/api`, `/docs`, `/openapi.yaml` sang `http://127.0.0.1:5000` (có thể đổi bằng biến môi trường `CMS_API_ORIGIN`).

## Chạy bản build production để demo & kiểm tra PWA offline
```powershell
npm run build
npm run start
```
- Mở `http://127.0.0.1:4173`.
- Script `scripts/serve-prod.mjs` phục vụ thư mục `dist/` (bao gồm Service Worker `sw.js` và `manifest.webmanifest`) và reverse-proxy `/api`, `/docs`, `/openapi.yaml` sang `CMS_API_ORIGIN` (mặc định `http://127.0.0.1:5000`).
- Lưu ý: Có thể mở hai profile trình duyệt độc lập (hoặc 1 Chrome thường + 1 Guest/Incognito profile khác) trên `http://127.0.0.1:4173` để diễn tập kịch bản hai POS bán offline cùng chi nhánh.
- Dữ liệu API (`/api/*`, `/docs/*`, `/openapi.yaml` và request có `Authorization`) bị Service Worker bỏ qua hoàn toàn để không lưu vào Cache Storage.
