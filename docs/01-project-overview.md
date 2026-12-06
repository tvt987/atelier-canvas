# 01. Tổng Quan Dự Án / Project Overview — ATELIER CANVAS PRO

> **Hồ Sơ Kỹ Thuật Song Ngữ (VI / EN)** · **ATELIER CANVAS PRO v7.0** (Wave 11 WebGL2 Hybrid Kernel + Wave 18 Living Atelier Choreography) · Tác giả: **Trương Văn Tình** (`github.com/tvt987`)

---

## 1. Bài Toán Thực Tế & Bối Cảnh Nghiệp Vụ / Real-World Domain Problem

### Tiếng Việt
Trong quy trình phát triển sản phẩm số hiện đại (tương tự Figma, Linear và Framer), đội ngũ thiết kế và kỹ sư thường đối mặt với bốn nút thắt nghiêm trọng:

1. **Lệch chuẩn thiết kế đa nền tảng (Cross-Platform Token Drift)**: Khi một hệ thống màu sắc, khoảng cách, bo góc và typography phải được duy trì đồng thời trên Web (Tailwind CSS v4), TypeScript/React, iOS (SwiftUI) và Android (Jetpack Compose), việc sao chép thủ công gây sai lệch giao diện và vỡ chế độ sáng/tối.
2. **Hồi quy tương phản thầm lặng (Silent Accessibility Regressions)**: Một hệ thống thiết kế gồm 3 thành phần cốt lõi (`Action Button`, `Status Badge`, `Metric Input Field`) x 4 biến thể x 3 kích thước x 4 trạng thái tạo thành **144 ô giao diện**; chỉ cần đổi màu chủ đạo là hàng chục trạng thái `hover` hoặc `disabled` lập tức rớt chuẩn **WCAG 2.1 AA/AAA** và **APCA Lc**.
3. **Nghịch lý đồng bộ thời gian thực (Collaboration vs Write-Safety Paradox)**: Người dùng cần độ trễ đồng bộ đa tab gần như bằng 0 (`<5ms`) ngay cả trên bản tĩnh (GitHub Pages không cần backend), nhưng khi lưu lên máy chủ doanh nghiệp `.NET 10`, hai luồng ghi đồng thời không bao giờ được ghi đè mất dữ liệu của nhau.
4. **Hiệu năng đồ họa GPU trong trình duyệt**: Các công cụ vẽ vector, shader sinh động (procedural GLSL), cắt hình Boolean CSG và tách lớp 2.5D Z-Stack thường gây nghẽn CPU/GPU trên máy yếu hoặc môi trường headless SwiftShader nếu không có kiến trúc zero-allocation và điều tiết khung hình thông minh.

### English
Modern design-engineering teams shipping Figma-class digital products face four persistent architectural bottlenecks:

1. **Multi-Platform Token Drift**: Maintaining unified color ramps, spacing grids, border radii, elevations, and typography across Web (Tailwind CSS v4), TypeScript/React, iOS (SwiftUI), and Android (Jetpack Compose) manually introduces silent drift and broken theme polarity.
2. **Hidden Contrast Regressions**: Across **3 core UI primitives** (`Action Button`, `Status Badge`, `Metric Input Field`) x **4 variants** x **3 sizes** x **4 interaction states** = **144 matrix cells**, a single brand accent change can silently break **WCAG 2.1/2.2** and **APCA W3 (`0.0.98G-4g`)** readability thresholds.
3. **The Dual Collaboration Paradox**: Designers expect sub-5ms multi-tab live collaboration even in zero-backend static hosting, while enterprise persistence demands strict optimistic concurrency control (`ETag` / `If-Match` / `409 Conflict`) so concurrent edits never cause lost updates.
4. **Browser GPU & Software-Renderer Stalls**: Combining real-time procedural GLSL shaders, interactive Bezier vector splines, Boolean SDF visualizers, and 2.5D Z-Stack inspection often collapses frame rates on constrained GPUs or headless SwiftShader unless built with zero-allocation loops and strict GPU power-gating.

---

## 2. Mục Tiêu Hệ Thống / System Goals

| Mục Tiêu / Goal | Tiêu Chí Định Lượng / Quantitative Target | Cơ Chế Thực Thi Trong Codebase / Codebase Mechanism |
| :--- | :--- | :--- |
| **Zero-FBO Hybrid GPU Rendering** | 1 persistent WebGL2 canvas, 5 GLSL ES 3.00 shaders, 4,896 tris / 12 draw calls | `src/graphics/AtelierGpuStage.tsx` + `src/graphics/atelierGpuShaders.ts` |
| **Mathematical FE <-> BE Parity** | 100% deterministic match (`< 1e-8` tolerance) across TS and C# `.NET 10` | Shared `tests/golden_vectors.json` (`schemaVersion: 11.0.0`), Vitest + xUnit |
| **Real-Time Multi-Tab CRDT + 409 Guard** | `<5ms` BroadcastChannel sync + atomic 1x `200 OK` / 5x `409 Conflict` | `src/engines/collabSyncEngine.ts`, `src/engines/crdtEngine.ts`, `DocumentSnapshotStore.cs` |
| **Automated Accessibility Remediation** | 144 cells audited live; 1-click Auto-Fix to 100% WCAG AA/AAA compliance | `src/engines/componentVariantEngine.ts`, `ComponentVariantAuditor.cs`, `colorScience.ts` |
| **Zero-Lag Living Studio Experience** | 60 FPS GPU / paced SwiftShader, 0 heap allocs per frame, 0% GPU when paused | `src/engines/studioActivityDirector.ts` + `src/components/LivingArtistOverlay.tsx` |
| **Strict Security & Lean T=0 Startup** | Strict OWASP CSP (`script-src 'self'`), 0 `dangerouslySetInnerHTML`, lazy modals | `index.html`, `nginx.conf`, `vite.config.ts` `manualChunks` + `React.lazy` |

---

## 3. Tính Năng Chủ Lực / Flagship Capabilities

### 3.1 Single-Pass WebGL2 Vector, Shader & Optical Wipe Stage
- **Daylight Studio (`#F3F5F9`) <-> Obsidian Dark Room (`#0A0B10`)**: Chuyển đổi tức thì giữa giấy vẽ kiến trúc ban ngày và phòng tối studio với lưới milimet 24px/120px đồng bộ theo zoom/pan.
- **OpticalBrdfWipeShaderGLSL**: Thanh kéo chia màn hình một lượt (single-pass, không tốn bộ nhớ FBO) so sánh trực tiếp **Raw Vector Base** (bên trái) với **Live Procedural Shader** (bên phải: `Mesh Warp`, `Iridescence`, `Caustic Glass`, `SDF Raymarch`) hoặc **APCA Perceptual Contrast Heatmap**.
- **Interactive 2.5D Z-Stack Exploder**: Tách 4 tầng độ cao (`Z+0 Shader`, `Z+44 Vector Surface`, `Z+88 Boolean SDF Mesh`, `Z+132 Auto-Layout & CTA`) trong không gian phối cảnh 3D (`mat4Perspective`), hỗ trợ xoay quỹ đạo (pitch `8..62 deg`, yaw `-52..+52 deg`) và thanh trượt `Z-DEPTH (0%..100%)` trên cùng một WebGL2 canvas duy nhất không bao giờ unmount.

### 3.2 Parametric Geometry Kernel & Boolean CSG
- **Cubic Bezier de Casteljau Workbench (`src/engines/geometryKernel.ts`)**: Kéo trực tiếp 2 điểm neo `P0, P3` và 2 tay đòn tiếp tuyến `P1, P2` ngay trên artboard; tính toán tức thì điểm giữa `B(t)`, vector tiếp tuyến đơn vị `T(t)`, phép tách đường cong de Casteljau và độ dài cung bằng **tích phân cầu phương Gauss-Legendre 5 điểm trên 16 đoạn con (80 điểm lấy mẫu)** đạt sai số `< 1e-12`.
- **Boolean SDF & Analytical CSG**: Chuyển đổi tức thì giữa **Union (Hợp)**, **Subtract (Trừ)**, **Intersect (Giao)** và **Exclude (Loại)** trên cả GPU shader (`BOOLEAN_SDF_FRAG_ES300`) lẫn bộ giải tích hình học (`evaluateBooleanRectOp`, `computeBoundsIoU`).

### 3.3 OKLCH Gamut Science, APCA Lc & 144-Cell Variant Matrix
- **OKLCH <-> OKLab <-> sRGB Gamut Clipper (`src/engines/colorScience.ts`)**: Thực hiện tìm kiếm nhị phân 32 bước để cắt giảm Chroma khi màu vượt dải sRGB mà vẫn bảo toàn tuyệt đối Lightness (`L`) và Hue (`H`).
- **Live GPU Pixel Eyedropper**: Đọc màu trực tiếp từ sân khấu (cập nhật DOM refs không gây re-render React), hiển thị đồng thời `HEX`, `oklch(L C H)`, `APCA Lc` và biểu đồ kênh `R / G / B`.
- **144-Cell Component Variant Matrix (`ComponentVariantStudio.tsx`)**: Kiểm toán tự động 144 ô biến thể với phối trộn alpha Porter-Duff và cung cấp nút **1-Click Auto-Fix** tạo mã nguồn **React 19 + Tailwind CSS v4 + CVA** và **SwiftUI `ButtonStyle`**.

### 3.4 Multi-Platform W3C DTCG Compiler & Dual-Layer Collaboration
- **4-Target Compiler (`TokenCompilerModal.tsx` & `.NET 10` API)**: Xác thực chuẩn W3C DTCG và biên dịch ra **Tailwind CSS v4 (`@theme`)**, **TypeScript (`as const`)**, **SwiftUI (`Color(atelierHex:)`)** và **Jetpack Compose Material 3 (`Theme.kt`)**.
- **Lamport CRDT + `.NET 10` Optimistic Concurrency**: `BroadcastChannel('atelier_canvas_collab_v5')` đồng bộ nhiều tab cục bộ, kết hợp phòng thí nghiệm mô phỏng **6-Writer Race** khẳng định đúng `1x 200 OK` và `5x 409 Conflict` theo đúng hợp đồng `PUT /api/v1/documents/{docId}` của `.NET 10`.

---

## 4. Wave 18 Living Atelier — Diễn Viên Số & Biên Đạo Studio / Living World Actors

Khác với giao diện thiết kế tĩnh thông thường, **Wave 18 Living Atelier** thổi hồn vào khung vẽ bằng bộ biên đạo tất định `studioActivityDirector.ts` (zero-allocation per frame) và lớp phối hợp `LivingArtistOverlay.tsx` liên kết trực tiếp với các uniform GPU (`u_brushPos`, `u_brushGlow`, `u_lightAngle`, `u_lightBoost`, `u_gallerySheen`):

| Pha Biên Đạo / Phase | Thời Lượng / Duration | Tâm Trạng Họa Sĩ / Artist Mood | Hành Động Trên Sân Khấu / Live Stage Choreography |
| :--- | :--- | :--- | :--- |
| **01. Sketch Pass** (`Phác Thảo Bố Cục`) | `8.5s` (`#D97706`) | `focused` | Vẽ hệ cung tỷ lệ vàng `PHI 1:1.618`, đường gióng Fibonacci và nét phác vàng/graphite với vòng hiệu chuẩn bút Wacom. |
| **02. Shader Paint** (`Vẽ Shader Trực Tiếp`) | `9.0s` (`#06B6D4`) | `expressive` | Quét dải lụa thư pháp phát sáng cyan/gold (ring buffer `72` điểm + `18` hạt sắc tố) kích hoạt sóng caustic trực tiếp trong fragment shader WebGL2. |
| **03. Light Sculpt** (`Điêu Khắc Ánh Sáng`) | `8.5s` (`#6366F1`) | `calibrating` | Quét đèn softbox trên cao theo góc azimuth `+-52 deg` với nón ánh sáng thể tích và vòng tiêu điểm specular, điều khiển trực tiếp `u_lightAngle` của GPU. |
| **04. Gallery Sign** (`Ký Tên Tác Phẩm`) | `8.0s` (`#CA8A04`) | `proud` | Hiện khung viền vàng bảo tàng (`ATELIER GALLERY EDITION 01 / 01`), ký monogram thư pháp, đóng dấu kim loại xoay guilloche và gật đầu hài lòng. |

Nhân vật **Linh · Artist** ở góc trên-phải là chân dung SVG mở khuôn mặt 100% thông thoáng (không che mắt/mũi), được điều khiển bằng DOM refs trong `rAF` (0 React re-render): nhịp thở (`artistBreathScale`), chớp mắt tự nhiên chu kỳ `3.9s` (`160ms`), mắt liếc theo đầu bút (`artistGazeX/Y`), nghiêng đầu/gật đầu, tay cầm bút nhấc nhịp và viền sáng rim-light theo góc đèn softbox.

---

## 5. Giá Trị Kinh Doanh & Kỹ Thuật / Business & Engineering ROI

| Hạng Mục Giá Trị / Value Pillar | Tác Động Doanh Nghiệp / Business & Technical ROI |
| :--- | :--- |
| **Single Source of Truth cho 4 Nền Tảng** | Giảm ~70% thời gian bàn giao design token giữa Web, iOS và Android nhờ trình biên dịch W3C DTCG đồng nhất FE và `.NET 10` CI API. |
| **Phòng Thủ Accessibility Tự Động** | Loại bỏ 100% lỗi tương phản WCAG 2.1 / APCA trước khi lên production thông qua kiểm toán 144 ô biến thể và thuật toán tìm kiếm nhị phân tự sửa màu. |
| **An Toàn Dữ Liệu Đồng Thời Cấp Doanh Nghiệp** | Kết hợp đồng bộ CRDT cục bộ `<5ms` với cơ chế khóa lạc quan `ETag / If-Match 409 Conflict` giúp triệt tiêu lost-update ở quy mô nhiều người chỉnh sửa. |
| **Hiệu Năng & Chi Phí Vận Hành Tối Ưu** | Triển khai static lên GitHub Pages tốn `0 USD/tháng` hoặc chạy full-stack Docker Compose (Nginx + `.NET 10` + PostgreSQL 16 + Redis 7) trong 1 lệnh. |
