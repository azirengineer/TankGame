# Tăng Gác Đêm

Game bắn xe bảo vệ căn cứ cho Android, iOS và trình duyệt. TypeScript + Canvas, đóng gói bằng Capacitor.
Tên, hình vẽ, màn chơi và âm thanh đều là nguyên bản.

## Chạy thử

    npm install
    npm start        # chạy cả game lẫn máy chủ phòng, tự mở trình duyệt (Windows: bấm đúp choi-game.cmd)
    npm run dev      # chỉ chạy game; điện thoại cùng Wi-Fi cũng mở được
    npm test         # kiểm thử luật chơi

WASD / mũi tên: đi (giữ Shift: chỉ xoay). Chuột: ngắm, bấm trái để bắn. Space: bắn. E: xung sáng. Esc: tạm dừng.

## Android

Cần Android Studio (kèm SDK). Chạy `npm run android`, rồi bấm Run trong Android Studio.

## iOS

Cần máy Mac có Xcode. Chép dự án sang (không cần node_modules), rồi:

    npm install
    npm run ios

Chọn Team ở mục Signing & Capabilities rồi bấm Run. Lệnh này cũng hoàn tất bước liên kết plugin iOS
mà Windows không làm được nếu thiếu quyền tạo symlink.

## Chơi online

### Trong nhà

Chạy `npm start`, rồi cho các điện thoại cùng Wi-Fi quét mã QR ở nút "Mở trên điện thoại". Máy tính phải cho phép cổng 5173 và 8787 qua tường lửa.

### Đưa lên Internet

Một dịch vụ duy nhất phát cả trang game lẫn máy chủ phòng. Chỗ đặt cần: chạy được Docker, hỗ trợ WebSocket, có HTTPS, và **chỉ chạy một bản sao** (phòng nằm trong bộ nhớ).
Dockerfile là `server/Dockerfile`, thư mục build là thư mục gốc:

    docker build -f server/Dockerfile -t tang-gac-dem .

Với [Render](https://render.com): bấm New > Blueprint rồi chọn kho này, tệp `render.yaml` đã khai báo sẵn gói miễn phí ở Singapore.
Gói này ngủ sau 15 phút vắng người và có 5 GB băng thông mỗi tháng. Dữ liệu đã nén: phòng 6 người tốn khoảng 0,13 GB (chia đội) tới 0,27 GB (săn boss) mỗi giờ.

Máy chủ nghe ở cổng trong biến `PORT` (mặc định 8787). Thử trước trên máy mình: `npm run build:web`, `npm run server`, rồi mở http://localhost:8787.

App đã cài thì cần biết địa chỉ đó. Tạo tệp `.env.production` rồi đóng gói lại bằng `npm run sync`:

    VITE_SERVER_URL=wss://dia-chi-cua-ban
    VITE_SITE_URL=https://dia-chi-cua-ban/

### Không có máy chủ

Bản không khai báo `VITE_SERVER_URL`, hoặc khi chọn "Máy bạn" trong Cài đặt, thì phòng chạy ngay trên máy của chủ phòng và các máy nối thẳng bằng WebRTC (`src/links.ts`).
Các máy tìm thấy nhau qua dịch vụ miễn phí PeerJS (`0.peerjs.com`); dịch vụ này và máy chủ STUN/TURN mặc định của nó thấy mã phòng và địa chỉ IP. Chủ phòng thoát hoặc chuyển app thì trận dừng.

## Trước khi phát hành

- Đổi `com.example.tramdomdom` thành ID của bạn trong `capacitor.config.json`, dự án Android và dự án Xcode.
- Thay icon và màn hình chờ mặc định của Capacitor.

## Mã nguồn

| Tệp | Vai trò |
| --- | --- |
| `src/game.ts` | Luật chơi, AI địch, va chạm |
| `src/levels.ts` | Bản đồ các màn |
| `src/bigmaps.ts`, `src/blueprint.ts` | Bản đồ lớn và bộ dựng tường từ mặt bằng phòng, hành lang, nhà |
| `src/themes.ts` | Chủ đề của từng bản đồ: tên, màu, nét trang trí |
| `src/items.ts` | Vật phẩm rơi từ xe địch |
| `src/navigation.ts` | Tìm đường cho xe địch |
| `src/geometry.ts` | Hình học đoạn thẳng, góc |
| `src/render.ts` | Vẽ hình và hiệu ứng |
| `src/minimap.ts` | Bản đồ nhỏ |
| `src/input.ts` | Cần ảo, nút chạm, bàn phím |
| `src/audio.ts` | Âm thanh tổng hợp |
| `src/main.ts` | HUD, kết quả màn, vòng lặp game |
| `src/panels.ts` | Nội dung các tab: tạo phòng, cài đặt, hướng dẫn |
| `src/modes.ts` | Các kiểu chơi trong phòng, đội và điều kiện bắt đầu |
| `src/vision.ts` | Tầm nhìn khi đấu nhau; máy chủ chỉ gửi những gì mỗi người thấy được |
| `src/room.ts` | Tuỳ chọn phòng và mã phòng |
| `src/settings.ts` | Lưu cài đặt, vị trí nút |
| `src/screen.ts` | Toàn màn hình, kéo thả nút |
| `src/protocol.ts` | Dữ liệu gửi qua mạng |
| `src/share.ts` | Link mời và mã QR |
| `src/rooms.ts` | Quản lý phòng và chạy trận đấu, dùng cho cả chủ phòng lẫn máy chủ |
| `src/links.ts` | Các cách nối vào phòng: làm chủ phòng, nối thẳng, qua máy chủ |
| `src/online.ts` | Kết nối và làm mượt chuyển động |
| `server/` | Máy chủ phòng online, phát luôn trang game |
