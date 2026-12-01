# Nâng cấp Studio v2.0 — UI/UX Hiện Đại, Bàn Cờ 3D, Thi Đấu & Kho Quà Tặng

## 1. Nghiên cứu Best Practices UI/UX Thị trường (Chess.com, Thiên Thiên Tượng Kỳ, Ziga, các ứng dụng cờ mobile, Lichess)

- **Zero-Scroll "Above the Fold" trên Mobile**: Trong một ván cờ, người chơi dành 90% thời gian nhìn bàn cờ. Bản v1 phải cuộn trang qua 3 card điều khiển mới thấy nửa dưới bàn cờ. Bản v2 đưa **toàn bộ không gian ván đấu vào đúng 1 màn hình `100dvh`**:
  - Topbar gọn 46px (Logo + nút chọn nhanh Chế độ/Độ khó + Ví Xu/Ngọc + chuyển 2D/3D + Âm thanh)
  - Dải Đối thủ 42px (Khung Avatar + Danh hiệu + Tên + Elo + Đồng hồ)
  - Sân khấu Bàn cờ trung tâm (Thanh Eval Bar bên trái + Bàn cờ 2D/3D giữ nguyên tỷ lệ `9/10` + hiệu ứng ăn quân)
  - Dải Người chơi 42px
  - Thanh thao tác ngón tay cái (Fitt's Law): `Ván mới`, `Đi lại`, `Gợi ý`, `Xoay`, `Biên bản`
  - Thanh Bottom Tab 5 mục chuẩn mobile (`Đấu`, `Thi Đấu`, `Sảnh`, `Kho Quà`, `Hồ Sơ`).
- **Desktop / macOS / iPad Layout**:
  - Rail điều hướng trái cố định (crest, 5 tab với icon SVG sắc nét, ví Xu/Ngọc, trạng thái Cloudflare Online).
  - Sân khấu bàn cờ giữa màn hình + thanh Replay Scrubber `⏮ ◀ ▶ ⏭`.
  - Cột Inspector bên phải gom gọn theo tab (`Điều khiển` | `Quân cờ` | `Biên bản & Chat`) — loại bỏ cảm giác dàn trải nhiều thẻ chồng lên nhau.
- **Chuyển đổi Bàn cờ 2D / 3D**:
  - Mặc định 2D sắc nét không méo phối cảnh khi đánh nhanh.
  - Chế độ **3D Nổi (`perspective(1200px) rotateX(22deg)`)** với gờ gỗ vát cạnh, quân cờ đúc khối 3D có viền dày, đổ bóng mặt bàn, nhấc cao quân đang chọn (`translateZ(14px)`), hiệu ứng lật quân 3D không trung, và **90 ô chạm nằm trong cùng mặt phẳng 3D** giúp bấm cực chuẩn không lệch parallax.
- **Hiệu năng Canvas 2D**:
  - Cache nền gỗ/đá + đường lưới vào `OffscreenCanvas` / canvas đệm theo `(boardSkin, flipped, width, height)` và ghi nhớ bằng `React.memo` để tốc độ vẽ lại đạt `< 0.5ms`.
- **Thanh Thế Trận Công Bằng (Eval Bar)**:
  - Chỉ tính trên thông tin công khai (tuyệt đối không đọc mặt quân úp), tự động tắt khi đấu Online xếp hạng để giữ công bằng thi đấu.
- **Hệ thống Thi Đấu & Kho Quà Tặng (Retention Loop)**:
  - **9 Bậc Xưng Danh Việt Nam**: `Tân Binh` → `Kỳ Đồng` → `Kỳ Sĩ` → `Kỳ Thủ` → `Kiện Tướng` → `Đại Kiện Tướng` → `Cao Thủ` → `Đại Sư` → `Kỳ Thánh` (kèm danh hiệu `Vô Địch Mùa X` theo từng mùa giải).
  - **3 Giải Đấu Arena**: `Cúp Cờ Chớp Hoàng Hôn (5+3)`, `Đấu Trường Cờ Nhanh Việt Nam (10+5)`, `Giải Cao Thủ Ẩn Quân (10+5 · chỉ người ăn thấy)` lưu bảng điểm & chuỗi thắng trên Cloudflare SQLite.
  - **Kho Quà Tặng**: Điểm danh 7 ngày, Nhiệm vụ hằng ngày, Rương Kỳ Thủ (200 Xu), và 17 vật phẩm trang trí (Mặt bàn, Bộ quân 3D, Khung Avatar, Hiệu ứng ăn quân) trang bị trực tiếp lên bàn cờ.
