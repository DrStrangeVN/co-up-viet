# Cờ Úp Việt — v2.5.0 (macOS · iOS · Android · Web · Cloudflare)

Ứng dụng **Cờ Úp Việt v2.5.0** đa nền tảng đạt chuẩn **Apple Liquid Glass UI** (Light Nordic Frost & Dark Midnight Glass), tích hợp đầy đủ luật Cờ Úp Việt Nam (bao gồm **chiếu dai / đuổi dai quân không bảo vệ** và **luật hòa 120 lượt / 60 nước không ăn**), hệ thống **Giải Đấu Swiss 12:00 · 19:00 · 21:00**, **Kho Quà & Gói Hội Viên Pro**, cùng máy chủ **Cloudflare Workers + SQLite Durable Objects** chống gian lận.

## Nâng cấp 2.5.0

Mời đấu bằng link `?room=CODE`, tự nối lại phòng, khóa ghế riêng cho reconnect, ghi kết quả một lần có retry, ghép trận trả phòng cho cả hai người, replay đúng snapshot và sửa hòa nhầm khi Sĩ/Tượng Cờ Úp vẫn có thể chiếu bí.

Xem [audit, kiểm thử và lộ trình tiếp theo](docs/V2_5_AUDIT_AND_UPGRADE.md). Bản native đã phát hành trước đó giữ version riêng; `pnpm build:web` đồng bộ asset web mới vào cả ba đích backend/Apple/Android.

## Nâng cấp nổi bật (v2.1 – v2.2)

- **AI 6 cấp độ sâu & Kho 24 bài Cờ Thế Cờ Úp (v2.2)**:
  - **6 bậc AI công bằng (Fair Information-Set)**: `Tập sự (~1050)` · `Kỳ sĩ (~1350)` · `Cao thủ (~1650)` · `Đại sư (~1900)` · `Đặc cấp Đại sư (~2150)` · `Kỳ Thánh (~2400)` — nâng cấp TT move ordering, Killer/History heuristic, Null-Move Pruning, LMR, gia hạn chiếu, tránh lặp hòa và heuristic đặc thù Cờ Úp (Pháo đầu, Xe lộ mở, Song Sĩ/Tượng phối hợp, áp lực cung Tướng).
  - **24 bài Cờ Thế kiểm chứng toán học**: Chia theo 4 độ khó (`Cơ bản`, `Trung cấp`, `Cao thủ`, `Đại sư`) và 5 chủ đề (`Sát cục 1 nước`, `Sát cục 2 nước`, `Đòn Cờ Úp`, `Khai cuộc lật quân`, `Tàn cuộc`) kèm bộ lọc trực tiếp, thanh tiến độ, chọn ngẫu nhiên, đỡ đòn bắt buộc ở thế 2 nước và chuyển `"Thế tiếp theo"`.
- **True Apple Liquid Glass UI (`/apple-liquid-glass-ui`)**:
  - **Light & Dark Glass đích thực**: Không nền gradient sặc sỡ trên chrome/nút; dùng bề mặt kính mờ trung tính (`backdrop-filter: blur(...) saturate(...)`), viền specular top `0.75px`, thanh trượt **Độ trong suốt kính (0% – 100%)** (`Crystal 86%`, `Clear 74%`, `Loon 56%`, `Solid 0%`) đổi trực tiếp `--card-alpha`.
  - **macOS Native Vibrancy**: Cửa sổ macOS ẩn titlebar mặc định, ghép `NSVisualEffectView` (`.behindWindow`, `.active`, `.hudWindow`) bên dưới `WKWebView` trong suốt (`html.is-macos { --blur: none }`).
  - **Biểu tượng vector mảnh & chấm trạng thái**: Loại bỏ toàn bộ UI emoji, thay bằng bộ SVG monochrome nét mảnh và avatar 4 linh vật huy hiệu SVG.
- **Chuẩn hóa Luật Cờ Úp & Anti-Cheat (QA Audit P0–P3)**:
  - Sửa bug **quân úp ăn quân úp đối phương** ở cả 3 chế độ (`Lật quân ăn`, `Không lật`, `Chỉ người ăn thấy`) với redaction phía server cho đối thủ & khán giả.
  - Chuẩn hóa **Sĩ lật được ra khỏi cung**, **Tượng lật được qua sông**, **luật hòa 120 ply (60 nước)**, **chiếu dai 3 vòng**, và xử thua **đuổi dai quân không có bảo vệ** (`computeUnprotectedChasedKeys` + cảnh báo trước khi đi).
  - Bảng đồng bộ tên Tướng chuẩn theo phe (`帥` Đỏ / `將` Đen), đảo chiều tọa độ khi Xoay bàn, huy hiệu **`CHIẾU!`** nổi bật, log biên bản mới nhất lên đầu (`↑`), xuất file `.json` thực thụ, và tab **Luật Cờ Úp Việt** chi tiết ngay cạnh bàn cờ.
  - Sửa phản hồi chạm nhanh trên iOS/Android bằng `onPointerDown`, hộp thoại xác nhận trước khi thoát ván đang chơi, `Thoát Cờ Thế` rõ ràng, hỗ trợ mọi biến thắng hợp lệ trong Cờ Thế kèm phản đòn của Đen.
- **Backend Cloudflare Strict & Hệ Sinh Thái**:
  - Truy vấn phòng không tồn tại (`GET /api/rooms/:code`) trả **HTTP 404** chuẩn (không tự sinh phòng ma khi nhập mã sai).
  - Đồng bộ tài khoản đa thiết bị qua **Tên tài khoản + mã PIN 4–16 ký tự** (`POST /api/auth/login`), lưu Elo, Gói Hội Viên Pro (`29.000đ/tháng`, `290.000đ/năm`), Gỡ QC (`29.000đ`), và vật phẩm (`19.000đ–29.000đ`).
  - Hệ thống giải đấu hằng ngày gồm **Giải Swiss 12:00 (Trưa)**, **19:00 (Tối)**, **21:00 (Cao Thủ)** và **Cúp Cờ Chớp Hoàng Hôn**.

## Ảnh chụp màn hình thực tế (iPhone 18 Pro Simulator — v2.1.0)

![Cờ Úp Việt v2.1.0 Apple Liquid Glass trên iPhone Simulator](docs/screenshots/ios-v2.1-liquid-glass.png)

## Cloudflare Backend & Web Live

- **URL chính thức**: `https://co-up-viet.steventri01.workers.dev`
- Các app macOS, iOS và Android (`2.1.0`) kết nối mặc định tới Worker Cloudflare trên (có thể chuyển URL máy chủ trong **Hồ sơ → Máy chủ**).

---

## Cấu trúc Monorepo

```text
co-up-viet/
├── packages/game-core/     # Luật Cờ Úp, Đuổi dai / 120-ply, Rank Tiers, Kinh tế & Pro Plans, Fair Eval & AI, Cờ Thế
├── apps/backend/           # Cloudflare Workers (Hono) + Durable Objects (LobbyDO, GameRoomDO SQLite)
├── apps/web/               # React 19 + TypeScript + Vite (Apple Liquid Glass UI, 2D/3D Board, Web Worker AI)
├── apps/apple/             # XcodeGen project cho macOS 14+ (NSVisualEffectView) & iOS/iPadOS 17+ (v2.1.0)
├── apps/android/           # Gradle + Kotlin Android Studio project (SDK 34, v2.1.0)
└── docs/                   # Tài liệu, đặc tả & ảnh chụp đa nền tảng
```

---

## Chạy & Build Đa Nền Tảng

```bash
pnpm install
pnpm test           # Game-core + backend SQLite + frontend (Node 22.13+ hoặc 24)
pnpm build:web      # Build Web và đồng bộ tài nguyên sang backend, apple, android
pnpm typecheck
```

### E2E Backend (Local Wrangler hoặc Live Worker)
```bash
pnpm --filter @co-up/backend dev
# Terminal khác:
COUP_BACKEND_URL=http://127.0.0.1:8787 node apps/backend/tests/e2e-online.mjs
COUP_BACKEND_URL=http://127.0.0.1:8787 node apps/backend/tests/e2e-lifecycle.mjs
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
JAVA_HOME=$(/usr/libexec/java_home -v 21) ANDROID_HOME=/opt/homebrew/share/android-commandlinetools ./gradlew assembleDebug
# Output: apps/android/app/build/outputs/apk/debug/app-debug.apk
```
