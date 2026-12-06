# 02. Hướng Dẫn Sử Dụng / Interactive User Guide — ATELIER CANVAS PRO

> **Hướng Dẫn Tương Tác Từng Bước (VI / EN)** · Bao quát toàn bộ điều khiển sân khấu WebGL2, 4 pha biên đạo Wave 18 Living Atelier, camera 2.5D Z-Stack, quy trình shader/wipe, Phòng Lab xác minh và bảng phím tắt.

---

## 1. Làm Quen Bố Cục Studio / Studio Workspace Orientation

Khi mở ứng dụng ở trạng thái mặc định (**Daylight Studio `#F3F5F9`**), giao diện được chia thành 5 khu vực không chồng chéo (kiểm chứng `0px` overflow trên cả desktop `1440x900` và mobile `390x844`):

1. **Thanh Điều Hướng Trên Cùng (`Top Header Bar`)**:
   - **Bên trái**: Biểu tượng `ATELIER PRO` + nút `Undo` (`Ctrl+Z`) / `Redo` (`Ctrl+Shift+Z`).
   - **Ở giữa**: Bộ thu phóng (`-`, phần trăm zoom, `+`, `Fit` / `Vừa`) và nút cuộn nhanh **`CRDT & OKLCH Labs`** (`Phòng Lab CRDT`) xuống tầng thí nghiệm bên dưới.
   - **Bên phải**: `Variants` (Ma trận 144 biến thể), `Compile` (Trình biên dịch W3C DTCG), **`Docs`** (`Tài liệu` — trình đọc hồ sơ kỹ thuật này), bật/tắt con trỏ đồng nghiệp CRDT (`Users`), chuyển chế độ **Daylight <-> Dark Room**, đổi ngôn ngữ **`EN / VI`**, và nút **`Export`**.
2. **Thanh Công Cụ Dọc Bên Trái (`ToolDock`, `48px`)**: Gồm 11 công cụ vector & bố cục (`Select V`, `Hand H`, `Pen P`, `Image I`, `Frame F`, `Rect R`, `Ellipse O`, `Text T`, `Button B`, `Glass G`, `Line L`), nút tải ảnh cục bộ (`PNG/JPG/WebP/SVG`) và nút đóng/mở thanh lớp `Layers`.
3. **Thanh Rail Trái (`LeftStudioRail`, `208px`)**: Hai tab `Layers` (cây vector `1080x640` cho phép chọn, ẩn/hiện `Eye`, khóa `Lock`) và `OKLCH` (bảng 6 swatch chuẩn studio có nhãn `IN` hoặc `CLIP` sRGB gamut). Cuối rail hiển thị trạng thái `LWW CRDT L:n · nT`.
4. **Sân Khấu Lai WebGL2 Trung Tâm (`AtelierWorkbenchCanvas`)**: Gồm 2 thanh điều khiển mỏng (GPU Shader Bar + Living Atelier Session Bar) phía trên khung vẽ vô hạn kèm thước đo pixel `20px` (trên/trái), thanh HUD trạng thái, góc chân dung họa sĩ **Linh · Artist**, tọa độ con trỏ và bộ **GPU Pixel Eyedropper + RGB Histogram**.
5. **Bảng Thuộc Tính Phải (`RightStudioInspector`, `256px`)**: Gồm thanh kéo **Optical Wipe**, tham số **Cubic Bezier `t`**, bộ chọn **Boolean CSG** kèm `IoU%` và diện tích `px2`, thẻ kiểm định **WCAG + APCA**, và 3 nút mở nhanh các studio chuyên sâu.

---

## 2. Điều Khiển Sân Khấu WebGL2 & Thanh Chia Wipe / GPU Stage & Wipe Controls

### Bước 1: Chuyển Đổi 4 Procedural GPU Shaders & 4 Bảng Màu
Trên thanh **Shader Studio Bar** (ngay dưới Header):
- Bấm `Mesh` (**Mesh Gradient Warp**), `Irid` (**Liquid Thin-Film Iridescence**), `Caustic` (**Liquid Glass Refract**), hoặc `SDF` (**Kinetic Dot-Orbit / Boolean SDF**) để thay đổi thuật toán fragment shader theo thời gian thực.
- Trên màn hình rộng (`>= 1536px`), bấm 4 nút tròn bảng màu (**Obsidian Electric**, **Swiss Vermilion**, **Kyoto Jade**, **Iridescent Pearl**) hoặc bấm bất kỳ swatch OKLCH nào ở thanh Rail Trái để đổi màu chủ đạo ngay lập tức.
- Bấm biểu tượng **Play / Pause** (hoặc phím `Shift+Space`) để tạm dừng hoặc chạy tiếp đồng hồ shader. Ở bên cạnh là chỉ báo hiệu năng thực **`60 FPS · x.xms | GPU/SW`**.

### Bước 2: Kéo Thanh Chia Optical Wipe (`VECTOR | GLSL` hoặc `VECTOR | APCA`)
- Kéo tay cầm **`VECTOR | GLSL`** ngay trên artboard (từ `12%` đến `88%`) hoặc kéo thanh **`Optical Wipe`** trong bảng DCC Inspector bên phải.
- **Bên trái thanh chia**: Nền vector kiến trúc nguyên bản (`Raw Vector Base`).
- **Bên phải thanh chia**: Lớp shader GLSL trực tiếp, hoặc khi bật nút **`Heatmap`** (`APCA`) sẽ chuyển sang bản đồ nhiệt tương phản cảm nhận với các đường đồng mức `AA 4.5:1 / AAA 7.0:1 / APCA Lc 75`.

### Bước 3: Tương Tác Trực Tiếp Với Đường Cong Bezier & Boolean CSG
- **Kéo điểm Bezier**: Nắm và kéo 2 điểm neo vuông trắng-tím (`P0`, `P3`) hoặc 2 điểm điều khiển tròn cyan (`P1`, `P2`) ngay trên nửa trái artboard. Đường cong de Casteljau, tay đòn tiếp tuyến nét đứt, điểm giữa `B(0.5)` và nhãn độ dài cung `L=...px` cập nhật ngay lập tức.
- **Điều chỉnh tham số `t`**: Kéo thanh `Cubic Bezier t` (`0.00 -> 1.00`) trong Inspector phải để quan sát tọa độ `B(t)` và vector tiếp tuyến đơn vị `T(t)`.
- **Chuyển phép toán Boolean CSG**: Bấm `Union`, `Subtract`, `Intersect` hoặc `Exclude` trên thanh trên cùng hoặc Inspector phải. Cả hình khối SDF trên GPU lẫn số liệu diện tích `px2` và chỉ số chồng lấn `IoU%` sẽ đổi đồng bộ.

### Bước 4: Chuyển Chế Độ Xem & Thám Hiểm 2.5D Z-Stack
- **`Dark Room` / `Daylight`**: Chuyển nền giấy sáng `#F3F5F9` sang phòng tối `#0A0B10` đồng bộ toàn bộ chrome giao diện.
- **`2.5D Explode`**: Kích hoạt chế độ phối cảnh 3D isometric trên chính WebGL2 canvas hiện tại:
  - **Kéo chuột trên sân khấu**: Xoay quỹ đạo camera 2.5D (`pitch 8..62 deg`, `yaw -52..+52 deg`).
  - **Thanh trượt `Z-DEPTH` (`0%..100%`)**: Tách rời hoặc ép sát 4 tầng (`Z+0 Shader`, `Z+44 Vector Surface`, `Z+88 Boolean SDF Mesh`, `Z+132 Auto-Layout & CTA`).
  - **Nút Reset (`RotateCcw`)**: Trả góc nhìn 2.5D về mặc định (`pitch 34 deg`, `yaw -22 deg`, `explode 82%`).
- **`Wire` (`CAD Wireframe`)**: Hiển thị lưới tam giác tessellation và đường chéo CAD X-Ray.
- **`Grid` & `Smart Guides`**: Bật/tắt lưới vẽ và đường gióng đo khoảng cách coral (`48px`, `42px`).

### Quy Luật Cuộn & Thu Phóng (Anti-Scroll-Trap Navigation)
- **Cuộn chuột bình thường (`Wheel`)**: Cuộn trang dọc tự nhiên xuống khu vực **CRDT & OKLCH Labs** bên dưới (tuyệt đối không khóa cuộn trang).
- **Giữ `Ctrl` / `Cmd` / `Alt` + Cuộn chuột**: Thu phóng artboard tại đúng vị trí con trỏ.
- **Chọn công cụ `Hand (H)` hoặc giữ chuột giữa**: Kéo di chuyển (pan) artboard trong không gian vô hạn.

---

## 3. Điều Phối Wave 18 Living Atelier / Directing Living Atelier Choreography

Thanh **Living Atelier Session Bar** (ngay phía trên khung vẽ) cho phép bạn điều khiển trực tiếp 4 pha biên đạo của họa sĩ **Linh · Artist**:

1. **Chọn pha thủ công**: Bấm một trong 4 nút pha:
   - **`Sketch Pass` (`Phác Thảo Bố Cục`)**: Đưa thanh wipe về `50%`, hiện lưới tỷ lệ vàng `PHI 1:1.618`, cung Fibonacci và nét phác vàng/graphite.
   - **`Shader Paint` (`Vẽ Shader Trực Tiếp`)**: Đưa thanh wipe về `42%`, vẽ dải lụa phát sáng cyan/gold kèm hạt sắc tố lấp lánh và sóng caustic tương tác trực tiếp với GPU shader.
   - **`Light Sculpt` (`Điêu Khắc Ánh Sáng`)**: Giữ thanh wipe ở `42%`, kích hoạt giàn đèn softbox trên cao với thước đo độ xoay `+-52 deg` và nón ánh sáng thể tích.
   - **`Gallery Sign` (`Ký Tên Tác Phẩm`)**: Đưa thanh wipe về `41%`, hiện khung vàng bảo tàng `01 / 01`, nét ký thư pháp chạy dần và dấu ấn vàng xoay guilloche.
2. **Bật/tắt `Auto-Cycle` (`Tự động`)**: Khi bật, hệ thống tự động luân chuyển mượt mà qua 4 pha theo chu kỳ 34 giây (`8.5s -> 9.0s -> 8.5s -> 8.0s`). Khi tắt, studio dừng cố định tại pha bạn chọn để quan sát kỹ từng lớp hiệu ứng.
3. **Theo dõi thông số `RIG` & Vignette**: Góc trên phải hiển thị chân dung động của **Linh · Artist** kèm thanh áp lực ngòi bút (`P %`) và góc đèn (`deg`).

---

## 4. Phòng Thí Nghiệm Kiến Trúc & Các Studio Mở Rộng / Deep Labs & Lazy Modals

Cuộn xuống phía dưới (hoặc bấm **`CRDT & OKLCH Labs`** trên thanh tiêu đề) để tương tác với 4 phòng thí nghiệm xác minh toán học:

1. **Card 1 — 6-Writer `.NET 10` ETag 409 Race & LWW-Element-Set CRDT**:
   - Bấm **`Run 6-Writer Race`** để mô phỏng 6 peer (`peer-linh`, `peer-minh`, `peer-an`, `peer-khoa`, `peer-vy`, `peer-nam`) cùng gửi `PUT` với cùng một `If-Match`. Quan sát chính xác **1 peer `200 OK`** và **5 peer `409 Conflict`**, đồng thời kiểm chứng `Forward === Reversed (0 divergence)` của tập `LWW-Element-Set`.
2. **Card 2 — OKLCH sRGB Gamut Clipper & APCA Lc**:
   - Kéo 3 thanh trượt `L (0.10..0.95)`, `C (0.00..0.38)`, `H (0..355 deg)`. Nếu màu vượt ngoài dải sRGB, hệ thống sẽ hiện cảnh báo `CLIP C->...` và tự động ép Chroma giữ nguyên Lightness/Hue.
   - Xem tức thì điểm tương phản `Lc` và `WCAG` trên cả nền sáng `#F4F6FA` và nền tối `#0A0B10`. Bấm **`Apply to Canvas`** để bơm trực tiếp màu vừa tính lên GPU shader và design token của artboard.
3. **Card 3 — Bezier de Casteljau, Ma Trận Affine 2D & Boolean CSG**:
   - Xem độ dài cung chính xác đến 4 chữ số thập phân kèm sai số tách `split err`, kéo thanh **Affine Rot (`0..180 deg`)** để kiểm tra ma trận hợp thành và khả nghịch, bấm vào 4 thẻ `union/subtract/intersect/exclude` để đổi phép Boolean trực tiếp trên sân khấu.
4. **Card 4 — W3C DTCG Multi-Platform Token Compiler**:
   - Chuyển nhanh giữa `CSS`, `TS`, `Swift`, `Kotlin` để xem trước mã nguồn biên dịch từ token hiện tại, hoặc mở các hộp thoại đầy đủ:
     - **`Variants` (`144-Cell Matrix`)**: Kiểm toán WCAG 2.1 trên 144 ô biến thể, bấm **Auto-Fix** từng ô hoặc toàn bộ ma trận lên 100% PASS và sao chép mã React 19 CVA / SwiftUI.
     - **`Compile` (`Token Compiler Modal`)**: Chỉnh sửa W3C JSON, kiểm tra 5 cặp tương phản WCAG và tải mã 4 nền tảng.
     - **`Export`**: Xuất SVG sạch, Pure CSS, React+Tailwind, hoặc dự án `.atelier.json`.
     - **Command Palette (`Ctrl+K` / `Cmd+K`)**: Tìm và chạy lệnh nhanh bằng bàn phím.

---

## 5. Bảng Phím Tắt Đầy Đủ / Complete Keyboard Shortcuts

| Phím Tắt / Shortcut | Chức Năng / Action |
| :--- | :--- |
| `V` / `H` / `P` | Select / Hand Pan / Vector Bezier Pen |
| `R` / `O` / `T` / `B` / `G` / `L` | Rectangle / Ellipse / Text / UI Button / Glass Card / Vector Line |
| `1` / `2` / `3` / `4` | 2D Studio / Toggle CAD Wireframe / Toggle APCA Heatmap / Toggle 2.5D Z-Stack |
| `Shift + Space` | Tạm dừng / Tiếp tục GPU Shader & Living Atelier (`Play / Pause`) |
| `Shift + R` | Đặt lại khung nhìn (`Fit Screen`, `Wipe 50%`, thoát `2.5D`) |
| `Shift + L` | Chuyển ngôn ngữ giao diện `EN <-> VI` |
| `Ctrl + Z` / `Ctrl + Shift + Z` | Hoàn tác (`Undo`) / Làm lại (`Redo`) |
| `Ctrl + K` (hoặc `Cmd + K`) | Mở / Đóng bảng lệnh nhanh (`Command Palette`) |
| `Ctrl / Alt + Scroll` | Thu phóng canvas theo vị trí con trỏ (giữ cuộn trang tự nhiên) |
| `Escape` | Đóng tất cả hộp thoại (Docs Drawer, Variant Matrix, Token Compiler, Export, Command Palette) |
