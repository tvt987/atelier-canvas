# 03. Công Nghệ Bên Trong / Tech Stack & Architecture — ATELIER CANVAS PRO

> **Đặc Tả Kiến Trúc Chuyên Sâu (VI / EN)** · Mọi phiên bản thư viện, chương trình GLSL ES 3.00, endpoint `.NET 10`, cơ chế tối ưu hiệu năng và lớp phòng thủ OWASP đều đối chiếu 100% từ mã nguồn thực tế của dự án.

---

## 1. Bảng Phiên Bản Công Nghệ Chính Xác / Exact Technology Stack

### Frontend & Build Toolchain (`package.json`)
| Thành Phần / Package | Phiên Bản / Version | Vai Trò Kiến Trúc / Architectural Role |
| :--- | :--- | :--- |
| **React & React DOM** | `^19.1.0` | Giao diện concurrent, `createPortal` modals, `React.lazy` + `<Suspense>` code-splitting |
| **TypeScript** | `^5.8.3` | `strict: true`, `noUnusedLocals`, `noUnusedParameters`, `target: ES2022`, `moduleResolution: bundler` |
| **Vite** | `^6.3.3` | ES2022 production bundler, Rollup `manualChunks`, `?raw` static Markdown imports |
| **Tailwind CSS** | `^4.1.4` (`@tailwindcss/vite`) | Utility CSS zero-runtime + biến chủ đề `html.light` / `html.dark` |
| **Lucide React** | `^0.511.0` | Hệ biểu tượng SVG hình học sắc nét (tuyệt đối 0 Unicode UI emoji) |
| **Yjs** | `^13.6.24` | Tách riêng chunk `vendor-yjs` sẵn sàng cho đồng bộ nhị phân sub-doc quy mô lớn |
| **Vitest** | `^3.1.2` (`3.2.7` runtime) | Chạy kiểm thử đơn vị môi trường Node cho hình học, shader, CRDT & golden-vector parity |

### Backend & Infrastructure (`backend/`, `docker-compose.yml`, `nginx.conf`)
| Thành Phần / Component | Phiên Bản / Target | Vai Trò Kiến Trúc / Architectural Role |
| :--- | :--- | :--- |
| **ASP.NET Core Minimal API** | `.NET 10` (`net10.0`) | `AtelierCanvas.Api` cung cấp 8 REST endpoints + khóa lạc quan `ETag` / `If-Match` |
| **Pure Domain Library** | `.NET 10` (`AtelierCanvas.Domain`) | Bộ thư viện C# thuần tương đồng 1:1 (`GeometryKernel`, `ColorScienceEngine`, `CrdtConvergenceEngine`, `ComponentVariantAuditor`, `MultiPlatformTokenCompiler`, `W3CTokenValidator`, `WcagContrastAuditor`, `DocumentSnapshotStore`) |
| **xUnit Test Suite** | `.NET 10` (`AtelierCanvas.Api.Tests`) | Kiểm thử tích hợp + 6-writer `Task.WhenAll` concurrency + `golden_vectors.json` parity |
| **Nginx Reverse Proxy** | `Nginx 1.27` (`Dockerfile`, `nginx.conf`) | Nén Gzip, cache `1y immutable` cho `/assets/`, SPA fallback, proxy `/api/` giữ nguyên `ETag`, header OWASP |
| **Data Services (Docker)** | `postgres:16-alpine` + `redis:7-alpine` | Lưu trữ snapshot có phiên bản & cache Pub/Sub hiện diện (`128mb allkeys-lru`) |
| **CI/CD Pipeline** | GitHub Actions (`Node 22`) | Tự động hóa `npm ci` -> `npm test` -> `npm run build` -> SPA `404.html` -> triển khai GitHub Pages |

---

## 2. Kiến Trúc Phân Tầng & Module Hóa / Modular Architecture Breakdown

```text
atelier-canvas/
+-- index.html                         # Strict OWASP CSP meta + zero external CDN dependencies
+-- vite.config.ts                     # Rollup manualChunks (react, vendor-yjs, studio-stage, engines, workbench-deep)
+-- docs/
|   +-- 01-project-overview.md         # Hồ sơ kỹ thuật độc lập (Tổng quan)
|   +-- 02-user-guide.md               # Hồ sơ kỹ thuật độc lập (Hướng dẫn sử dụng)
|   +-- 03-tech-architecture.md        # Hồ sơ kỹ thuật độc lập (Công nghệ & Kiến trúc)
|   +-- 04-engineering-skills.md       # Hồ sơ kỹ thuật độc lập (Ma trận kỹ năng)
|   +-- ADR-001-CRDT-Optimistic-Canvas-Sync.md
|   +-- ADR-002-W3C-MultiPlatform-Token-Compiler.md
|   +-- openapi.yaml                   # Đặc tả OpenAPI 3.1
+-- tests/
|   +-- golden_vectors.json            # Bộ kiểm định schema v11.0.0 khóa chặt FE Vitest <-> .NET 10 xUnit
+-- src/
|   +-- App.tsx                        # Khung ứng dụng gọn: TopBar, main stage, lazy DeepWorkbenchDeck & lazy modals
|   +-- docs/
|   |   +-- markdown.d.ts              # Khai báo kiểu TypeScript cho *.md?raw
|   |   +-- projectDocsData.ts         # Import 4 file .md?raw + bộ phân tích AST Markdown thuần (0 HTML injection)
|   +-- graphics/
|   |   +-- atelierGpuShaders.ts       # 5 GLSL ES 3.00 shaders, 4 texture PBR/LUT, ma trận 4x4 & quad tessellator
|   |   +-- AtelierGpuStage.tsx        # Ngữ cảnh WebGL2 bền bỉ, phân tầng SwiftShader, DOM refs trực tiếp, dispose()
|   +-- engines/                       # Các engine TypeScript thuần tất định (0 import React)
|   |   +-- studioActivityDirector.ts  # Máy trạng thái biên đạo Wave 18 (4 pha, 0 heap alloc/frame)
|   |   +-- geometryKernel.ts          # Bezier de Casteljau, tích phân Gauss-Legendre 80 điểm, Affine 2D, Boolean CSG
|   |   +-- colorScience.ts            # Cắt Gamut OKLCH nhị phân, APCA W3 0.0.98G-4g, WCAG 2.2
|   |   +-- crdtEngine.ts              # LWW-Element-Set CRDT theo đồng hồ Lamport + mô phỏng 6-writer 409
|   |   +-- collabSyncEngine.ts        # Mạng ngang hàng đa tab BroadcastChannel('atelier_canvas_collab_v5')
|   |   +-- componentVariantEngine.ts  # Ma trận 144 biến thể, Porter-Duff alpha blending, Auto-Fix WCAG nhị phân
|   |   +-- tokenCompilerEngine.ts     # Trình biên dịch W3C DTCG -> Tailwind v4 / TS / SwiftUI / Jetpack Compose
|   |   +-- shaderStudioEngine.ts      # 4 preset shader, 4 bảng màu, hình học Z-Stack, sửa tương phản AAA
|   |   +-- studioMotion.ts            # Kẹp delta khung hình [0..0.05s], đo FPS, bộ định tuyến phím tắt
|   +-- components/
|   |   +-- AtelierWorkbenchCanvas.tsx # Khung sân khấu lai (WebGL2 + LivingArtistOverlay + SVG Bezier + Wipe + HUD)
|   |   +-- LivingArtistOverlay.tsx    # Canvas 2D zero-GC (cọ/softbox/khung) + SVG chân dung Linh Artist direct-ref
|   |   +-- StudioSideRails.tsx        # Rail trái Layers/OKLCH + Inspector DCC phải
|   |   +-- ToolDock.tsx               # Thanh công cụ dọc 11 phím tắt chuẩn Figma
|   |   +-- DeepWorkbenchDeck.tsx      # 4 phòng thí nghiệm xác minh bên dưới (lazy chunk)
|   |   +-- ProjectDocsDrawer.tsx      # Trình đọc tài liệu Pure React JSX lazy-loaded (createPortal)
|   |   +-- ComponentVariantStudio.tsx # Studio ma trận 144 biến thể & WCAG Auto-Fix (lazy)
|   |   +-- TokenCompilerModal.tsx     # Trình biên dịch token W3C đa nền tảng (lazy)
|   |   +-- ExportModal.tsx / CommandPalette.tsx
+-- backend/
    +-- AtelierCanvas.sln              # Giải pháp Clean Architecture .NET 10
    +-- src/AtelierCanvas.Domain/      # Mô hình miền & dịch vụ toán học / biên dịch / đồng thời thuần túy
    +-- src/AtelierCanvas.Api/         # Program.cs Minimal API (8 endpoints + middleware bảo mật)
    +-- tests/AtelierCanvas.Api.Tests/ # Bộ kiểm thử tích hợp xUnit & golden_vectors.json parity
```

### Giao Diện API `.NET 10` Minimal API (`backend/src/AtelierCanvas.Api/Program.cs`)
| Phương Thức & Đường Dẫn / Route | Chức Năng & Hợp Đồng / Contract |
| :--- | :--- |
| `GET /health` | Trả về trạng thái dịch vụ, phiên bản, runtime `.NET` và thời gian UTC |
| `GET /api/v1/documents/{docId}` | Trả về snapshot tài liệu kèm HTTP `ETag: "{version}"` và `X-Atelier-Document-Version` |
| `PUT /api/v1/documents/{docId}` | Đọc `If-Match` / `expectedVersion`; ghi nguyên tử (`200 OK`) hoặc chặn ghi đè cũ (`409 Conflict`) |
| `POST /api/v1/tokens/compile` | Xác thực W3C DTCG JSON và biên dịch Tailwind v4, TypeScript, SwiftUI, Jetpack Compose + kiểm định WCAG |
| `POST /api/v1/design/variant-audit` | Kiểm toán 144 ô biến thể và tính cặp màu sửa lỗi đạt chuẩn WCAG AA/AAA |
| `POST /api/v1/geometry/evaluate` | Endpoint đối chiếu phía máy chủ cho điểm Bezier, tiếp tuyến đơn vị, độ dài cung 80 điểm & Boolean CSG |
| `POST /api/v1/color/apca-oklch` | Endpoint đối chiếu phía máy chủ cho độ tương phản APCA Lc & cắt gamut OKLCH -> sRGB |
| `POST /api/v1/crdt/converge` | Endpoint đối chiếu phía máy chủ chứng minh hội tụ LWW-Element-Set CRDT bất biến thứ tự mạng |

---

## 3. Hệ Thống Render WebGL2 ES 3.00 & Chiến Lược 0 PointLights / GPU Rendering Architecture

Thay vì nạp một scene-graph 3D nặng nề với nhiều đèn điểm động (`PointLight` / shadow map đa lượt), **Atelier Canvas Pro** dùng kiến trúc **Pure WebGL2 ES 3.00 Hybrid Pipeline** tối giản và tất định:

### 3.1 Năm Chương Trình GLSL ES 3.00 Custom + 0 PointLights
1. **`StudioBackdropGridGLSL`**: Vẽ giấy kiến trúc Daylight (`#F3F5F9`) hoặc Obsidian (`#0A0B10`), lưới 24px/120px co giãn theo zoom/pan, hạt vi mô giấy từ normal map và hào quang 2.5D.
2. **`OpticalBrdfWipeShaderGLSL`**: Thực hiện chia màn hình **Single-Pass Zero-FBO** bằng hàm `step(u_wipeX, v_uv.x)`: bên trái là `Raw Vector Base`, bên phải là 1 trong 4 procedural shaders (`MeshWarpGLSL`, `IridescenceLiquidGLSL`, `CausticGlassGLSL`, `SdfRaymarchGLSL`) hoặc `APCA Perceptual Heatmap`. Đồng thời tiếp nhận trực tiếp 5 uniform từ **Wave 18 Living Atelier** (`u_brushPos`, `u_brushGlow`, `u_lightAngle`, `u_lightBoost`, `u_gallerySheen`).
3. **`ZStackShadowPlaneGLSL`**: Đổ bóng mềm giải tích (`sdRoundedBox` + suy giảm hàm mũ) cho artboard và 4 lớp Z-Stack — **0 shadow-map render pass, 0 PointLights**.
4. **`ZStackStratumCardGLSL`**: Vẽ 4 thẻ kính/vector nâng độ cao 2.5D với hạt xước kim loại satin, viền specular, chế độ CAD Wireframe và APCA Heatmap.
5. **`BooleanSdfCompositeGLSL`**: Trực quan hóa trường khoảng cách có dấu (SDF) cho 4 phép `Union / Subtract / Intersect / Exclude` ngay trên artboard với đường đồng mức isoline động.

### 3.2 Bốn Procedural PBR/LUT Textures (Zero External Network Requests)
`createStudioProceduralTextures(gl)` sinh 100% trong bộ nhớ GPU khi khởi động:
- `studioEnvLutTex` (`256x64` RGBA): Bảng tra cứu phản xạ đèn softbox studio (thay thế hoàn toàn dynamic PointLights).
- `paperMicroGrainNormalTex` (`128x128` RGBA, LCG PRNG tất định `0x51a7c0de`): Bản đồ pháp tuyến vi hạt giấy vẽ.
- `brushedRoughnessTex` (`128x128` RGBA): Bản đồ độ nhám kim loại xước dị hướng.
- `wcagHeatmapLutTex` (`256x1` RGBA): Bảng chuyển đổi màu Viridis-APCA cho bản đồ nhiệt tương phản.

### 3.3 Ngân Sách Hình Học & Metrics Thực (`window.__TVT_STAGE_METRICS__`)
Mỗi khung hình vẽ đúng **4,896 tam giác WebGL2 indexed** qua **12 draw calls** (`buildSubdividedQuadMesh`):
- Backdrop `16x10` (`320` tris) + Artboard `48x32` (`3,072` tris) + 5 Shadow Planes `8x6` (`480` tris) + 4 Stratum Cards `8x8` (`512` tris) + Boolean SDF `16x16` (`512` tris) = **`4,896` triangles**.
- Nếu trình duyệt không hỗ trợ WebGL2, `AtelierGpuStage` tự động hạ cấp an toàn sang `canvas2d-gpu` fallback.
- Khi unmount, hàm dọn dẹp gọi đầy đủ `textures.dispose()`, `gl.deleteVertexArray`, `gl.deleteBuffer`, `gl.deleteProgram` và đánh dấu `disposed: true` để triệt tiêu 100% rò rỉ VRAM.

---

## 4. Chiến Lược 60 FPS & Chống Lag SwiftShader / 60 FPS & SwiftShader Anti-Lag Strategy

| Kỹ Thuật Tối Ưu / Optimization | Cách Thực Thi Cụ Thể / Concrete Implementation | Lợi Ích / Impact |
| :--- | :--- | :--- |
| **Software GPU Auto-Detection** | `detectGpuTier(gl)` kiểm tra `WEBGL_debug_renderer_info` theo regex `swiftshader\|llvmpipe\|softpipe\|mesa offscreen\|...` | Tự động nhận diện trình kết xuất CPU headless / VM |
| **Adaptive DPR & Frame Pacing** | SwiftShader: khóa `maxDpr = 1.0`, WebGL2 `minFrameIntervalMs = 145ms`, Overlay 2D `55ms` timer. Hardware GPU: `maxDpr <= 1.5`, native `60/120Hz rAF` | Loại bỏ nghẽn main-thread trên SwiftShader, giữ 60 FPS mượt trên GPU thật |
| **Zero-Allocation rAF Loops** | Cấp phát trước `Float32Array(16)` (`projMat`, `modelMat`, `mvpMat`), ring buffer `Float32Array(72)` cho vệt cọ, `Float32Array(18)` cho hạt sắc tố và tái sử dụng `StudioFrameSnapshot` (`sampleStudioFrameInto`) | 0 GC pause, 0 heap churn trong vòng lặp 60Hz |
| **Direct DOM Ref Telemetry** | Cập nhật FPS pill, tọa độ X/Y, Eyedropper (`HEX/OKLCH/APCA/RGB`), và 7 nhóm SVG chân dung `Linh · Artist` trực tiếp qua `ref.current` (throttle `120ms`/`180ms` cho chữ) | 0 lần React re-render trong suốt quá trình hoạt cảnh |
| **4-Way GPU Auto-Pause** | Tự động dừng `rAF` khi `document.hidden`, `IntersectionObserver` (`< 5%`), người dùng bấm `Pause`, hoặc nhận sự kiện `window` **`tvt:pause-bg-webgl`** (khi mở Docs Drawer) | **0% GPU/CPU** khi đọc tài liệu hoặc cuộn qua khu vực Labs |
| **Strict Lazy Code-Splitting** | Tách `react`, `vendor-yjs`, `studio-stage`, `engines`, `workbench-deep` trong `vite.config.ts`; các modal và `ProjectDocsDrawer` chỉ mount qua `React.lazy` khi mở | Giữ T=0 startup gọn nhẹ, `ProjectDocsDrawer` + 4 `.md` tốn `0 kB` lúc tải trang |

---

## 5. Bảo Mật OWASP Strict CSP & Kiến Trúc Không XSS / Security & Hardening

1. **Strict Content-Security-Policy** được ép buộc đồng thời trong cả `index.html` lẫn `nginx.conf`:
   ```text
   default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
   font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' data: blob:;
   object-src 'none'; base-uri 'self';
   ```
   - Tuyệt đối không có `'unsafe-eval'`, không tải script hay font từ CDN bên ngoài.
2. **Defense-in-Depth HTTP Headers**:
   - Nginx & `.NET 10` API cùng gửi `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, và `X-Frame-Options: DENY` (API) / `SAMEORIGIN` (Web).
3. **Zero DOM-Injection Surface**:
   - Toàn bộ mã nguồn React — bao gồm cả trình đọc Markdown `ProjectDocsDrawer.tsx` — sử dụng **100% Pure React JSX rendering**, tuyệt đối không dùng `dangerouslySetInnerHTML`, `innerHTML`, `eval`, hay `new Function`.
   - Các liên kết trong Markdown chỉ được render thành thẻ `<a>` khi bắt đầu hợp lệ bằng `https://` hoặc `http://` kèm `rel="noopener noreferrer"`.
4. **Zero Compositor-Trap CSS**:
   - Không sử dụng `backdrop-filter` trong các hộp thoại phụ và HUD để tránh sụt giảm khung hình trên SwiftShader/GPU tích hợp.
