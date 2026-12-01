# Báo cáo Phân tích Thị trường, Mã nguồn Mở & Kiến trúc Hệ thống — Cờ Úp Việt

## 1. Phân tích Báo cáo Gốc (`Cờ Úp Việt — Bản mẫu bàn cờ` v7 trên Muse.ai)

Báo cáo gốc (`/tmp/muse_app/index.html`, 1.478 dòng) là một bản mẫu single-file HTML/CSS/JS hoàn chỉnh tập trung vào trải nghiệm Cờ Úp chuẩn Việt Nam:

### Điểm mạnh cần kế thừa 100%
- **Thẩm mỹ sơn mài & giấy dó Việt Nam**: Bảng màu `--bg: #f4ecdb`, `--panel: #fffaf0`, `--board: #eccf95`, `--frame: #7c4a1e` (kèm rãnh gỗ bao quanh `::before`), `--red-deep: #8c2716`, `--black: #26231f`, hỗ trợ Dark Mode (`prefers-color-scheme: dark`).
- **Quân cờ chạm khắc nổi 3D**: Dùng `"Noto Serif SC"` / `"Songti SC"` đậm nét (`font-weight: 900`) với bóng sáng mép dưới tạo cảm giác khắc chìm vào mặt ngà; quân úp dùng họa tiết caro chéo viền vàng (`#d9b25f`) + hình thoi lồng giữa (`::after`) + hiệu ứng `flipIn` (`rotateY(90deg)` → `0`).
- **Sửa lỗi thực chiến trên iOS WebView**: Chuyển từ `<svg>` sang **Canvas 2D** (`900×1000` logical space, scale theo `devicePixelRatio` + `ResizeObserver` + `document.fonts.ready`) để tránh lỗi mất lưới bàn cờ trên WKWebView iOS.
- **Bộ luật chuẩn Việt Nam & UX chống hòa nhầm**:
  - Sĩ đã lật đi khắp bàn; Tượng đã lật qua sông.
  - 2 chế độ ăn quân úp (`Lật quân ăn` và `Không lật quân ăn`), nâng cấp thêm chế độ thứ 3 chuẩn giải đấu/Ziga (`Chỉ người ăn thấy`).
  - Hộp cảnh báo **trước khi đi** (`previewOutcome`) cho luật 60 nước (120 lượt), lặp thế cờ 3 lần, hết quân chiếu bí, và ngoại lệ xử thua **chiếu dai** (perpetual check).
  - Thanh chọn cấp độ bot lớn đặt ngay trên bàn cờ (giải quyết lỗi khó bấm `<select>` trên mobile).

### Hạn chế của bản mẫu v7 cần nâng cấp
1. **Chưa có chơi Online / Anti-cheat**: State ván đấu nằm toàn bộ ở client (người chơi có thể inspect DOM/JS xem trước quân úp). Cần server authoritative che giấu hoàn toàn danh tính quân úp trước khi lật.
2. **AI bản mẫu chạy trên main thread**: Minimax depth 1–3 chưa có Information-Set Belief Evaluation (tính kỳ vọng từ tập quân úp còn lại), chưa có Quiescence Search, Transposition Table (Zobrist), chưa chạy Web Worker.
3. **Thiếu tính năng giữ chân & thi đấu**: Chưa có đồng hồ đếm ngược (5+3, 10+5, 15+10), Elo & Bảng xếp hạng, Phòng chờ / Ghép nhanh / Mã mời 6 ký tự, Chế độ Khán giả (Spectate), Cờ Thế Cờ Úp, Xuất/Nhập Jieqi FEN & lịch sử JSON để phân tích, Âm thanh bàn cờ gỗ & Rung phản hồi (Haptic).
4. **Chưa đóng gói thành app native** cho macOS, iPhone/iPad (iOS) và Android.

---

## 2. Khảo sát Thị trường App & Web Cờ Úp

| Nền tảng | Nền tảng hỗ trợ | Điểm nổi bật | Điểm yếu / Khoảng trống |
|---|---|---|---|
| **Ziga (zigavn.com)** | Web, iOS, Android | Giao diện thiền tối giản, đa nền tảng chung tài khoản, ghép bàn Elo chuẩn, không ép nạp tiền | Chưa có bản macOS desktop native tối ưu bàn phím, ít chế độ Cờ Thế Cờ Úp |
| **Ứng dụng cờ mobile truyền thống** | iOS, Android, Web | Đồ họa Á Đông sang trọng, phân cấp Cờ nhanh / Cờ chậm / Cờ chớp, huy chương & xem lại trận hay | Giao diện nhiều popup sự kiện, thiếu công cụ phân tích Jieqi FEN |
| **ZingPlay** | Android, iOS, PC | Cộng đồng cực đông, nhiều giải đấu, kết nối bạn bè nhanh | Nặng tính giải trí/tiền ảo (vàng), chưa tập trung trải nghiệm kỳ thủ thuần túy |
| **Cờ Thủ** | Android, iOS | Ổn định, nhiều phòng bình dân đến cao thủ | UI cũ, thiếu Dark Mode và phân tích chuyên sâu |
| **ClubXiangqi (CXQ)** | Web, Mobile | Lâu đời, cộng đồng cao thủ Việt rất mạnh, hỗ trợ Fast Tour & hồ sơ Elo chi tiết | Giao diện cổ điển cũ, trải nghiệm mobile chưa mượt |
| **Xiangqi.com** | Web, iOS, Android | Tốc độ nhanh, giao diện quốc tế hiện đại, học thế cờ & AI | Trọng tâm chính là Cờ Tướng mở, Cờ Úp chưa là chủ đạo |
| **Mistboard (mistboard.com)** | Web | Tích hợp PikaJieQi WASM cực mạnh, đúng chuẩn Information-Set | Chỉ là web tiếng Anh, chưa có app native iOS/Android/macOS |

---

## 3. Phân tích Các Repository Mã nguồn Mở Liên quan

1. **`Velithia/JieqiBox`** (Tauri + Vue 3 + TypeScript): Chuẩn hóa **Jieqi FEN** và **Jieqi JSON Notation** (`xxxxkxxxx/... w R2A2C2P5N2B2r2a2c2p5n2b2 0 1`, `X`/`x` cho quân úp, pool quân úp còn lại). Chúng ta kế thừa chuẩn FEN này để có thể xuất ván đấu sang JieqiBox / PikaJieQi phân tích.
2. **`brianhliou/pikafish-jieqi-wasm`** & **`brianhliou/mistboard`**: Chỉ ra 2 bug kinh điển của engine Cờ Úp:
   - Không được để engine nhìn trộm mặt quân úp trong search (Information-Set / Belief evaluation).
   - Phải xử lý chuẩn xác chiếu hết đằng sau nước đi quân úp và kiểm tra dừng search theo `movetime` trong `qsearch`.
3. **`arthuryangcs/mist-jieqi`**: Chuẩn hóa nguyên tắc **Information Perspective** (mỗi bên và khán giả chỉ nhận thông tin công khai hợp lệ; chế độ ăn quân úp giấu mặt chỉ tiết lộ cho người ăn hoặc giấu tới hết ván).
4. **`official-pikafish/Pikafish` & `fairy-stockfish/Fairy-Stockfish`**: Tham chiếu cấu trúc Zobrist Hash, MVV-LVA, Quiescence Search, và bảng điểm vị trí (Piece-Square Tables).
5. **`Oldcircle/Xiangqi` & `shirne/chinese_chess`**: Tham chiếu UX bàn cờ mobile, âm thanh gỗ, và cơ chế đánh dấu nước đi cuối.

---

## 4. Kiến trúc Đề xuất & Triển khai (`co-up-viet`)

### A. Monorepo Structure
```text
co-up-viet/
├── packages/game-core/     # Luật Cờ Úp chuẩn, Sanitizer chống gian lận, Belief Alpha-Beta AI, Jieqi FEN, Cờ Thế, Elo
├── apps/backend/           # Cloudflare Workers (Hono) + SQLite Durable Objects (LobbyDO, GameRoomDO) + Static Assets
├── apps/web/               # React 19 + Vite + Canvas 2D + Web Worker AI + Web Audio SFX + Native Bridges
├── apps/apple/             # SwiftUI Multiplatform (macOS 14+ & iOS/iPadOS 17+) + WKURLSchemeHandler + Haptics/Share
├── apps/android/           # Kotlin Native WebViewAssetLoader + Material/Edge-to-Edge + Vibrator Haptics + Share Intent
└── scripts/                # Đồng bộ web dist sang backend/apple/android + sinh App Icons
```

### B. Backend Online trên Cloudflare (Serverless, Miễn phí/Chi phí cực thấp, Độ trễ thấp)
- **Cloudflare Workers + Hono** phục vụ cả REST API, WebSocket upgrade và Web PWA Assets trên cùng 1 origin.
- **`GameRoomDO` (SQLite-backed Durable Object + WebSocket Hibernation)**:
  - Mỗi phòng 6 ký tự (`ABC123`) là 1 Durable Object độc lập.
  - Danh sách quân úp thật được xào ngẫu nhiên bằng `crypto.getRandomValues` bên trong DO và lưu trong SQLite nội bộ.
  - **Chống gian lận tuyệt đối**: Mỗi khi broadcast state qua WebSocket, server gọi `sanitizeStateForViewer(state, seat)` — gán `type = null` cho mọi quân úp đang sống (và quân úp bị ăn theo luật `flip` / `capturer` / `hide`). Client không bao giờ nhận được mặt quân úp chưa phép.
  - **Đồng hồ & Xử thua rớt mạng chuẩn**: Dùng `ctx.storage.setAlarm()` của Durable Object để tự động xử hết giờ (flag-fall) hoặc hết 60s grace-period khi người chơi mất kết nối.
- **`LobbyDO` (SQLite-backed Durable Object)**:
  - Lưu hồ sơ người chơi (`players`), bảng xếp hạng Elo (`leaderboard`), lịch sử trận đấu (`matches`), danh sách phòng công khai (`rooms`), và hàng đợi ghép nhanh (`matchmake`) đẩy sự kiện realtime qua `/ws/lobby`.

### C. Đóng gói Đa nền tảng (macOS, iOS, Android)
- **Canvas 2D Core UI** dùng chung 100% giữa Web, macOS, iOS, Android — đảm bảo đồng bộ pixel-perfect, không bị lỗi SVG trên WKWebView iOS như bản v3 trước đó.
- **macOS (`CoUpViet-macOS`)**: SwiftUI app với MenuBar lệnh bàn cờ (`⌘N`, `⌘Z`, `⌘F`, `⌘L`), custom scheme `coup://app/` chạy offline hoàn toàn với bot/2 người và kết nối `https/wss` tới Cloudflare khi đấu Online.
- **iPhone / iPad (`CoUpViet-iOS`)**: SwiftUI + WKWebView full safe-area, tích hợp `UIImpactFeedbackGenerator` rung phản hồi khi ăn quân/chiếu tướng và `UIActivityViewController` chia sẻ mã phòng.
- **Android (`apps/android`)**: Kotlin + `WebViewAssetLoader` (load an toàn qua `https://appassets.androidplatform.net/`), `Vibrator` haptic, `Intent.ACTION_SEND` chia sẻ mã phòng, xử lý nút Back hệ thống.
