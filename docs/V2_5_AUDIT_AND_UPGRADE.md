# Cờ Úp Việt 2.5.0 — Audit và nâng cấp

Ngày kiểm tra: 01/12/2026. Mốc đầu vào: `1ab645306624e9aecdb693104f284248ca9ee1b7` trên `main`.

## Thay đổi đã triển khai

| Mức | Phát hiện từ mã đầu vào | Bản sửa |
| --- | --- | --- |
| P1 | Socket cũ đóng có thể đánh dấu ghế vừa reconnect là offline | Kiểm tra tất cả kết nối đang mở của ghế, giữ nguyên deadline khi nhận sự kiện đóng lặp, giải phóng ghế chờ đã rời |
| P1 | Mã người chơi công khai có thể được dùng để xin lại ghế đang chơi | Khóa bí mật theo phòng/người chơi, chỉ trả trong payload của chính ghế đó; giữ khóa khi đổi màu tái đấu |
| P1 | Room đánh dấu kết quả đã ghi trước RPC; Lobby có INSERT OR IGNORE nhưng vẫn cộng Elo/thưởng lại khi lặp | Match ID bền vững, transaction SQLite cho toàn bộ kết quả/ví/Elo, lưu phản hồi và tự thử lại qua alarm |
| P1 | Người chờ ghép đầu tiên có thể không nhận được phòng sau khi người thứ hai được ghép | Lưu kết quả ghép cho cả hai trong SQLite trong 5 phút; lần poll sau và sau khi Lobby khởi động lại trả cùng phòng |
| P1 | Chấp nhận hòa hoặc reconnect có thể vượt qua mốc hết giờ/mất kết nối nếu alarm đến muộn | Áp dụng deadline đã hết trước thao tác, chọn sự kiện hết hạn sớm nhất, kiểm tra lại sau RPC tải hồ sơ |
| P1 | Phòng Ranked tạo trực tiếp có thể bỏ qua khóa 3 ván thường | Kiểm tra điều kiện mở Ranked ngay tại thao tác vào ghế |
| P1 | Cờ Úp chỉ còn Sĩ/Tượng bị xử hòa dù các quân đã lật có thể chiếu bí | Phân biệt hết lực tấn công theo thể thức; test thế Sĩ/Tượng chiếu bí thực tế |
| P2 | Lobby có thể không đồng bộ sau RPC lỗi; REST chậm có thể ghi đè bản tin WS mới | Retry đồng bộ qua alarm; client tự nối WS, HTTP fallback và loại phản hồi REST cũ |
| P2 | WebSocket room rớt khiến client đứng yên | Tự nối lại có backoff, giữ khóa ghế, bỏ sự kiện/kết quả từ phiên cũ, hiển thị trạng thái kết nối |
| P2 | Replay chọn lượt chưa nhận snapshot hoặc giữ snapshot ván trước | Chỉ duyệt lượt có dữ liệu, phân biệt ván bằng match ID và xóa bản ghi khi tái đấu |
| P2 | Trận kết thúc do xin thua/hết giờ không tăng số nước nên thiếu âm thanh và refresh hồ sơ | Nhận diện chuyển trạng thái kết thúc độc lập với số nước; tránh chạy hiệu ứng trong React updater |
| P2 | Dữ liệu WS sai kiểu có thể làm handler lỗi; đồng hồ không hợp lệ làm trạng thái lệch | Validate protocol và cấu hình tạo phòng/ghép trận |

## UI và tính năng mới

- Nút **Mời bạn** dùng chia sẻ native/Web Share hoặc clipboard; có link chọn chép thủ công nếu chia sẻ thất bại.
- Link `?room=CODE` mở Sảnh, kiểm tra phòng và hiển thị thể thức/đồng hồ/Elo trước khi nhận lời mời hoặc xem bàn.
- Link web dùng đúng máy chủ đang gửi lời mời kể cả khi trình duyệt lưu một server khác. Wrapper native tiếp tục dùng cấu hình backend của app.
- Hướng dẫn hiển thị đúng Cờ Úp hoặc Cờ Tướng. Chế độ giảm chuyển động tắt hiệu ứng lật/nhấp nháy.
- Giữ 9 bậc hiện có, huy hiệu mùa riêng, nhãn Casual/Bot không tính Elo và tắt thanh đánh giá khi online.

## Kiểm thử và quy trình

```bash
pnpm typecheck
pnpm test
pnpm build:web
pnpm --filter @co-up/backend dry-run
COUP_BACKEND_URL=http://127.0.0.1:8897 node apps/backend/tests/e2e-online.mjs
COUP_BACKEND_URL=http://127.0.0.1:8897 node apps/backend/tests/e2e-lifecycle.mjs
```

`pnpm test` nay chạy cả game-core, backend và frontend. Bộ backend dùng SQLite thật trong bộ nhớ với adapter Durable Object, kèm E2E HTTP/WebSocket trên Wrangler/workerd để kiểm tra runtime thật. Các test công bằng AI dùng cùng đồng hồ tìm kiếm để không nhầm biến động tải CPU với việc đọc mặt quân úp. Các bài chạy đủ sáu cấp có giới hạn thời gian phù hợp tổng ngân sách tìm kiếm.

CI và workflow triển khai chạy toàn bộ `pnpm test`. `pnpm build:web` đồng bộ asset tới backend, Apple và Android; các asset sinh lại vẫn được gitignore theo cấu trúc repo.

Kiểm tra trình duyệt: Chromium desktop 1440×1000, Chromium mobile 390×844 và WebKit mobile 390×844. Kiểm tra link mời, vào bàn, 90 ô chạm, không tràn ngang, không lỗi JavaScript; Chromium/WebKit kiểm tra thêm đi quân, lật/ăn quân, replay, ngắt socket rồi tự nối lại và kết thúc ván. Đây là WebKit/Chromium tự động trên macOS, không phải nghiệm thu Safari/Chrome trên điện thoại vật lý.

## Tương thích dữ liệu

- Giữ nguyên tên `GameRoomDO`, `LobbyDO` và toàn bộ migration trong `wrangler.jsonc`.
- Thêm `matches.result_json` qua ALTER TABLE bọc try/catch. Thêm bảng mới `match_assignments` bằng CREATE TABLE IF NOT EXISTS.
- Không tính lại kết quả cũ. Phòng cũ chưa có khóa được cấp khóa khi tải; socket đang gắn ghế vẫn được nhận lại trạng thái. Một thiết bị/tab đã đóng trước khi lưu khóa không thể xin lại ghế chỉ bằng playerId; cần mở phòng mới nếu không còn kết nối hợp lệ giữ khóa. Không nhận diện người chơi bằng mã công khai để vượt qua kiểm tra này.
- Khóa ghế là quyền nối lại một phòng trên thiết bị đã giữ khóa; không thay thế đăng nhập tài khoản trên toàn bộ REST API.

## Đề xuất tiếp theo

1. Xác thực phiên tài khoản cho mọi REST mutation, phân quyền riêng các API quản trị mùa giải/dọn dữ liệu. Hiện nhiều API vẫn nhận playerId từ client; khóa ghế chỉ bảo vệ quyền nối lại bàn đấu. Đây là ưu tiên trước khi dùng Elo/kinh tế cho giải có giá trị thực.
2. Lưu replay server theo match ID với chính sách thông tin quân úp theo thời điểm; phân trang lịch sử cá nhân. Không dựng replay bằng mặt quân đã lộ cuối ván cho phân tích quyết định lúc còn úp.
3. Phân tích sau ván dựa trên thông tin công khai, tách sai lầm chiến thuật khỏi bất định mặt quân; xử lý trong Worker để không chặn giao diện.
4. Bổ sung persistence cho hàng chờ chưa ghép (hiện vẫn trong RAM), đặt chỗ đúng hai người được ghép và triển khai quy tắc chống cày Elo. Kết quả ghép đã thành công trong bản này được lưu SQLite.
5. Benchmark AI ở ngân sách cố định trước khi thêm opening book/tablebase; không gán Elo đo đạc mới khi chưa có giải đấu đối chứng.

Chưa nghiệm thu binary native mới, thiết bị iOS/Android vật lý, chất lượng âm thanh nghe bằng tai, FPS trên thiết bị yếu hay backfill/recovery kết quả lỗi trước bản nâng cấp. Báo cáo không coi các mục này là đã qua.

## Cơ sở kỹ thuật

Room dùng blockConcurrencyWhile ở các đoạn chuyển trạng thái có RPC ra Lobby; kết quả Lobby dùng transactionSync. Đã đối chiếu [Durable Object State](https://developers.cloudflare.com/durable-objects/api/state/) và [SQLite-backed Durable Object Storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/).

## Danh sách file thay đổi

- `.github/workflows/ci.yml`
- `.github/workflows/deploy-cloudflare.yml`
- `README.md`
- `apps/backend/src/index.ts`
- `apps/backend/src/lobby-do.ts`
- `apps/backend/src/room-do.ts`
- `apps/backend/src/room-protocol.ts`
- `apps/backend/tests/e2e-lifecycle.mjs`
- `apps/backend/tests/e2e-online.mjs`
- `apps/backend/tests/helpers/cloudflare.ts`
- `apps/backend/tests/helpers/runtime.ts`
- `apps/backend/tests/room-lifecycle.test.ts`
- `apps/backend/tests/ws-client.mjs`
- `apps/backend/vitest.config.ts`
- `apps/web/src/App.tsx`
- `apps/web/src/components/ReplayBar.tsx`
- `apps/web/src/components/RoomInvite.tsx`
- `apps/web/src/hooks/useLobbyRooms.ts`
- `apps/web/src/net/apiClient.ts`
- `apps/web/src/net/roomInvite.ts`
- `apps/web/src/net/seatSession.ts`
- `apps/web/src/styles/theme.css`
- `apps/web/tests/room-invite-replay.test.ts`
- `apps/web/vitest.config.ts`
- `docs/MARKET_AND_ARCHITECTURE.md`
- `docs/V2_5_AUDIT_AND_UPGRADE.md`
- `docs/V2_UPGRADE_DESIGN.md`
- `package.json`
- `packages/game-core/src/rules.ts`
- `packages/game-core/src/types.ts`
- `packages/game-core/tests/elo-ranks-matchmaking.test.ts`
- `packages/game-core/tests/puzzles-and-ai.test.ts`
- `packages/game-core/tests/qa-pdf-audit.test.ts`
- `packages/game-core/tests/rules.test.ts`
