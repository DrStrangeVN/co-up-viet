# Cờ Úp Việt — Đa Nền Tảng (macOS · iOS · Android · Web) & Cloudflare Backend

Ứng dụng **Cờ Úp Việt** hoàn chỉnh phát triển từ báo cáo bản mẫu bàn cờ (`Cờ Úp Việt — Bản mẫu bàn cờ` v7) kết hợp phân tích đối chiếu các nền tảng thị trường (**Ziga, Kỳ Vương, ZingPlay, Cờ Thủ, ClubXiangqi, Xiangqi.com, Mistboard**) và các dự án mã nguồn mở (**Velithia/JieqiBox, brianhliou/pikafish-jieqi-wasm, arthuryangcs/mist-jieqi, Official Pikafish**).

## Tính năng nổi bật

- **Luật Cờ Úp chuẩn Việt Nam**:
  - 2 Tướng ngửa mặt; 30 quân còn lại úp và xáo trộn ngẫu nhiên bằng `crypto.getRandomValues`.
  - Nước đầu của quân úp đi theo vị trí đứng, sau đó tự lật ngửa; Sĩ đã lật được ra khỏi cung, Tượng đã lật được qua sông.
  - 3 chế độ ăn quân úp: **Lật quân ăn** (mặc định), **Chỉ người ăn thấy** (chuẩn giải đấu), **Không lật quân ăn** (giấu tới hết ván).
  - Luật hòa & xử phạt đầy đủ: 60 nước (120 lượt) không ăn quân, hết quân chiếu bí, lặp lại thế cờ 3 lần, và **xử thua chiếu dai** (kèm hộp cảnh báo trước khi đi).
- **AI Information-Set Fair Engine (4 cấp độ)**:
  - `Dễ`, `Trung bình`, `Khó`, `Đại sư` chạy trong **Web Worker** (không đứng giao diện).
  - Dùng Iterative Deepening Alpha-Beta + Quiescence Search + Piece-Square Tables + **Belief Pool Evaluation** (tính kỳ vọng từ tập quân úp còn lại, **tuyệt đối không nhìn trộm quân úp**).
- **Đấu Online chống gian lận trên Cloudflare Workers + SQLite Durable Objects**:
  - Mỗi phòng đấu là một `GameRoomDO` dùng WebSocket Hibernation API + SQLite.
  - Server che giấu hoàn toàn mặt quân úp (`type: null`) trước khi gửi qua WebSocket (`sanitizeStateForViewer`).
  - Ghép nhanh (Quick Match), Tạo phòng riêng/công khai mã 6 ký tự, Đồng hồ đếm ngược (`5+3`, `10+5`, `15+10`, `Không giới hạn`) dùng Durable Object Alarms, Xin hòa / Đầu hàng / Tái đấu đổi bên / Khán giả xem trực tiếp / Chat nhanh.
  - `LobbyDO` lưu hồ sơ người chơi, Bảng xếp hạng Elo và lịch sử ván đấu trong SQLite.
- **Đa nền tảng Native**:
  - **Web / PWA**: Canvas 2D renderer (900×1000) + 3 giao diện (`Sơn mài Cổ điển`, `Thiền Ziga`, `Hắc Kim Kỳ Vương`) + Web Audio SFX.
  - **macOS (`apps/apple`)**: SwiftUI + WKWebView custom scheme `coup://app/` + MenuBar phím tắt (`⌘N`, `⌘Z`, `⌘F`, `⌘L`).
  - **iPhone & iPad (`apps/apple`)**: SwiftUI + WKWebView + Haptic Feedback (`UIImpactFeedbackGenerator`) + Share Sheet (`UIActivityViewController`).
  - **Android (`apps/android`)**: Kotlin + `WebViewAssetLoader` + Vibrator Haptic + Share Intent.
- **Tiện ích kỳ thủ**: 6 thế **Cờ Thế Cờ Úp**, Gợi ý nước đi, Xuất **Jieqi FEN** (tương thích PikaJieQi / JieqiBox) và **Biên bản JSON**.

Xem báo cáo phân tích thị trường & kiến trúc chi tiết tại [`docs/MARKET_AND_ARCHITECTURE.md`](docs/MARKET_AND_ARCHITECTURE.md).

## Ảnh chụp màn hình thực tế (iPhone 18 Pro Simulator — iOS 27.2)

![Cờ Úp Việt trên iPhone Simulator](docs/screenshots/ios-simulator.png)

## Cloudflare Backend & Web Live

- **Live Cloudflare Workers URL (Chính thức)**: `https://co-up-viet.steventri01.workers.dev`
- Toàn bộ Web PWA, REST API (`/api/*`), WebSocket Lobby (`/ws/lobby`) và Game Room (`/ws/room/:code` chạy trên SQLite Durable Objects) đang chạy trực tiếp trên tài khoản Cloudflare của bạn (`steventri01`).
- Các bản build macOS, iOS và Android đã cấu hình trỏ mặc định về `https://co-up-viet.steventri01.workers.dev` (có thể đổi bất kỳ lúc nào trong **⚙ Cài đặt**).

---

## Cấu trúc Monorepo

```text
co-up-viet/
├── packages/game-core/     # Luật Cờ Úp, Sanitizer chống gian lận, Belief AI, Jieqi FEN, Cờ Thế, Elo
├── apps/backend/           # Cloudflare Workers (Hono) + Durable Objects (LobbyDO, GameRoomDO)
├── apps/web/               # React 19 + TypeScript + Vite + Canvas 2D + Web Worker AI
├── apps/apple/             # XcodeGen project cho macOS 14+ & iOS/iPadOS 17+
├── apps/android/           # Gradle + Kotlin Android Studio project (SDK 34)
└── scripts/                # Đồng bộ web dist & sinh icon đa nền tảng
```

---

## Hướng dẫn chạy & Triển khai

### 1. Chạy kiểm thử & Build Web
```bash
pnpm install
pnpm test           # Chạy toàn bộ test @co-up/game-core
pnpm build:web      # Build Web và đồng bộ sang backend, apple, android
pnpm typecheck
```

### 2. Chạy & Triển khai Backend lên Cloudflare
Chạy local:
```bash
pnpm --filter @co-up/backend dev
# Kiểm thử tự động E2E Online (trong terminal khác):
COUP_BACKEND_URL=http://127.0.0.1:8787 node apps/backend/tests/e2e-online.mjs
```
Deploy lên Cloudflare (cần tài khoản Cloudflare miễn phí trở lên):
```bash
cd apps/backend
npx wrangler login
pnpm deploy:backend
```
Sau khi có URL `https://co-up-viet.<subdomain>.workers.dev`, bạn có thể mở web trực tiếp tại URL đó, hoặc mở app macOS / iOS / Android → bấm **⚙ Cài đặt** → nhập URL Cloudflare vừa deploy để đấu Online xuyên thiết bị.

*(Repo cũng tích hợp sẵn `.github/workflows/deploy-cloudflare.yml`: chỉ cần thêm `CLOUDFLARE_API_TOKEN` và `CLOUDFLARE_ACCOUNT_ID` vào GitHub Repository Secrets để tự động deploy khi push lên `main`.)*

### 3. Build App macOS & iOS (Xcode)
```bash
cd apps/apple
xcodegen generate

# macOS (.app)
xcodebuild -project CoUpViet.xcodeproj -scheme CoUpViet-macOS -configuration Release CODE_SIGNING_ALLOWED=NO build

# iOS Simulator (.app)
xcodebuild -project CoUpViet.xcodeproj -scheme CoUpViet-iOS -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO build
```

### 4. Build App Android (.apk)
```bash
cd apps/android
ANDROID_HOME=/opt/homebrew/share/android-commandlinetools ./gradlew assembleDebug
# File APK tại: apps/android/app/build/outputs/apk/debug/app-debug.apk
```
