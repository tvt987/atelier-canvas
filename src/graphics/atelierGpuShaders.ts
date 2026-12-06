/**
 * Wave 11 Atelier Canvas Pro — Pure WebGL2 ES 3.00 Hybrid GPU Shader & Texture Suite
 *
 * Includes 5 custom GLSL ES 3.00 shader programs:
 *   1. StudioBackdropGridGLSL  (Daylight Studio #F3F5F9 / Obsidian Dark-Room #0A0B10 + millimeter drafting grid)
 *   2. OpticalBrdfWipeShaderGLSL (Single-Pass Zero-FBO Split-Screen Wipe Bar: Raw Vector Base vs Live Procedural Shader / APCA Heatmap)
 *   3. ZStackShadowPlaneGLSL   (Soft analytical rounded-box contact & elevation drop shadows)
 *   4. ZStackStratumCardGLSL   (2.5D/3D isometric elevated architectural glass/vector layers + brushed micro-grain + wireframe CAD mode)
 *   5. BooleanSdfCompositeGLSL (Interactive GPU Signed-Distance-Field Boolean Union / Subtract / Intersect / Exclude visualizer)
 *
 * Plus 4 procedural WebGL2 PBR/LUT textures (zero external URLs):
 *   1. studioEnvLutTex          (256x64 studio softbox/obsidian environment reflection LUT)
 *   2. paperMicroGrainNormalTex (128x128 tactile architectural paper/anodized normal map)
 *   3. brushedRoughnessTex      (128x128 satin brushed metal roughness/specularity map)
 *   4. wcagHeatmapLutTex        (256x1 perceptual APCA/WCAG luminance-contrast transfer LUT)
 */

export interface TvtStageMetrics {
  mode: 'threejs' | 'webgl2-hybrid' | 'canvas2d-gpu';
  sceneHasEnvironment: boolean;
  totalTriangles: number;
  drawCalls: number;
  activeCustomShaders: number;
  pbrTextureCount: number;
  hasShadows: boolean;
  hasRaycast: boolean;
  renderTier: 'high-gpu' | 'balanced-swiftshader';
  fpsRolling: number;
  disposed: boolean;
}

declare global {
  interface Window {
    __TVT_STAGE_METRICS__?: TvtStageMetrics;
  }
}

export interface TessellatedMeshData {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
  triangleCount: number;
}

/**
 * Generates an indexed subdivided quad mesh in local space [-0.5, 0.5] x [-0.5, 0.5]
 * with UVs in [0, 1]^2 so every draw call renders genuine tessellated WebGL2 triangles.
 */
export function buildSubdividedQuadMesh(cols: number, rows: number): TessellatedMeshData {
  const c = Math.max(1, Math.round(cols));
  const r = Math.max(1, Math.round(rows));
  const vertCount = (c + 1) * (r + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(c * r * 6);

  let vi = 0;
  let ui = 0;
  for (let y = 0; y <= r; y += 1) {
    const v = y / r;
    for (let x = 0; x <= c; x += 1) {
      const u = x / c;
      positions[vi++] = u - 0.5;
      positions[vi++] = 0.5 - v;
      positions[vi++] = 0;
      uvs[ui++] = u;
      uvs[ui++] = v;
    }
  }

  let ii = 0;
  const stride = c + 1;
  for (let y = 0; y < r; y += 1) {
    for (let x = 0; x < c; x += 1) {
      const i0 = y * stride + x;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;
      indices[ii++] = i0;
      indices[ii++] = i2;
      indices[ii++] = i1;
      indices[ii++] = i1;
      indices[ii++] = i2;
      indices[ii++] = i3;
    }
  }

  return {
    positions,
    uvs,
    indices,
    triangleCount: c * r * 2,
  };
}

/**
 * Lightweight column-major 4x4 matrix math (zero external allocation inside rAF).
 */
export function mat4Identity(out: Float32Array): Float32Array {
  out.fill(0);
  out[0] = 1;
  out[5] = 1;
  out[10] = 1;
  out[15] = 1;
  return out;
}

export function mat4Multiply(out: Float32Array, a: Float32Array, b: Float32Array): Float32Array {
  for (let col = 0; col < 4; col += 1) {
    const b0 = b[col * 4 + 0];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function mat4Perspective(
  out: Float32Array,
  fovYRad: number,
  aspect: number,
  near: number,
  far: number,
): Float32Array {
  out.fill(0);
  const f = 1.0 / Math.tan(fovYRad * 0.5);
  const nf = 1.0 / (near - far);
  out[0] = f / Math.max(0.01, aspect);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function mat4Ortho(
  out: Float32Array,
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number,
): Float32Array {
  out.fill(0);
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  out[0] = -2 * lr;
  out[5] = -2 * bt;
  out[10] = 2 * nf;
  out[12] = (left + right) * lr;
  out[13] = (top + bottom) * bt;
  out[14] = (far + near) * nf;
  out[15] = 1;
  return out;
}

export function mat4ComposeTRS(
  out: Float32Array,
  tx: number,
  ty: number,
  tz: number,
  rotXRad: number,
  rotYRad: number,
  sx: number,
  sy: number,
): Float32Array {
  const cx = Math.cos(rotXRad);
  const sxr = Math.sin(rotXRad);
  const cy = Math.cos(rotYRad);
  const syr = Math.sin(rotYRad);

  // R = Ry * Rx, then scale (sx, sy, 1), then translate (tx, ty, tz)
  out[0] = cy * sx;
  out[1] = 0;
  out[2] = -syr * sx;
  out[3] = 0;

  out[4] = syr * sxr * sy;
  out[5] = cx * sy;
  out[6] = cy * sxr * sy;
  out[7] = 0;

  out[8] = syr * cx;
  out[9] = -sxr;
  out[10] = cy * cx;
  out[11] = 0;

  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

/**
 * Shared 3D perspective/ortho vertex shader supporting gentle cloth/wave micro-displacement
 * in 2.5D isometric mode and passing UV + world-space coordinates to fragment shaders.
 */
export const STAGE_VERTEX_ES300 = `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec2 a_uv;

uniform mat4 u_mvp;
uniform float u_waveAmp;
uniform float u_time;

out vec2 v_uv;
out vec2 v_localPos;

void main() {
  vec3 p = a_pos;
  if (u_waveAmp > 0.0001) {
    float ripple = sin(a_uv.x * 6.28318 + u_time * 1.1) * cos(a_uv.y * 4.71239 - u_time * 0.85);
    p.z += ripple * u_waveAmp;
  }
  v_uv = a_uv;
  v_localPos = a_pos.xy;
  gl_Position = u_mvp * vec4(p, 1.0);
}
`;

const GLSL_COMMON_HELPERS = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm2(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    value += amp * vnoise(p);
    p = rot * p * 2.04 + vec2(11.7, 23.1);
    amp *= 0.5;
  }
  return value;
}

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}
`;

/**
 * Shader #1: StudioBackdropGridGLSL
 * Infinite precision Daylight Drafting Paper (#F3F5F9) or Obsidian Dark-Room (#0A0B10)
 * with adaptive major/minor architectural drafting grid, studio softbox reflection & 2.5D horizon.
 */
export const STUDIO_BACKDROP_FRAG_ES300 = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_localPos;
out vec4 outColor;

uniform vec2 u_resolution;
uniform vec2 u_panOffset;
uniform float u_zoom;
uniform float u_darkRoom;
uniform float u_gridVisible;
uniform float u_wireframe;
uniform float u_is3D;
uniform sampler2D u_envTex;
uniform sampler2D u_grainTex;

void main() {
  vec2 fragPx = vec2(v_uv.x * u_resolution.x, v_uv.y * u_resolution.y);
  vec2 worldPx = (fragPx - u_panOffset) / max(0.15, u_zoom);

  // Environment studio lighting LUT sample
  vec3 envDay = mix(vec3(0.945, 0.955, 0.976), vec3(0.980, 0.984, 0.994), 1.0 - length(v_uv - vec2(0.48, 0.36)) * 0.75);
  vec3 envDark = mix(vec3(0.036, 0.042, 0.068), vec3(0.072, 0.084, 0.140), clamp(1.0 - length(v_uv - vec2(0.50, 0.40)) * 1.15, 0.0, 1.0));
  vec3 envSample = texture(u_envTex, vec2(v_uv.x, 0.5)).rgb;

  vec3 baseCol = mix(envDay, envDark, u_darkRoom);
  baseCol = mix(baseCol, envSample, mix(0.06, 0.14, u_darkRoom));

  // Subtle architectural studio halo in 2.5D isometric mode
  if (u_is3D > 0.5) {
    float radial = exp(-length((v_uv - vec2(0.50, 0.52)) * vec2(1.4, 1.8)) * 1.65);
    vec3 haloCol = mix(vec3(0.31, 0.27, 0.90), vec3(0.04, 0.71, 0.83), v_uv.x);
    baseCol += haloCol * radial * mix(0.08, 0.16, u_darkRoom);
  }

  // Tactile drafting paper micro-grain from PBR normal map
  vec3 grainN = texture(u_grainTex, fragPx / 256.0).rgb - 0.5;
  baseCol += grainN.x * mix(0.012, 0.016, u_darkRoom);

  // Adaptive precision millimeter / 8px drafting grid + crosshair ticks
  if (u_gridVisible > 0.5) {
    float minorStep = 24.0;
    float majorStep = 120.0;
    vec2 gMinor = abs(fract(worldPx / minorStep - 0.5) - 0.5) * minorStep * u_zoom;
    vec2 gMajor = abs(fract(worldPx / majorStep - 0.5) - 0.5) * majorStep * u_zoom;

    float minorDot = 1.0 - smoothstep(0.6, 1.45, length(gMinor));
    float majorLine = 1.0 - smoothstep(0.45, 1.25, min(gMajor.x, gMajor.y));

    vec3 dotCol = mix(vec3(0.55, 0.61, 0.72), vec3(0.38, 0.45, 0.64), u_darkRoom);
    vec3 majorCol = mix(vec3(0.76, 0.81, 0.89), vec3(0.18, 0.23, 0.36), u_darkRoom);

    if (u_wireframe > 0.5) {
      float minorLine = 1.0 - smoothstep(0.45, 1.25, min(gMinor.x, gMinor.y));
      vec3 cadLine = mix(vec3(0.31, 0.27, 0.90), vec3(0.08, 0.78, 0.92), u_darkRoom);
      baseCol = mix(baseCol, cadLine, minorLine * 0.14 + majorLine * 0.28);
    } else {
      baseCol = mix(baseCol, majorCol, majorLine * mix(0.42, 0.38, u_darkRoom));
      baseCol = mix(baseCol, dotCol, minorDot * mix(0.45, 0.40, u_darkRoom));
    }
  }

  outColor = vec4(baseCol, 1.0);
}
`;

/**
 * Shader #2: OpticalBrdfWipeShaderGLSL
 * Single-Pass Zero-FBO Before/After Split-Screen Wipe Bar (`step(u_wipeX, v_uv.x)`)
 * Left side  = Raw Vector / Architectural Drafting Base
 * Right side = Live GPU Procedural Shader (0=MeshWarp, 1=Iridescence, 2=CausticGlass, 3=SdfRaymarch)
 *              OR WCAG 2.2 / APCA Perceptual Contrast Heatmap (`u_heatmapMode > 0.5`)!
 */
export const ARTBOARD_WIPE_SHADER_FRAG_ES300 = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_localPos;
out vec4 outColor;

uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_boardSize;
uniform vec2 u_pointer;
uniform float u_wipeX;
uniform float u_preset;
uniform float u_warp;
uniform float u_scale;
uniform float u_grain;
uniform float u_darkRoom;
uniform float u_wireframe;
uniform float u_heatmapMode;
uniform float u_booleanOp;
uniform vec3 u_color0;
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;
uniform vec2 u_brushPos;
uniform float u_brushGlow;
uniform float u_lightAngle;
uniform float u_lightBoost;
uniform float u_gallerySheen;
uniform sampler2D u_envTex;
uniform sampler2D u_grainTex;
uniform sampler2D u_roughTex;
uniform sampler2D u_heatmapLut;

${GLSL_COMMON_HELPERS}

vec3 evalProceduralShader(vec2 uv) {
  float aspect = u_boardSize.x / max(1.0, u_boardSize.y);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * u_scale;
  vec2 ptr = (u_pointer - 0.5) * vec2(aspect, 1.0) * u_scale;
  float t = u_time * 0.45;
  int mode = int(u_preset + 0.5);

  if (mode == 1) {
    // IridescenceLiquidGLSL: Thin-film pearlescent interference
    vec2 w = p;
    for (int i = 0; i < 3; i++) {
      float fi = float(i + 1);
      w += vec2(sin(w.y * 1.9 * fi + t), cos(w.x * 1.9 * fi - t * 0.85)) * (0.24 * u_warp / fi);
    }
    float phase = fbm2(w * 1.4 + vec2(t * 0.2, -t * 0.16)) * 2.2 + length(w - p) * 0.8;
    vec3 thinFilm = 0.5 + 0.5 * cos(6.28318 * (phase + vec3(0.0, 0.32, 0.65)));
    vec3 baseMix = mix(u_color0, u_color1, smoothstep(0.15, 0.85, sin(w.x * 1.5 + t * 0.5) * 0.5 + 0.5));
    vec3 col = mix(baseMix, thinFilm * mix(u_color2, u_color3, 0.55) + u_color1 * 0.25, 0.58);
    float ridge = pow(clamp(1.0 - abs(sin(phase * 4.8)), 0.0, 1.0), 4.5);
    col += vec3(0.95, 0.98, 1.0) * ridge * 0.46;
    return col;
  }

  if (mode == 2) {
    // CausticGlassGLSL: Chromatic caustic glass dispersion & Fresnel specular
    float hC = fbm2(p * 2.2 + vec2(t * 0.32, -t * 0.24)) + exp(-length(p - ptr) * 2.6) * 0.35;
    float eps = 0.025;
    float hX = fbm2((p + vec2(eps, 0.0)) * 2.2 + vec2(t * 0.32, -t * 0.24));
    float hY = fbm2((p + vec2(0.0, eps)) * 2.2 + vec2(t * 0.32, -t * 0.24));
    vec2 grad = vec2(hX - hC, hY - hC) / eps;
    float caustic = pow(clamp(length(grad) * 0.42, 0.0, 1.0), 1.9);
    vec3 nrm = normalize(vec3(-grad * 0.5, 1.0));
    vec3 envRefl = texture(u_envTex, vec2(clamp(nrm.x * 0.5 + 0.5, 0.02, 0.98), 0.5)).rgb;
    vec3 col = mix(u_color0, u_color1, smoothstep(0.18, 0.82, hC));
    col = mix(col, u_color2, smoothstep(0.40, 0.92, hC + grad.x * 0.18) * 0.82);
    col += mix(u_color2, u_color3, 0.55) * caustic * 0.55;
    col += envRefl * 0.22;
    return col;
  }

  if (mode == 3) {
    // SdfRaymarchGLSL: Parametric 2D/3D Boolean signed-distance field sculpture
    vec2 sp = (uv - 0.5) * vec2(aspect, 1.0);
    float dBox = sdRoundedBox(sp - vec2(-0.18, 0.03), vec2(0.24, 0.19), 0.05);
    float dCirc = length(sp - vec2(0.14 + sin(t) * 0.03, -0.02 + cos(t * 0.8) * 0.02)) - 0.23;
    int bop = int(u_booleanOp + 0.5);
    float d = min(dBox, dCirc);
    if (bop == 1) d = max(dBox, -dCirc);
    else if (bop == 2) d = max(dBox, dCirc);
    else if (bop == 3) d = max(min(dBox, dCirc), -max(dBox, dCirc));

    vec3 bg = mix(u_color0, u_color1 * 0.65, smoothstep(-0.6, 0.6, sp.x + sp.y * 0.5));
    float iso = 0.5 + 0.5 * cos(d * 68.0 - t * 2.2);
    vec3 fieldCol = d < 0.0
      ? mix(u_color1, u_color2, smoothstep(-0.22, 0.0, d))
      : mix(bg, u_color2 * 0.35, exp(-abs(d) * 5.5) * 0.7);
    fieldCol *= mix(0.86, 1.08, iso * exp(-abs(d) * 3.5));
    float edgeGlow = exp(-abs(d) * 42.0);
    fieldCol += mix(u_color3, vec3(1.0), 0.5) * edgeGlow * 0.92;
    return fieldCol;
  }

  // Default mode 0: MeshWarpGLSL — Domain-warped organic 4-color studio gradient
  vec2 q = vec2(
    fbm2(p * 1.15 + vec2(t * 0.55, -t * 0.36)),
    fbm2(p * 1.15 + vec2(-t * 0.34, t * 0.52) + vec2(4.1, 1.7))
  );
  vec2 r = vec2(
    fbm2(p * 1.32 + u_warp * 1.35 * q + vec2(1.7, 8.4) + t * 0.22),
    fbm2(p * 1.32 + u_warp * 1.35 * q + vec2(7.9, 2.3) - t * 0.18)
  );
  float field = fbm2(p * 0.96 + u_warp * 1.08 * r);
  float lobeA = smoothstep(0.14, 0.86, q.x * 0.74 + sin(p.x * 1.6 + t) * 0.20 + 0.16);
  float lobeB = smoothstep(0.12, 0.88, r.y * 0.76 + cos(p.y * 1.5 - t * 0.75) * 0.20 + 0.14);
  float ribbon = pow(smoothstep(0.32, 0.90, field), 1.25);

  vec3 col = mix(u_color0, u_color1, lobeA * 0.92);
  col = mix(col, u_color2, lobeB * 0.86);
  col = mix(col, u_color3, ribbon * 0.78);
  float crest = exp(-abs(field - 0.56) * 14.0) * 0.24;
  col += mix(u_color2, u_color3, 0.55) * crest;
  return col;
}

void main() {
  // Rounded artboard mask
  vec2 pPx = (v_uv - 0.5) * u_boardSize;
  float sd = sdRoundedBox(pPx, u_boardSize * 0.5 - vec2(1.0), 20.0);
  float alphaMask = 1.0 - smoothstep(-0.8, 1.2, sd);
  if (alphaMask < 0.01) discard;

  // LEFT SIDE OF WIPE: Raw Architectural Vector Drafting Base
  vec3 rawDay = mix(vec3(0.988, 0.991, 0.998), vec3(0.942, 0.954, 0.982), v_uv.y * 0.75 + v_uv.x * 0.25);
  vec3 rawDark = mix(vec3(0.068, 0.078, 0.118), vec3(0.098, 0.116, 0.180), v_uv.y * 0.65 + v_uv.x * 0.35);
  vec3 rawBase = mix(rawDay, rawDark, u_darkRoom);

  // Subtle architectural blueprint guides on raw side
  vec2 artPx = v_uv * u_boardSize;
  vec2 g8 = abs(fract(artPx / 32.0 - 0.5) - 0.5) * 32.0;
  float gridLine = 1.0 - smoothstep(0.35, 1.1, min(g8.x, g8.y));
  vec3 guideTint = mix(vec3(0.31, 0.27, 0.90), vec3(0.08, 0.78, 0.92), u_darkRoom);
  rawBase = mix(rawBase, guideTint, gridLine * mix(0.075, 0.12, u_darkRoom));

  // Soft geometric vector preview shapes embedded into Raw Vector Base
  float dGuideCircle = abs(length((v_uv - vec2(0.28, 0.56)) * vec2(u_boardSize.x / u_boardSize.y, 1.0)) - 0.22);
  float circleRing = 1.0 - smoothstep(0.002, 0.007, dGuideCircle);
  rawBase = mix(rawBase, vec3(0.31, 0.27, 0.90), circleRing * 0.38);

  // RIGHT SIDE OF WIPE: Live Procedural Shader OR WCAG/APCA Perceptual Heatmap
  vec3 shaderCol = evalProceduralShader(v_uv);
  float rough = texture(u_roughTex, v_uv * 2.5).r;
  shaderCol += (rough - 0.5) * 0.035;

  if (u_heatmapMode > 0.5) {
    // Map local luminance & simulated APCA perceptual contrast Lc through Viridis-APCA LUT
    float lum = dot(shaderCol, vec3(0.2126, 0.7152, 0.0722));
    float contrastMetric = clamp(abs(lum - mix(0.04, 0.92, 1.0 - u_darkRoom)) * 1.35, 0.02, 0.98);
    vec3 heat = texture(u_heatmapLut, vec2(contrastMetric, 0.5)).rgb;
    // Iso-contrast contour bands (AA 4.5:1 / AAA 7.0:1 / APCA Lc 75)
    float contour = 1.0 - smoothstep(0.015, 0.045, abs(fract(contrastMetric * 7.0) - 0.5));
    shaderCol = mix(heat, vec3(1.0), contour * 0.28);
  }

  // Single-Pass Zero-FBO Split-Screen Wipe (step(u_wipeX, v_uv.x))
  float wipeMask = step(u_wipeX, v_uv.x);
  vec3 col = mix(rawBase, shaderCol, wipeMask);

  // Wave 18 Living Studio: Reactive brush caustic ripple + softbox light-angle sculpt + museum sheen
  float boardAspect = u_boardSize.x / max(1.0, u_boardSize.y);
  if (u_brushGlow > 0.01) {
    vec2 brushDelta = (v_uv - u_brushPos) * vec2(boardAspect, 1.0);
    float bDist = length(brushDelta);
    float bRipple = (0.5 + 0.5 * sin(bDist * 42.0 - u_time * 5.2)) * exp(-bDist * 6.4);
    float bCore = exp(-bDist * 11.5);
    vec3 brushTint = mix(vec3(0.96, 0.72, 0.18), vec3(0.14, 0.84, 0.94), wipeMask);
    col += brushTint * (bCore * 0.34 + bRipple * 0.22) * u_brushGlow;
  }

  if (u_lightBoost > 0.01) {
    vec2 lightDir2 = vec2(sin(u_lightAngle), cos(u_lightAngle));
    vec2 lightOrigin = vec2(0.5 + sin(u_lightAngle) * 0.42, -0.08);
    vec2 toFrag = v_uv - lightOrigin;
    float proj = dot(normalize(toFrag + vec2(0.0001)), normalize(vec2(-sin(u_lightAngle) * 0.85, 1.0)));
    float cone = pow(clamp(proj, 0.0, 1.0), 4.2) * exp(-length(toFrag) * 0.95);
    float grazing = clamp(0.5 + 0.5 * dot(v_uv - 0.5, lightDir2), 0.0, 1.0);
    vec3 softboxCol = mix(vec3(0.96, 0.98, 1.0), vec3(0.56, 0.82, 0.99), u_darkRoom);
    col = mix(col, col * (0.86 + 0.32 * grazing) + softboxCol * cone * mix(0.18, 0.34, u_darkRoom), u_lightBoost);
  }

  if (u_gallerySheen > 0.01) {
    float vignette = 1.0 - smoothstep(0.32, 0.82, length((v_uv - vec2(0.5, 0.48)) * vec2(1.05, 1.18)));
    float goldRim = 1.0 - smoothstep(1.0, 14.0, abs(sd));
    vec3 champagneGold = vec3(0.95, 0.78, 0.34);
    col = mix(col, col * mix(0.88, 1.12, vignette), u_gallerySheen * 0.55);
    col += champagneGold * goldRim * u_gallerySheen * 0.28;
  }

  // Wireframe CAD X-Ray mode overlay
  if (u_wireframe > 0.5) {
    vec2 triCell = fract(v_uv * vec2(24.0, 16.0));
    float edgeX = min(triCell.x, 1.0 - triCell.x);
    float edgeY = min(triCell.y, 1.0 - triCell.y);
    float diag = abs(triCell.x - triCell.y) * 0.707;
    float wire = 1.0 - smoothstep(0.015, 0.055, min(min(edgeX, edgeY), diag));
    vec3 wireTint = mix(vec3(0.31, 0.27, 0.90), vec3(0.13, 0.83, 0.93), u_darkRoom);
    col = mix(col * mix(0.92, 0.42, u_darkRoom), wireTint, wire * 0.65);
  }

  // Crisp 2px OpticalBrdfWipeGLSL Hairline Divider
  float distWipePx = abs(v_uv.x - u_wipeX) * u_boardSize.x;
  float divider = 1.0 - smoothstep(0.6, 2.2, distWipePx);
  float dividerGlow = exp(-distWipePx * 0.22) * 0.35;
  vec3 divColor = mix(vec3(0.31, 0.27, 0.90), vec3(0.13, 0.83, 0.93), u_darkRoom);
  col += divColor * dividerGlow;
  col = mix(col, vec3(1.0), divider * 0.95);

  // Artboard crisp 1.5px bezel border
  float borderMask = 1.0 - smoothstep(0.0, 2.0, abs(sd));
  vec3 borderCol = mix(vec3(0.75, 0.80, 0.89), vec3(0.24, 0.32, 0.48), u_darkRoom);
  col = mix(col, borderCol, borderMask * 0.85);

  // Tactile film grain
  float g = (hash21(gl_FragCoord.xy + fract(u_time) * 71.0) - 0.5) * u_grain;
  col = clamp(col + vec3(g), 0.0, 1.0);

  outColor = vec4(col, alphaMask);
}
`;

/**
 * Shader #3: ZStackShadowPlaneGLSL
 * Analytical soft rounded-rectangle drop shadow underneath artboard & 2.5D Z-Stack layers.
 */
export const SHADOW_PLANE_FRAG_ES300 = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_size;
uniform float u_radius;
uniform float u_softness;
uniform float u_opacity;
uniform vec3 u_shadowColor;

${GLSL_COMMON_HELPERS}

void main() {
  vec2 p = (v_uv - 0.5) * u_size;
  vec2 inner = max(vec2(4.0), u_size * 0.5 - vec2(u_softness));
  float sd = sdRoundedBox(p, inner, u_radius);
  float shadow = exp(-max(0.0, sd) / max(4.0, u_softness * 0.45));
  float alpha = shadow * u_opacity;
  if (alpha < 0.005) discard;
  outColor = vec4(u_shadowColor, alpha);
}
`;

/**
 * Shader #4: ZStackStratumCardGLSL
 * Elevated GPU vector glass/surface cards with brushed normal sheen, specular border,
 * and Wireframe/APCA Heatmap compatibility.
 */
export const STRATUM_CARD_FRAG_ES300 = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_size;
uniform float u_radius;
uniform vec3 u_fillColor;
uniform vec3 u_accentColor;
uniform float u_opacity;
uniform float u_wireframe;
uniform float u_heatmapMode;
uniform sampler2D u_grainTex;
uniform sampler2D u_heatmapLut;

${GLSL_COMMON_HELPERS}

void main() {
  vec2 p = (v_uv - 0.5) * u_size;
  float sd = sdRoundedBox(p, u_size * 0.5 - vec2(1.0), u_radius);
  float mask = 1.0 - smoothstep(-0.7, 1.1, sd);
  if (mask < 0.01) discard;

  // Satin brushed surface micro-variation + subtle top specular bevel
  float grain = texture(u_grainTex, v_uv * 2.0).g - 0.5;
  float sheen = smoothstep(0.85, 0.0, v_uv.y) * 0.09;
  vec3 col = u_fillColor + vec3(sheen + grain * 0.025);
  col = mix(col, u_accentColor, smoothstep(0.65, 1.0, v_uv.x) * 0.14);

  if (u_heatmapMode > 0.5) {
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, texture(u_heatmapLut, vec2(clamp(l * 1.1 + 0.15, 0.05, 0.95), 0.5)).rgb, 0.65);
  }

  float rim = 1.0 - smoothstep(0.0, 2.2, abs(sd));
  if (u_wireframe > 0.5) {
    float diag = 1.0 - smoothstep(0.006, 0.016, abs(v_uv.x - v_uv.y));
    col = mix(col * 0.28, u_accentColor, max(rim, diag * 0.65));
    outColor = vec4(col, mask * max(0.32, rim * 0.95));
    return;
  }

  col = mix(col, u_accentColor, rim * 0.75);
  outColor = vec4(col, mask * u_opacity);
}
`;

/**
 * Shader #5: BooleanSdfCompositeGLSL
 * Dedicated GPU Signed-Distance-Field Boolean Operation Visualizer
 * (`0=Union`, `1=Subtract`, `2=Intersect`, `3=Exclude`) rendered right on the artboard!
 */
export const BOOLEAN_SDF_FRAG_ES300 = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform float u_time;
uniform vec2 u_size;
uniform float u_booleanOp;
uniform float u_darkRoom;
uniform float u_wireframe;
uniform vec3 u_primaryCol;
uniform vec3 u_accentCol;

${GLSL_COMMON_HELPERS}

void main() {
  vec2 pPx = (v_uv - 0.5) * u_size;
  float frameSd = sdRoundedBox(pPx, u_size * 0.5 - vec2(1.0), 14.0);
  float mask = 1.0 - smoothstep(-0.7, 1.1, frameSd);
  if (mask < 0.01) discard;

  float aspect = u_size.x / max(1.0, u_size.y);
  vec2 p = (v_uv - 0.5) * vec2(aspect, 1.0);

  // Two overlapping vector primitives: Rounded Square A + Parametric Circle B
  float dA = sdRoundedBox(p - vec2(-0.18, 0.0), vec2(0.24, 0.24), 0.055);
  float dB = length(p - vec2(0.16, 0.0)) - 0.26;

  int op = int(u_booleanOp + 0.5);
  float dRes = min(dA, dB);
  if (op == 1) dRes = max(dA, -dB);
  else if (op == 2) dRes = max(dA, dB);
  else if (op == 3) dRes = max(min(dA, dB), -max(dA, dB));

  vec3 panelBg = mix(vec3(0.968, 0.974, 0.990), vec3(0.062, 0.074, 0.118), u_darkRoom);
  // Subtle isolines in SDF field
  float iso = 0.5 + 0.5 * cos(dRes * 84.0 - u_time * 1.8);
  vec3 col = mix(panelBg, mix(u_primaryCol, u_accentCol, 0.5) * 0.25 + panelBg * 0.75, exp(-abs(dRes) * 9.0) * iso * 0.55);

  // Dashed source construction outlines for A and B
  float outlineA = 1.0 - smoothstep(0.002, 0.009, abs(dA));
  float outlineB = 1.0 - smoothstep(0.002, 0.009, abs(dB));
  col = mix(col, mix(vec3(0.45, 0.52, 0.65), vec3(0.55, 0.65, 0.82), u_darkRoom), (outlineA + outlineB) * 0.45);

  // Active Boolean fill with diagonal gradient & specular rim
  float fillMask = 1.0 - smoothstep(-0.006, 0.006, dRes);
  vec3 fillGrad = mix(u_primaryCol, u_accentCol, clamp(v_uv.x * 0.9 + v_uv.y * 0.2, 0.0, 1.0));
  if (u_wireframe > 0.5) {
    col = mix(col, fillGrad, fillMask * 0.22);
  } else {
    col = mix(col, fillGrad, fillMask * 0.88);
  }

  // Luminous crisp Boolean contour edge
  float contour = 1.0 - smoothstep(0.003, 0.013, abs(dRes));
  col = mix(col, mix(vec3(1.0), u_accentCol, 0.25), contour * 0.95);

  // Card border
  float border = 1.0 - smoothstep(0.0, 1.8, abs(frameSd));
  col = mix(col, mix(vec3(0.78, 0.82, 0.90), vec3(0.24, 0.33, 0.50), u_darkRoom), border * 0.85);

  outColor = vec4(col, mask * 0.96);
}
`;

export interface ProceduralTextureBundle {
  studioEnvLutTex: WebGLTexture;
  paperMicroGrainNormalTex: WebGLTexture;
  brushedRoughnessTex: WebGLTexture;
  wcagHeatmapLutTex: WebGLTexture;
  count: number;
  dispose: () => void;
}

function createRgbaTexture(
  gl: WebGL2RenderingContext,
  width: number,
  height: number,
  pixels: Uint8Array,
  repeat: boolean,
): WebGLTexture {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

/**
 * Synthesizes 4 deterministic procedural WebGL2 PBR/Environment/Heatmap textures
 * directly into GPU memory with zero external network fetches.
 */
export function createStudioProceduralTextures(gl: WebGL2RenderingContext): ProceduralTextureBundle {
  // 1. Studio Softbox / Obsidian Environment Reflection LUT (256x64)
  const envW = 256;
  const envH = 64;
  const envData = new Uint8Array(envW * envH * 4);
  for (let y = 0; y < envH; y += 1) {
    const v = y / (envH - 1);
    for (let x = 0; x < envW; x += 1) {
      const u = x / (envW - 1);
      const softbox = Math.exp(-Math.pow((u - 0.35) * 3.2, 2)) * 0.45 + Math.exp(-Math.pow((u - 0.78) * 4.5, 2)) * 0.3;
      const r = Math.min(255, Math.round((0.18 + 0.42 * softbox + 0.14 * (1 - v)) * 255));
      const g = Math.min(255, Math.round((0.22 + 0.48 * softbox + 0.18 * u) * 255));
      const b = Math.min(255, Math.round((0.36 + 0.52 * softbox + 0.12 * (1 - u)) * 255));
      const idx = (y * envW + x) * 4;
      envData[idx] = r;
      envData[idx + 1] = g;
      envData[idx + 2] = b;
      envData[idx + 3] = 255;
    }
  }
  const studioEnvLutTex = createRgbaTexture(gl, envW, envH, envData, false);

  // 2. Architectural Drafting Paper Micro-Grain Normal Map (128x128)
  const nSize = 128;
  const grainData = new Uint8Array(nSize * nSize * 4);
  let seed = 0x51a7c0de;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967295;
  };
  for (let i = 0; i < nSize * nSize; i += 1) {
    const nx = 128 + Math.round((nextRand() - 0.5) * 38);
    const ny = 128 + Math.round((nextRand() - 0.5) * 38);
    const idx = i * 4;
    grainData[idx] = nx;
    grainData[idx + 1] = ny;
    grainData[idx + 2] = 248;
    grainData[idx + 3] = 255;
  }
  const paperMicroGrainNormalTex = createRgbaTexture(gl, nSize, nSize, grainData, true);

  // 3. Satin Anisotropic Brushed Roughness Map (128x128)
  const rData = new Uint8Array(nSize * nSize * 4);
  for (let y = 0; y < nSize; y += 1) {
    const streak = Math.sin(y * 0.72) * 0.5 + 0.5;
    for (let x = 0; x < nSize; x += 1) {
      const fine = Math.sin(x * 0.15 + y * 1.9) * 0.25 + 0.5;
      const val = Math.min(255, Math.max(0, Math.round((0.35 + streak * 0.28 + fine * 0.18) * 255)));
      const idx = (y * nSize + x) * 4;
      rData[idx] = val;
      rData[idx + 1] = val;
      rData[idx + 2] = val;
      rData[idx + 3] = 255;
    }
  }
  const brushedRoughnessTex = createRgbaTexture(gl, nSize, nSize, rData, true);

  // 4. Perceptual WCAG 2.2 / APCA Contrast Heatmap LUT (256x1)
  // Smooth multi-stop ramp: Deep Crimson (FAIL) -> Amber (AA-Large) -> Indigo-Cyan (AA) -> Emerald-Gold (AAA / Lc>=75)
  const lutW = 256;
  const lutData = new Uint8Array(lutW * 4);
  const stops: Array<[number, number, number, number]> = [
    [0.0, 159, 18, 57],     // Deep Rose FAIL
    [0.28, 234, 88, 12],    // Amber AA-Large
    [0.52, 79, 70, 229],    // Indigo AA
    [0.76, 6, 182, 212],    // Cyan AA+/Lc60
    [1.0, 16, 185, 129],    // Emerald AAA/Lc75+
  ];
  for (let x = 0; x < lutW; x += 1) {
    const t = x / (lutW - 1);
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k += 1) {
      if (t >= stops[k][0] && t <= stops[k + 1][0]) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }
    const f = s1[0] > s0[0] ? (t - s0[0]) / (s1[0] - s0[0]) : 0;
    const idx = x * 4;
    lutData[idx] = Math.round(s0[1] + (s1[1] - s0[1]) * f);
    lutData[idx + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * f);
    lutData[idx + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * f);
    lutData[idx + 3] = 255;
  }
  const wcagHeatmapLutTex = createRgbaTexture(gl, lutW, 1, lutData, false);

  return {
    studioEnvLutTex,
    paperMicroGrainNormalTex,
    brushedRoughnessTex,
    wcagHeatmapLutTex,
    count: 4,
    dispose: () => {
      gl.deleteTexture(studioEnvLutTex);
      gl.deleteTexture(paperMicroGrainNormalTex);
      gl.deleteTexture(brushedRoughnessTex);
      gl.deleteTexture(wcagHeatmapLutTex);
    },
  };
}
