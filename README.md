# Cờ Úp Việt — Studio v2.0 (macOS · iOS · Android · Web · Cloudflare)

Ứng dụng **Cờ Úp Việt v2.0** đa nền tảng kết hợp luật Cờ Úp chuẩn Việt Nam (`Cờ Úp Việt — Bản mẫu bàn cờ` v7), giao diện Studio tối giản không cuộn trang, chế độ bàn cờ **2D / 3D** linh hoạt, hệ thống **Giải Đấu & Kho Quà Tặng**, cùng máy chủ **Cloudflare Workers + SQLite Durable Objects** chống gian lận.

## Nâng cấp mới trong v2.0 Studio

- **Giao diện Studio tập trung (Desktop Rail + Mobile Zero-Scroll)**:
  - **Desktop**: Thanh điều hướng trái cố định, bàn cờ trung tâm kèm thanh đánh giá **Eval Bar**, thanh xem lại nước đi **Replay Scrubber**, và bảng **Inspector** (Quân đã lật / Đã ăn / Biên bản / Chat).
  - **iPhone / Android**: Toàn bộ bàn cờ 9×10, thanh người chơi, đồng hồ, nút thao tác và thanh điều hướng 5 tab (`Đấu`, `Thi đấu`, `Sảnh`, `Kho quà`, `Hồ sơ`) nằm gọn trong 1 khung hình (`100dvh`) không cần cuộn.
- **Bàn cờ 2D / 3D & Bộ sưu tập Giao diện**:
  - Chuyển đổi trực tiếp giữa góc nhìn **2D phẳng** và **3D phối cảnh** với 90 ô chạm cùng mặt phẳng (không lệch tọa độ).
  - 4 mặt bàn (`Gỗ Hương Cổ Điển`, `Trúc Lâm Thiền Đạo`, `Ngọc Bích Vân Mây`, `Hắc Kim Hoàng Gia`), 4 chất liệu quân cờ, 4 khung avatar và 4 hiệu ứng ăn quân.
- **Hiệu năng & Công cụ kỳ thủ**:
  - `React.memo` Board + Canvas grid cache chỉ vẽ lại khi thay đổi skin / kích thước / xoay bàn.
  - **Replay Scrubber** (`|<`, `<`, `>`, `>|`) tua lại từng nước cờ bất kỳ lúc nào.
  - **Fair Public Eval Bar** (`evaluatePublicAdvantage`) đánh giá ưu thế **chỉ từ quân đã ngửa** (tuyệt đối không nhìn trộm quân úp và tắt trong đấu Online).
- **Thi đấu, Giải đấu & Quân hàm Việt**:
  - **7 bậc Quân hàm**: `Tập Sự` → `Kỳ Thủ` → `Kỳ Sĩ` → `Cao Thủ` → `Danh Thủ` → `Đại Sư` → `Kỳ Thánh`.
  - **3 giải đấu Arena** trên Cloudflare (`Cúp Chớp Hoàng Hôn`, `Đấu Trường Nhanh VN`, `Giải Ẩn Quân Cao Thủ`) với điểm cộng chuỗi thắng + **Top-3 Podium Bảng Xếp Hạng** + **6 bài Cờ Thế Cờ Úp**.
- **Kho Quà Tặng (Rewards Vault)**:
  - Ví **🪙 Xu Vàng & 💎 Ngọc Bích**, **Điểm danh 7 ngày**, **4 Nhiệm vụ hằng ngày**, **Rương Bí Ẩn** (200 Xu) và **Cửa hàng Trang bị** đồng bộ SQLite.

## Ảnh chụp màn hình thực tế (iPhone 18 Pro Simulator — v2.0)

![Cờ Úp Việt v2.0 trên iPhone Simulator](docs/screenshots/ios-v2-board.png)

## Cloudflare Backend & Web Live

- **URL chính thức**: `https://co-up-viet.steventri01.workers.dev`
- Các app macOS, iOS và Android trỏ mặc định về Worker Cloudflare trên (có thể đổi trong mục **Hồ sơ → Máy chủ**).

---

## Cấu trúc Monorepo

```text
co-up-viet/
├── packages/game-core/     # Luật Cờ Úp, Rank Tiers, Kinh tế/Quà tặng, Fair Eval & AI, Jieqi FEN, Cờ Thế
├── apps/backend/           # Cloudflare Workers (Hono) + Durable Objects (LobbyDO, GameRoomDO SQLite)
├── apps/web/               # React 19 + TypeScript + Vite (2D/3D Board, Studio Layout, Web Worker AI)
├── apps/apple/             # XcodeGen project cho macOS 14+ & iOS/iPadOS 17+ (v2.0.0)
├── apps/android/           # Gradle + Kotlin Android Studio project (SDK 34, v2.0.0)
└── docs/                   # Phân tích thị trường & đặc tả Studio v2.0
```

---

## Chạy & Build Đa Nền Tảng

```bash
pnpm install
pnpm test           # Kiểm thử @co-up/game-core (15/15)
pnpm build:web      # Build Web và đồng bộ tài nguyên sang backend, apple, android
pnpm typecheck
```

### E2E Backend Local (Cloudflare Wrangler)
```bash
pnpm --filter @co-up/backend dev
# Terminal khác:
COUP_BACKEND_URL=http://127.0.0.1:8787 node apps/backend/tests/e2e-online.mjs
```

### Build macOS & iOS (XcodeGen + Xcode)
```bash
cd apps/apple
xcodegen generate
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild -project CoUpViet.xcodeproj -scheme CoUpViet-macOS -configuration Release CODE_SIGNING_ALLOWED=NO build
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild -project CoUpViet.xcodeproj -scheme CoUpViet-iOS -sdk iphonesimulator CODE_SIGNING_ALLOWED=NO build
```

### Build Android (.apk)
```bash
cd apps/android
ANDROID_HOME=/opt/homebrew/share/android-commandlinetools ./gradlew assembleDebug
# Output: apps/android/app/build/outputs/apk/debug/app-debug.apk
```
