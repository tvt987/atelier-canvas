# 04. Kỹ Năng Kỹ Thuật Đã Dùng / Engineering Skills Matrix — ATELIER CANVAS PRO

> **Hồ Sơ Năng Lực Solution Architect & Principal Engineer (VI / EN)** · Bản kiểm kê thực chứng các mẫu kiến trúc, toán học ứng dụng, đồ họa GPU thời gian thực, xử lý đồng thời phân tán và kỷ luật QA/DevOps được triển khai trực tiếp trong `atelier-canvas`.

---

## 1. Kiến Trúc Hệ Thống & Phân Tán / Solution Architecture & Distributed Systems

- **Đồng Bộ Cộng Tác 2 Tầng (`ADR-001`)**:
  - *Client Peer Mesh*: Thiết kế giao thức đồng bộ đa tab không cần backend trên `BroadcastChannel('atelier_canvas_collab_v5')` gồm `PEER_HELLO`, `PEER_ACK`, `PEER_HEARTBEAT (2.5s)`, `PEER_LEAVE`, `DOC_SYNC_REQUEST` và `DOC_PATCH`, cùng cơ chế tiêm phụ thuộc `CollabChannelFactory` (`InMemoryBroadcastHub`) để kiểm thử đa tab tất định trong Node/Vitest.
  - *CRDT Convergence*: Xây dựng tập **`LwwElementSetCrdt`** giao hoán, kết hợp và lũy đẳng (`commutative`, `associative`, `idempotent`) với thứ tự toàn phần theo **Đồng hồ logic Lamport `(lamport, actorId)`** — bảo đảm bản sao nhận gói tin xuôi, ngược hoặc xen kẽ đều hội tụ tuyệt đối (`0 divergence`).
  - *Authoritative Optimistic Concurrency (`.NET 10`)*: Thiết kế `InMemoryDocumentSnapshotStore` dùng `System.Threading.Lock` theo từng `docId`, kiểm soát ghi bằng HTTP `ETag: "{version}"` và `If-Match`, trả về `409 Conflict` kèm payload xung đột có cấu trúc (`OptimisticConcurrencyException`). Tương đồng trực tiếp mô hình chống race-condition / double-spending chịu tải 5,000+ RPS trong hệ thống bán lẻ doanh nghiệp thực tế.
- **Clean Architecture & Dependency Inversion (`.NET 10`)**:
  - Tách bạch `AtelierCanvas.Domain` (thuần logic, 0 phụ thuộc HTTP) khỏi `AtelierCanvas.Api` (Minimal API routing, validation, security middleware) và `AtelierCanvas.Api.Tests` (`WebApplicationFactory` integration testing).
- **Architecture Decision Records & OpenAPI 3.1**:
  - Tài liệu hóa rõ ràng bối cảnh, quyết định và đánh đổi kỹ thuật (`ADR-001`, `ADR-002`) cùng đặc tả API chuẩn công nghiệp (`docs/openapi.yaml`).

---

## 2. Đồ Họa GPU, Toán Học Giải Tích & Khoa Học Màu / Graphics, Applied Math & Color Science

- **Raw WebGL2 ES 3.00 Pipeline Engineering (`atelierGpuShaders.ts`, `AtelierGpuStage.tsx`)**:
  - Tự xây dựng toàn bộ vòng đời GPU: biên dịch/liên kết shader, quản lý VAO/VBO/IBO cho lưới tessellation `buildSubdividedQuadMesh`, viết hàm đại số ma trận 4x4 column-major (`mat4Identity`, `mat4Multiply`, `mat4Perspective`, `mat4Ortho`, `mat4ComposeTRS`) không phụ thuộc thư viện ngoài.
  - Thiết kế 5 fragment shader GLSL ES 3.00: domain-warped FBM fluid (`MeshWarpGLSL`), giao thoa màng mỏng (`IridescenceLiquidGLSL`), tán sắc khúc xạ thủy tinh (`CausticGlassGLSL`), trường khoảng cách Boolean SDF (`SdfRaymarchGLSL`, `BooleanSdfCompositeGLSL`), đổ bóng mềm giải tích (`ZStackShadowPlaneGLSL`), và thanh chia 1 lượt Zero-FBO (`step(u_wipeX, v_uv.x)`).
  - Sinh 4 texture PBR/LUT trực tiếp trong bộ nhớ GPU (environment LUT, micro-grain normal map, anisotropic roughness map, Viridis-APCA heatmap LUT) — **0 PointLights**, **0 external fetches**, giải phóng đầy đủ tài nguyên GPU khi unmount.
- **Computational Geometry & Numerical Analysis (`geometryKernel.ts`, `GeometryKernel.cs`)**:
  - Đánh giá và chia tách đường cong **Cubic Bezier** bằng thuật toán đệ quy **de Casteljau** (`evaluateCubicBezier`, `splitCubicBezier`), đạo hàm bậc nhất `B'(t)` và vector tiếp tuyến đơn vị `T(t)`.
  - Tích phân độ dài cung bằng **phương pháp cầu phương Gauss-Legendre 5 điểm trên 16 đoạn con (80 điểm)** đạt sai số `< 1e-12` đồng nhất giữa IEEE-754 double của TypeScript và C#.
  - Đại số ma trận Affine 2D (`buildAffineMatrix`, `composeAffine`, `invertAffine`, `transformBounds`) và toán tử Boolean CSG giải tích (`Union`, `Subtract`, `Intersect`, `Exclude`, `IoU`).
- **Perceptual Color Science & Accessibility Engineering (`colorScience.ts`, `wcag.ts`, `componentVariantEngine.ts`)**:
  - Chuyển đổi không gian màu `OKLCH <-> OKLab <-> Linear sRGB <-> sRGB` (căn bậc 3 LMS) kết hợp **tìm kiếm nhị phân 32 bước** cắt Chroma bảo toàn Lightness và Hue (`oklchToSrgbGamutClipped`).
  - Cài đặt chuẩn **APCA W3 (`0.0.98G-4g`)** có phân cực (`BoW` dương / `WoB` âm) và **WCAG 2.1/2.2** Relative Luminance kèm phối trộn alpha **Porter-Duff source-over** (`blendHexOverSurface`).
  - Thuật toán tự động sửa màu đạt chuẩn AA (`>= 4.5:1`) và AAA (`>= 7.0:1`) bằng tìm kiếm nhị phân 16 bước (`computeAccessibleColorFix`) trên toàn bộ ma trận 144 ô biến thể.

---

## 3. Kỹ Thuật Hiệu Năng Thời Gian Thực & UI/UX / Performance & Frontend Systems Engineering

- **Zero-GC Real-Time Animation Architecture (`studioActivityDirector.ts`, `LivingArtistOverlay.tsx`)**:
  - Sử dụng mảng định kiểu (`Float32Array`, `Uint8Array`) làm bộ đệm vòng `TRAIL_CAPACITY = 72` và pool hạt `SPARK_COUNT = 18`, tái sử dụng duy nhất 1 đối tượng `StudioFrameSnapshot` (`sampleStudioFrameInto`) để triệt tiêu rác bộ nhớ trong vòng lặp 60Hz.
  - Giữ 0 lần React re-render khi hoạt cảnh chạy bằng cách thao tác trực tiếp DOM/SVG refs cho FPS pill, Eyedropper, và 7 khớp chuyển động của chân dung họa sĩ `Linh · Artist`.
- **Hardware-Aware Adaptive Rendering**:
  - Nhận diện tự động trình kết xuất phần mềm (`SwiftShader` / `llvmpipe` / `Mesa`), khóa DPR `1.0` và điều tiết tần số khung hình để ứng dụng mượt mà trên cả laptop GPU rời lẫn môi trường CI headless.
  - Quản lý vòng đời 4 tầng (`visibilitychange`, `IntersectionObserver`, user pause, `tvt:pause-bg-webgl`) để đưa mức tiêu thụ GPU về `0%` khi người dùng đọc tài liệu hoặc chuyển tab.
- **Bundle Architecture & UX Ergonomics**:
  - Tối ưu đồ thị chunk trong `vite.config.ts` (`manualChunks` + `React.lazy`) đảm bảo các studio nặng (`DeepWorkbenchDeck`, `ComponentVariantStudio`, `TokenCompilerModal`, `ExportModal`, `CommandPalette`, `ProjectDocsDrawer`) có chi phí tải trang T=0 bằng `0 kB`.
  - Tuân thủ luật **Anti-Scroll-Trap** (cuộn chuột tự nhiên, `Ctrl+Wheel` mới zoom), layout `0px` horizontal overflow trên desktop `1440x900` và mobile `390x844`, song ngữ EN/VI không cắt chữ (`zero-ellipsis`).

---

## 4. Trình Biên Dịch Đa Nền Tảng & Đồng Nhất Đa Ngôn Ngữ / Compiler & Cross-Language Parity

- **W3C DTCG Multi-Platform Token Compiler (`ADR-002`)**:
  - Chuẩn hóa lược đồ W3C Design Tokens (`$value` / `$type`) và sinh mã sản xuất chuẩn ngôn ngữ cho 4 đích: **Tailwind CSS v4 (`@theme`)**, **TypeScript (`as const` + `keyof`)**, **SwiftUI (`Color(atelierHex:)`, `CGFloat`)** và **Jetpack Compose Material 3 (`darkColorScheme` / `lightColorScheme`, `.dp`, `.sp`)**.
  - Sinh component **React 19 + Tailwind CSS v4 + CVA (`class-variance-authority`)** và **SwiftUI `ButtonStyle`** từ ma trận 144 biến thể.
- **Golden-Vector Cross-Language Verification (`tests/golden_vectors.json`)**:
  - Khóa chung 1 bộ fixture `schemaVersion: 11.0.0` cho cả **TypeScript (Vitest)** và **C# `.NET 10` (xUnit)** để chứng minh tính đồng nhất toán học 1:1 trên Bezier, Affine, Boolean, WCAG/APCA, OKLCH Gamut, Lamport Clock, LWW-Element-Set CRDT và 6-Writer Concurrency Race.

---

## 5. Kiểm Thử, Bảo Mật & DevOps / Quality Assurance, Security & CI/CD

| Trụ Cột / Pillar | Chứng Cứ Thực Tế Trong Dự Án / Verified Project Evidence |
| :--- | :--- |
| **Frontend Unit & Parity Suite** | **Vitest 3**: `180+` unit tests across `11` suites (Geometry, Color Science, CRDT, BroadcastChannel Hub, Variant Matrix, Token Compiler, GPU Shaders, Living Atelier Director, Studio Motion, Docs Dossier) |
| **Backend Integration Suite** | **`.NET 10` xUnit**: `34` tests (`DocumentConcurrencyApiTests`, `TokenCompilerAndWcagApiTests`, `VariantAuditApiTests`, `GoldenVectorsParityTests`) với `0` compiler warnings |
| **Visual & E2E Playwright QA** | Headless Chromium SwiftShader kiểm định Desktop `1440x900` + Mobile `390x844`: `0` console/page errors, `0px` horizontal overflow, `4/4` interactive docs tabs verified |
| **OWASP Security Hardening** | Strict CSP (`script-src 'self'`, `object-src 'none'`), `Referrer-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, 0 `dangerouslySetInnerHTML`, pure JSX Markdown parser |
| **Containerization & CI/CD** | Multi-stage `Dockerfile` (Node -> Nginx 1.27), `backend/Dockerfile` (`.NET 10`), `docker-compose.yml` (Web + API + Postgres 16 + Redis 7), GitHub Actions Pages workflow (`.github/workflows/ci-and-deploy.yml`) |

---

## 6. Ma Trận Tổng Hợp Kỹ Năng / Skills Competency Matrix

| Nhóm Kỹ Năng / Domain | Cấp Độ Thể Hiện / Demonstrated Level | Tệp Mã Nguồn Đại Diện / Key Source Artifacts |
| :--- | :--- | :--- |
| **WebGL2 / GLSL ES 3.00 / 2.5D Math** | Principal / Graphics Engineer | `src/graphics/atelierGpuShaders.ts`, `src/graphics/AtelierGpuStage.tsx` |
| **Real-Time 60 FPS & Zero-GC Animation** | Principal / Performance Engineer | `src/engines/studioActivityDirector.ts`, `src/components/LivingArtistOverlay.tsx` |
| **Distributed CRDT & Concurrency Control** | Solution Architect | `src/engines/crdtEngine.ts`, `src/engines/collabSyncEngine.ts`, `DocumentSnapshotStore.cs` |
| **Applied Geometry & Perceptual Color** | Senior / Master Algorithm Engineer | `src/engines/geometryKernel.ts`, `src/engines/colorScience.ts`, `GeometryKernel.cs`, `ColorScienceEngine.cs` |
| **Design Systems & Multi-Target Compilers** | Staff Frontend / Platform Architect | `src/engines/tokenCompilerEngine.ts`, `src/engines/componentVariantEngine.ts`, `MultiPlatformTokenCompiler.cs` |
| **Full-Stack `.NET 10` + React 19 + DevOps** | Solution Architect | `backend/src/AtelierCanvas.Api/Program.cs`, `vite.config.ts`, `docker-compose.yml`, `nginx.conf` |
