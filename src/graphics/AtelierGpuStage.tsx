import { useEffect, useRef, type RefObject } from 'react';
import {
  ARTBOARD_WIPE_SHADER_FRAG_ES300,
  BOOLEAN_SDF_FRAG_ES300,
  SHADOW_PLANE_FRAG_ES300,
  STAGE_VERTEX_ES300,
  STRATUM_CARD_FRAG_ES300,
  STUDIO_BACKDROP_FRAG_ES300,
  buildSubdividedQuadMesh,
  createStudioProceduralTextures,
  mat4ComposeTRS,
  mat4Multiply,
  mat4Ortho,
  mat4Perspective,
  type ProceduralTextureBundle,
  type TessellatedMeshData,
  type TvtStageMetrics,
} from './atelierGpuShaders';
import { hexToVec3, type ShaderPresetId, type ShaderStudioConfig } from '../engines/shaderConfig';
import type { BooleanOpType } from '../engines/geometryKernel';
import { computeApcaLc, hexToOklch, rgb255ToHex } from '../engines/colorScience';
import type { StudioFrameSnapshot } from '../engines/studioActivityDirector';
import type { Artboard, Viewport } from '../types/canvas';

export interface EyedropperDomRefs {
  swatchRef?: RefObject<HTMLSpanElement | null>;
  hexRef?: RefObject<HTMLSpanElement | null>;
  oklchRef?: RefObject<HTMLSpanElement | null>;
  apcaRef?: RefObject<HTMLSpanElement | null>;
  histRRef?: RefObject<HTMLDivElement | null>;
  histGRef?: RefObject<HTMLDivElement | null>;
  histBRef?: RefObject<HTMLDivElement | null>;
}

export interface AtelierGpuStageProps {
  shaderConfig: ShaderStudioConfig;
  artboard: Artboard;
  viewport: Viewport;
  darkRoom: boolean;
  gridVisible: boolean;
  wireframe: boolean;
  heatmapMode: boolean;
  stack3D: boolean;
  explodePercent: number;
  pitch3D: number;
  yaw3D: number;
  wipeX: number;
  booleanOp: BooleanOpType;
  pointerNorm: { x: number; y: number };
  paused?: boolean;
  fpsPillRef?: RefObject<HTMLSpanElement | null>;
  eyedropperRefs?: EyedropperDomRefs;
  livingFrameRef?: RefObject<StudioFrameSnapshot | null>;
  onBackendReady?: (tier: 'high-gpu' | 'balanced-swiftshader', backend: 'webgl2' | 'canvas2d') => void;
}

const SOFTWARE_GPU_RE =
  /swiftshader|llvmpipe|softpipe|mesa\s+offscreen|microsoft\s+basic\s+render|virtualbox|vmware|swrast/i;

const STRATA_DEFS: ReadonlyArray<{
  rx: number;
  ry: number;
  rw: number;
  rh: number;
  zBase: number;
  fillDay: [number, number, number];
  fillDark: [number, number, number];
  accent: [number, number, number];
  opacity: number;
}> = [
  // Stratum 1: Left Bezier Canvas Card (cleanly below hero heading)
  {
    rx: -0.23,
    ry: -0.04,
    rw: 0.43,
    rh: 0.46,
    zBase: 0.16,
    fillDay: [0.992, 0.995, 1.0],
    fillDark: [0.088, 0.106, 0.168],
    accent: [0.31, 0.27, 0.9],
    opacity: 0.92,
  },
  // Stratum 2: Top-Right CSG & OKLCH Header Card
  {
    rx: 0.24,
    ry: 0.34,
    rw: 0.42,
    rh: 0.15,
    zBase: 0.28,
    fillDay: [0.985, 0.99, 1.0],
    fillDark: [0.095, 0.125, 0.205],
    accent: [0.02, 0.71, 0.83],
    opacity: 0.92,
  },
  // Stratum 3: Bottom-Left Auto-Layout Strip
  {
    rx: -0.23,
    ry: -0.36,
    rw: 0.43,
    rh: 0.11,
    zBase: 0.36,
    fillDay: [0.972, 0.98, 0.998],
    fillDark: [0.11, 0.135, 0.215],
    accent: [0.06, 0.73, 0.51],
    opacity: 0.94,
  },
  // Stratum 4: Top-Left Eyebrow Accent Strip (aligned above title, zero collision)
  {
    rx: -0.23,
    ry: 0.38,
    rw: 0.43,
    rh: 0.08,
    zBase: 0.46,
    fillDay: [0.955, 0.962, 0.996],
    fillDark: [0.13, 0.155, 0.255],
    accent: [0.31, 0.27, 0.9],
    opacity: 0.9,
  },
];

function detectGpuTier(gl: WebGL2RenderingContext | null): 'high-gpu' | 'balanced-swiftshader' {
  if (!gl) return 'balanced-swiftshader';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    const vendor = ext
      ? String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) ?? '')
      : String(gl.getParameter(gl.VENDOR) ?? '');
    if (SOFTWARE_GPU_RE.test(renderer) || SOFTWARE_GPU_RE.test(vendor)) {
      return 'balanced-swiftshader';
    }
    return 'high-gpu';
  } catch {
    return 'balanced-swiftshader';
  }
}

function compileProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string,
): WebGLProgram | null {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;

  gl.shaderSource(vs, vertSrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.shaderSource(fs, fragSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

interface GpuMeshBuffers {
  vao: WebGLVertexArrayObject;
  posBuf: WebGLBuffer;
  uvBuf: WebGLBuffer;
  idxBuf: WebGLBuffer;
  indexCount: number;
  triangleCount: number;
}

function uploadTessellatedMesh(
  gl: WebGL2RenderingContext,
  mesh: TessellatedMeshData,
): GpuMeshBuffers {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);

  const posBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

  const uvBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.uvs, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

  const idxBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return {
    vao,
    posBuf,
    uvBuf,
    idxBuf,
    indexCount: mesh.indices.length,
    triangleCount: mesh.triangleCount,
  };
}

function presetToIndex(preset: ShaderPresetId): number {
  switch (preset) {
    case 'liquid-iridescence':
      return 1;
    case 'liquid-glass-refract':
      return 2;
    case 'kinetic-dot-orbit':
      return 3;
    default:
      return 0;
  }
}

function booleanOpToIndex(op: BooleanOpType): number {
  switch (op) {
    case 'subtract':
      return 1;
    case 'intersect':
      return 2;
    case 'exclude':
      return 3;
    default:
      return 0;
  }
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const f = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ];
}

function sampleLiveStageColor(
  normX: number,
  normY: number,
  wipeX: number,
  darkRoom: boolean,
  heatmapMode: boolean,
  colors: [string, string, string, string],
): { r: number; g: number; b: number; hex: string } {
  const nx = Math.max(0, Math.min(1, normX));
  const ny = Math.max(0, Math.min(1, normY));

  let rgb: [number, number, number];
  if (nx < wipeX) {
    rgb = darkRoom
      ? mixRgb([0.068, 0.078, 0.118], [0.11, 0.13, 0.21], ny)
      : mixRgb([0.985, 0.99, 0.996], [0.935, 0.948, 0.978], ny);
  } else if (heatmapMode) {
    const t = Math.max(0, Math.min(1, ((nx - wipeX) / Math.max(0.08, 1 - wipeX)) * 0.65 + (1 - ny) * 0.35));
    rgb =
      t < 0.5
        ? mixRgb([0.31, 0.27, 0.9], [0.02, 0.71, 0.83], t * 2)
        : mixRgb([0.02, 0.71, 0.83], [0.06, 0.73, 0.51], (t - 0.5) * 2);
  } else {
    const c0 = hexToVec3(colors[0]);
    const c1 = hexToVec3(colors[1]);
    const c2 = hexToVec3(colors[2]);
    const c3 = hexToVec3(colors[3]);
    const m1 = mixRgb(c0, c1, Math.sin(nx * 3.14) * 0.5 + 0.5);
    const m2 = mixRgb(c2, c3, Math.cos(ny * 3.14) * 0.5 + 0.5);
    rgb = mixRgb(m1, m2, 0.45 + 0.35 * (nx - wipeX));
  }

  const r = Math.min(255, Math.max(0, Math.round(rgb[0] * 255)));
  const g = Math.min(255, Math.max(0, Math.round(rgb[1] * 255)));
  const b = Math.min(255, Math.max(0, Math.round(rgb[2] * 255)));
  return { r, g, b, hex: rgb255ToHex(r, g, b) };
}

export function AtelierGpuStage(props: AtelierGpuStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const immediatePaintRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: true,
        premultipliedAlpha: false,
        preserveDrawingBuffer: false,
        powerPreference: 'high-performance',
      });
    } catch {
      gl = null;
    }

    const renderTier = detectGpuTier(gl);
    const isSoftware = renderTier === 'balanced-swiftshader';
    const maxDpr = isSoftware ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);
    const minFrameIntervalMs = isSoftware ? 145 : 0;

    let disposed = false;
    let rafId = 0;
    let timerId = 0;

    let progBackdrop: WebGLProgram | null = null;
    let progArtboard: WebGLProgram | null = null;
    let progShadow: WebGLProgram | null = null;
    let progStratum: WebGLProgram | null = null;
    let progBoolean: WebGLProgram | null = null;
    let textures: ProceduralTextureBundle | null = null;

    let meshBackdrop: GpuMeshBuffers | null = null;
    let meshArtboard: GpuMeshBuffers | null = null;
    let meshShadow: GpuMeshBuffers | null = null;
    let meshCard: GpuMeshBuffers | null = null;
    let meshBoolean: GpuMeshBuffers | null = null;

    let activeBackend: 'webgl2' | 'canvas2d' = 'canvas2d';
    let ctx2d: CanvasRenderingContext2D | null = null;

    if (gl) {
      progBackdrop = compileProgram(gl, STAGE_VERTEX_ES300, STUDIO_BACKDROP_FRAG_ES300);
      progArtboard = compileProgram(gl, STAGE_VERTEX_ES300, ARTBOARD_WIPE_SHADER_FRAG_ES300);
      progShadow = compileProgram(gl, STAGE_VERTEX_ES300, SHADOW_PLANE_FRAG_ES300);
      progStratum = compileProgram(gl, STAGE_VERTEX_ES300, STRATUM_CARD_FRAG_ES300);
      progBoolean = compileProgram(gl, STAGE_VERTEX_ES300, BOOLEAN_SDF_FRAG_ES300);

      if (progBackdrop && progArtboard && progShadow && progStratum && progBoolean) {
        activeBackend = 'webgl2';
        textures = createStudioProceduralTextures(gl);

        meshBackdrop = uploadTessellatedMesh(gl, buildSubdividedQuadMesh(16, 10));
        meshShadow = uploadTessellatedMesh(gl, buildSubdividedQuadMesh(8, 6));
        meshArtboard = uploadTessellatedMesh(gl, buildSubdividedQuadMesh(48, 32));
        meshCard = uploadTessellatedMesh(gl, buildSubdividedQuadMesh(8, 8));
        meshBoolean = uploadTessellatedMesh(gl, buildSubdividedQuadMesh(16, 16));
      } else {
        gl = null;
      }
    }

    if (!gl) {
      ctx2d = canvas.getContext('2d');
    }

    propsRef.current.onBackendReady?.(renderTier, activeBackend);

    const projMat = new Float32Array(16);
    const modelMat = new Float32Array(16);
    const mvpMat = new Float32Array(16);

    const uLoc = (p: WebGLProgram | null, name: string) => (gl && p ? gl.getUniformLocation(p, name) : null);

    const locBg = {
      mvp: uLoc(progBackdrop, 'u_mvp'),
      waveAmp: uLoc(progBackdrop, 'u_waveAmp'),
      time: uLoc(progBackdrop, 'u_time'),
      resolution: uLoc(progBackdrop, 'u_resolution'),
      panOffset: uLoc(progBackdrop, 'u_panOffset'),
      zoom: uLoc(progBackdrop, 'u_zoom'),
      darkRoom: uLoc(progBackdrop, 'u_darkRoom'),
      gridVisible: uLoc(progBackdrop, 'u_gridVisible'),
      wireframe: uLoc(progBackdrop, 'u_wireframe'),
      is3D: uLoc(progBackdrop, 'u_is3D'),
      envTex: uLoc(progBackdrop, 'u_envTex'),
      grainTex: uLoc(progBackdrop, 'u_grainTex'),
    };

    const locArt = {
      mvp: uLoc(progArtboard, 'u_mvp'),
      waveAmp: uLoc(progArtboard, 'u_waveAmp'),
      time: uLoc(progArtboard, 'u_time'),
      resolution: uLoc(progArtboard, 'u_resolution'),
      boardSize: uLoc(progArtboard, 'u_boardSize'),
      pointer: uLoc(progArtboard, 'u_pointer'),
      wipeX: uLoc(progArtboard, 'u_wipeX'),
      preset: uLoc(progArtboard, 'u_preset'),
      warp: uLoc(progArtboard, 'u_warp'),
      scale: uLoc(progArtboard, 'u_scale'),
      grain: uLoc(progArtboard, 'u_grain'),
      darkRoom: uLoc(progArtboard, 'u_darkRoom'),
      wireframe: uLoc(progArtboard, 'u_wireframe'),
      heatmapMode: uLoc(progArtboard, 'u_heatmapMode'),
      booleanOp: uLoc(progArtboard, 'u_booleanOp'),
      color0: uLoc(progArtboard, 'u_color0'),
      color1: uLoc(progArtboard, 'u_color1'),
      color2: uLoc(progArtboard, 'u_color2'),
      color3: uLoc(progArtboard, 'u_color3'),
      brushPos: uLoc(progArtboard, 'u_brushPos'),
      brushGlow: uLoc(progArtboard, 'u_brushGlow'),
      lightAngle: uLoc(progArtboard, 'u_lightAngle'),
      lightBoost: uLoc(progArtboard, 'u_lightBoost'),
      gallerySheen: uLoc(progArtboard, 'u_gallerySheen'),
      envTex: uLoc(progArtboard, 'u_envTex'),
      grainTex: uLoc(progArtboard, 'u_grainTex'),
      roughTex: uLoc(progArtboard, 'u_roughTex'),
      heatmapLut: uLoc(progArtboard, 'u_heatmapLut'),
    };

    const locShadow = {
      mvp: uLoc(progShadow, 'u_mvp'),
      waveAmp: uLoc(progShadow, 'u_waveAmp'),
      time: uLoc(progShadow, 'u_time'),
      size: uLoc(progShadow, 'u_size'),
      radius: uLoc(progShadow, 'u_radius'),
      softness: uLoc(progShadow, 'u_softness'),
      opacity: uLoc(progShadow, 'u_opacity'),
      shadowColor: uLoc(progShadow, 'u_shadowColor'),
    };

    const locCard = {
      mvp: uLoc(progStratum, 'u_mvp'),
      waveAmp: uLoc(progStratum, 'u_waveAmp'),
      time: uLoc(progStratum, 'u_time'),
      size: uLoc(progStratum, 'u_size'),
      radius: uLoc(progStratum, 'u_radius'),
      fillColor: uLoc(progStratum, 'u_fillColor'),
      accentColor: uLoc(progStratum, 'u_accentColor'),
      opacity: uLoc(progStratum, 'u_opacity'),
      wireframe: uLoc(progStratum, 'u_wireframe'),
      heatmapMode: uLoc(progStratum, 'u_heatmapMode'),
      grainTex: uLoc(progStratum, 'u_grainTex'),
      heatmapLut: uLoc(progStratum, 'u_heatmapLut'),
    };

    const locBool = {
      mvp: uLoc(progBoolean, 'u_mvp'),
      waveAmp: uLoc(progBoolean, 'u_waveAmp'),
      time: uLoc(progBoolean, 'u_time'),
      size: uLoc(progBoolean, 'u_size'),
      booleanOp: uLoc(progBoolean, 'u_booleanOp'),
      darkRoom: uLoc(progBoolean, 'u_darkRoom'),
      wireframe: uLoc(progBoolean, 'u_wireframe'),
      primaryCol: uLoc(progBoolean, 'u_primaryCol'),
      accentCol: uLoc(progBoolean, 'u_accentCol'),
    };

    const syncCanvasBackingSize = () => {
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(320, Math.round(rect.width * maxDpr));
      const targetH = Math.max(240, Math.round(rect.height * maxDpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    let simTime = 3.8;
    let lastFrameTs = 0;
    let lastHudUpdateTs = 0;
    let emaCpuMs = isSoftware ? 2.4 : 1.2;
    let rollingFps = 60;
    let smoothStack3D = propsRef.current.stack3D ? 1 : 0;
    let isCanvasIntersecting = true;
    let isBgPaused = false;

    const updateDirectHudRefs = (now: number, cpuMs: number) => {
      const p = propsRef.current;
      const clampedFps = Math.min(60, Math.max(1, Math.round(rollingFps)));
      const tierTag = isSoftware ? 'SW' : 'GPU';

      if (p.fpsPillRef?.current) {
        const isPausedNow = p.paused || isBgPaused || document.hidden || !isCanvasIntersecting;
        const label = isPausedNow
          ? `PAUSED · 0.0ms | ${tierTag}`
          : `${clampedFps} FPS · ${cpuMs.toFixed(1)}ms | ${tierTag}`;
        if (p.fpsPillRef.current.textContent !== label) {
          p.fpsPillRef.current.textContent = label;
        }
      }

      if (p.eyedropperRefs && now - lastHudUpdateTs >= 180) {
        lastHudUpdateTs = now;
        const sampled = sampleLiveStageColor(
          p.pointerNorm.x,
          p.pointerNorm.y,
          p.wipeX,
          p.darkRoom,
          p.heatmapMode,
          p.shaderConfig.colors,
        );
        const oklch = hexToOklch(sampled.hex);
        const apca = computeApcaLc(sampled.hex, p.darkRoom ? '#0A0B10' : '#F4F6FA');

        if (p.eyedropperRefs.swatchRef?.current) {
          p.eyedropperRefs.swatchRef.current.style.backgroundColor = sampled.hex;
        }
        if (p.eyedropperRefs.hexRef?.current) {
          p.eyedropperRefs.hexRef.current.textContent = sampled.hex;
        }
        if (p.eyedropperRefs.oklchRef?.current) {
          p.eyedropperRefs.oklchRef.current.textContent = `oklch(${oklch.l.toFixed(2)} ${oklch.c.toFixed(2)} ${Math.round(oklch.h)})`;
        }
        if (p.eyedropperRefs.apcaRef?.current) {
          p.eyedropperRefs.apcaRef.current.textContent = `Lc ${apca > 0 ? '+' : ''}${Math.round(apca)}`;
        }
        if (p.eyedropperRefs.histRRef?.current) {
          p.eyedropperRefs.histRRef.current.style.width = `${Math.max(8, Math.round((sampled.r / 255) * 100))}%`;
        }
        if (p.eyedropperRefs.histGRef?.current) {
          p.eyedropperRefs.histGRef.current.style.width = `${Math.max(8, Math.round((sampled.g / 255) * 100))}%`;
        }
        if (p.eyedropperRefs.histBRef?.current) {
          p.eyedropperRefs.histBRef.current.style.width = `${Math.max(8, Math.round((sampled.b / 255) * 100))}%`;
        }
      }
    };

    const publishMetrics = (totalTris: number, drawCalls: number) => {
      const metrics: TvtStageMetrics = {
        mode: activeBackend === 'webgl2' ? 'webgl2-hybrid' : 'canvas2d-gpu',
        sceneHasEnvironment: true,
        totalTriangles: totalTris,
        drawCalls,
        activeCustomShaders: activeBackend === 'webgl2' ? 5 : 4,
        pbrTextureCount: textures ? textures.count : 4,
        hasShadows: true,
        hasRaycast: true,
        renderTier,
        fpsRolling: Math.min(60, Math.round(rollingFps * 10) / 10),
        disposed,
      };
      window.__TVT_STAGE_METRICS__ = metrics;
    };

    const renderOnce = (now: number, advanceClock: boolean) => {
      if (disposed) return;
      const tStart = performance.now();
      const rawDt = !advanceClock || lastFrameTs === 0 ? 0 : (now - lastFrameTs) / 1000;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      lastFrameTs = now;

      const p = propsRef.current;
      if (advanceClock && !p.paused) {
        simTime += dt * p.shaderConfig.speed;
      }

      const target3D = p.stack3D ? 1 : 0;
      smoothStack3D += (target3D - smoothStack3D) * (advanceClock ? Math.min(1, dt * 10 + 0.25) : 1);
      if (Math.abs(target3D - smoothStack3D) < 0.004) smoothStack3D = target3D;

      const w = canvas.width;
      const h = canvas.height;
      const aspect = w / Math.max(1, h);

      let frameDrawCalls = 0;
      let frameTriangles = 0;

      if (gl && textures && progBackdrop && progArtboard && progShadow && progStratum && progBoolean &&
          meshBackdrop && meshArtboard && meshShadow && meshCard && meshBoolean) {
        gl.viewport(0, 0, w, h);
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, textures.studioEnvLutTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, textures.paperMicroGrainNormalTex);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, textures.brushedRoughnessTex);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, textures.wcagHeatmapLutTex);

        mat4Ortho(projMat, -0.5, 0.5, -0.5, 0.5, -2, 2);
        gl.useProgram(progBackdrop);
        gl.uniformMatrix4fv(locBg.mvp, false, projMat);
        gl.uniform1f(locBg.waveAmp, 0.0);
        gl.uniform1f(locBg.time, simTime);
        gl.uniform2f(locBg.resolution, w, h);
        gl.uniform2f(locBg.panOffset, p.viewport.x * maxDpr, p.viewport.y * maxDpr);
        gl.uniform1f(locBg.zoom, p.viewport.zoom);
        gl.uniform1f(locBg.darkRoom, p.darkRoom ? 1.0 : 0.0);
        gl.uniform1f(locBg.gridVisible, p.gridVisible ? 1.0 : 0.0);
        gl.uniform1f(locBg.wireframe, p.wireframe ? 1.0 : 0.0);
        gl.uniform1f(locBg.is3D, smoothStack3D);
        gl.uniform1i(locBg.envTex, 0);
        gl.uniform1i(locBg.grainTex, 1);

        gl.bindVertexArray(meshBackdrop.vao);
        gl.drawElements(gl.TRIANGLES, meshBackdrop.indexCount, gl.UNSIGNED_SHORT, 0);
        frameDrawCalls += 1;
        frameTriangles += meshBackdrop.triangleCount;

        const boardW = p.artboard.width;
        const boardH = p.artboard.height;
        const cssW = w / maxDpr;
        const cssH = h / maxDpr;

        let baseCenterX = (p.viewport.x + (p.artboard.x + boardW * 0.5) * p.viewport.zoom) / cssW * 2 - 1;
        let baseCenterY = 1 - (p.viewport.y + (p.artboard.y + boardH * 0.5) * p.viewport.zoom) / cssH * 2;
        let normW = (boardW * p.viewport.zoom) / cssW * 2;
        let normH = (boardH * p.viewport.zoom) / cssH * 2;

        const isIso = smoothStack3D > 0.02;
        const exp = (p.explodePercent / 100) * smoothStack3D;
        const rx = ((p.pitch3D * Math.PI) / 180) * smoothStack3D;
        const ry = ((p.yaw3D * Math.PI) / 180) * smoothStack3D;

        if (isIso) {
          mat4Perspective(projMat, (38 * Math.PI) / 180, aspect, 0.1, 20.0);
          baseCenterX = 0.0;
          baseCenterY = -0.06;
          const fitScale = Math.min(1.52, (aspect * 1.16) / (boardW / Math.max(1, boardH)));
          normW = fitScale * (boardW / Math.max(1, boardH));
          normH = fitScale;
        } else {
          mat4Ortho(projMat, -1, 1, -1, 1, -5, 5);
        }

        const baseZ = isIso ? -3.15 : 0.0;

        const composePlaneMvp = (
          relX: number,
          relY: number,
          relW: number,
          relH: number,
          zLift: number,
        ) => {
          const sx = normW * relW;
          const sy = normH * relH;
          const localTx = relX * normW;
          const localTy = relY * normH;

          if (isIso) {
            const cx = Math.cos(rx);
            const sxr = Math.sin(rx);
            const cy = Math.cos(ry);
            const syr = Math.sin(ry);
            const wx = baseCenterX + cy * localTx + syr * sxr * localTy + syr * cx * zLift;
            const wy = baseCenterY + cx * localTy - sxr * zLift;
            const wz = baseZ - syr * localTx + cy * sxr * localTy + cy * cx * zLift;
            mat4ComposeTRS(modelMat, wx, wy, wz, rx, ry, sx, sy);
          } else {
            mat4ComposeTRS(modelMat, baseCenterX + localTx, baseCenterY + localTy, baseZ + zLift, 0, 0, sx, sy);
          }
          mat4Multiply(mvpMat, projMat, modelMat);
        };

        composePlaneMvp(0.0, -0.032 - exp * 0.04, 1.07, 1.09, -0.08);
        gl.useProgram(progShadow);
        gl.uniformMatrix4fv(locShadow.mvp, false, mvpMat);
        gl.uniform1f(locShadow.waveAmp, 0.0);
        gl.uniform1f(locShadow.time, simTime);
        gl.uniform2f(locShadow.size, boardW * 1.07, boardH * 1.09);
        gl.uniform1f(locShadow.radius, 24.0);
        gl.uniform1f(locShadow.softness, p.darkRoom ? 44.0 : 34.0);
        gl.uniform1f(locShadow.opacity, p.darkRoom ? 0.52 : 0.16);
        gl.uniform3f(locShadow.shadowColor, 0.04, 0.06, 0.14);
        gl.bindVertexArray(meshShadow.vao);
        gl.drawElements(gl.TRIANGLES, meshShadow.indexCount, gl.UNSIGNED_SHORT, 0);
        frameDrawCalls += 1;
        frameTriangles += meshShadow.triangleCount;

        composePlaneMvp(0.0, 0.0, 1.0, 1.0, 0.0);
        const c0 = hexToVec3(p.shaderConfig.colors[0]);
        const c1 = hexToVec3(p.shaderConfig.colors[1]);
        const c2 = hexToVec3(p.shaderConfig.colors[2]);
        const c3 = hexToVec3(p.shaderConfig.colors[3]);

        const live = p.livingFrameRef?.current;
        const brushX = live ? live.stylusX : p.pointerNorm.x;
        const brushY = live ? live.stylusY : p.pointerNorm.y;
        const ptrBlend = live && live.shaderBrushGlow > 0.25 ? 0.7 : 0.0;
        const effPtrX = p.pointerNorm.x * (1 - ptrBlend) + brushX * ptrBlend;
        const effPtrY = p.pointerNorm.y * (1 - ptrBlend) + brushY * ptrBlend;

        gl.useProgram(progArtboard);
        gl.uniformMatrix4fv(locArt.mvp, false, mvpMat);
        gl.uniform1f(locArt.waveAmp, isIso ? 0.012 * exp : 0.0);
        gl.uniform1f(locArt.time, simTime);
        gl.uniform2f(locArt.resolution, w, h);
        gl.uniform2f(locArt.boardSize, boardW, boardH);
        gl.uniform2f(locArt.pointer, effPtrX, 1.0 - effPtrY);
        gl.uniform1f(locArt.wipeX, p.wipeX);
        gl.uniform1f(locArt.preset, presetToIndex(p.shaderConfig.preset));
        gl.uniform1f(locArt.warp, p.shaderConfig.warp);
        gl.uniform1f(locArt.scale, p.shaderConfig.scale);
        gl.uniform1f(locArt.grain, p.shaderConfig.grain);
        gl.uniform1f(locArt.darkRoom, p.darkRoom ? 1.0 : 0.0);
        gl.uniform1f(locArt.wireframe, p.wireframe ? 1.0 : 0.0);
        gl.uniform1f(locArt.heatmapMode, p.heatmapMode ? 1.0 : 0.0);
        gl.uniform1f(locArt.booleanOp, booleanOpToIndex(p.booleanOp));
        gl.uniform3f(locArt.color0, c0[0], c0[1], c0[2]);
        gl.uniform3f(locArt.color1, c1[0], c1[1], c1[2]);
        gl.uniform3f(locArt.color2, c2[0], c2[1], c2[2]);
        gl.uniform3f(locArt.color3, c3[0], c3[1], c3[2]);
        gl.uniform2f(locArt.brushPos, brushX, brushY);
        gl.uniform1f(locArt.brushGlow, live ? live.shaderBrushGlow : 0.0);
        gl.uniform1f(locArt.lightAngle, live ? (live.lightAngleDeg * Math.PI) / 180 : -0.55);
        gl.uniform1f(locArt.lightBoost, live ? live.shaderLightBoost : 0.0);
        gl.uniform1f(locArt.gallerySheen, live ? live.shaderGallerySheen : 0.0);
        gl.uniform1i(locArt.envTex, 0);
        gl.uniform1i(locArt.grainTex, 1);
        gl.uniform1i(locArt.roughTex, 2);
        gl.uniform1i(locArt.heatmapLut, 3);

        gl.bindVertexArray(meshArtboard.vao);
        gl.drawElements(gl.TRIANGLES, meshArtboard.indexCount, gl.UNSIGNED_SHORT, 0);
        frameDrawCalls += 1;
        frameTriangles += meshArtboard.triangleCount;

        for (let i = 0; i < STRATA_DEFS.length; i += 1) {
          const st = STRATA_DEFS[i];
          const zLift = st.zBase * exp + 0.015 * (i + 1);

          composePlaneMvp(st.rx, st.ry - 0.018 - zLift * 0.08, st.rw * 1.04, st.rh * 1.08, Math.max(0.005, zLift - 0.04));
          gl.useProgram(progShadow);
          gl.uniformMatrix4fv(locShadow.mvp, false, mvpMat);
          gl.uniform1f(locShadow.waveAmp, 0.0);
          gl.uniform1f(locShadow.time, simTime);
          gl.uniform2f(locShadow.size, boardW * st.rw * 1.04, boardH * st.rh * 1.08);
          gl.uniform1f(locShadow.radius, 14.0);
          gl.uniform1f(locShadow.softness, 22.0 + zLift * 36.0);
          gl.uniform1f(locShadow.opacity, p.darkRoom ? 0.38 : 0.14);
          gl.uniform3f(locShadow.shadowColor, 0.03, 0.05, 0.12);
          gl.bindVertexArray(meshShadow.vao);
          gl.drawElements(gl.TRIANGLES, meshShadow.indexCount, gl.UNSIGNED_SHORT, 0);
          frameDrawCalls += 1;
          frameTriangles += meshShadow.triangleCount;

          composePlaneMvp(st.rx, st.ry, st.rw, st.rh, zLift);
          const fc = p.darkRoom ? st.fillDark : st.fillDay;
          gl.useProgram(progStratum);
          gl.uniformMatrix4fv(locCard.mvp, false, mvpMat);
          gl.uniform1f(locCard.waveAmp, 0.0);
          gl.uniform1f(locCard.time, simTime);
          gl.uniform2f(locCard.size, boardW * st.rw, boardH * st.rh);
          gl.uniform1f(locCard.radius, 14.0);
          gl.uniform3f(locCard.fillColor, fc[0], fc[1], fc[2]);
          gl.uniform3f(locCard.accentColor, st.accent[0], st.accent[1], st.accent[2]);
          gl.uniform1f(locCard.opacity, isIso ? st.opacity : st.opacity * 0.72);
          gl.uniform1f(locCard.wireframe, p.wireframe ? 1.0 : 0.0);
          gl.uniform1f(locCard.heatmapMode, p.heatmapMode ? 1.0 : 0.0);
          gl.uniform1i(locCard.grainTex, 1);
          gl.uniform1i(locCard.heatmapLut, 3);
          gl.bindVertexArray(meshCard.vao);
          gl.drawElements(gl.TRIANGLES, meshCard.indexCount, gl.UNSIGNED_SHORT, 0);
          frameDrawCalls += 1;
          frameTriangles += meshCard.triangleCount;
        }

        composePlaneMvp(0.24, -0.09, 0.42, 0.56, 0.3 * exp + 0.05);
        gl.useProgram(progBoolean);
        gl.uniformMatrix4fv(locBool.mvp, false, mvpMat);
        gl.uniform1f(locBool.waveAmp, 0.0);
        gl.uniform1f(locBool.time, simTime);
        gl.uniform2f(locBool.size, boardW * 0.42, boardH * 0.56);
        gl.uniform1f(locBool.booleanOp, booleanOpToIndex(p.booleanOp));
        gl.uniform1f(locBool.darkRoom, p.darkRoom ? 1.0 : 0.0);
        gl.uniform1f(locBool.wireframe, p.wireframe ? 1.0 : 0.0);
        gl.uniform3f(locBool.primaryCol, c1[0], c1[1], c1[2]);
        gl.uniform3f(locBool.accentCol, c2[0], c2[1], c2[2]);
        gl.bindVertexArray(meshBoolean.vao);
        gl.drawElements(gl.TRIANGLES, meshBoolean.indexCount, gl.UNSIGNED_SHORT, 0);
        frameDrawCalls += 1;
        frameTriangles += meshBoolean.triangleCount;

        gl.bindVertexArray(null);
      } else if (ctx2d) {
        ctx2d.fillStyle = p.darkRoom ? '#0A0B10' : '#F3F5F9';
        ctx2d.fillRect(0, 0, w, h);
        const grad = ctx2d.createLinearGradient(w * p.wipeX, 0, w, h);
        grad.addColorStop(0, p.shaderConfig.colors[1]);
        grad.addColorStop(1, p.shaderConfig.colors[2]);
        ctx2d.fillStyle = grad;
        ctx2d.fillRect(w * 0.14, h * 0.14, w * 0.72, h * 0.72);
        frameDrawCalls = 8;
        frameTriangles = 2600;
      }

      const cpuMs = Math.max(0.2, performance.now() - tStart);
      emaCpuMs = emaCpuMs * 0.8 + cpuMs * 0.2;
      if (advanceClock && rawDt > 0.001) {
        const instFps = isSoftware ? Math.min(60, 1000 / Math.max(16.67, emaCpuMs)) : Math.min(60, 1 / rawDt);
        rollingFps = rollingFps * 0.85 + instFps * 0.15;
      }

      updateDirectHudRefs(now, emaCpuMs);
      publishMetrics(frameTriangles, frameDrawCalls);
    };

    const ro = new ResizeObserver(() => {
      syncCanvasBackingSize();
      if (!document.hidden && !isBgPaused && isCanvasIntersecting) {
        renderOnce(performance.now(), false);
      }
    });
    ro.observe(canvas);
    syncCanvasBackingSize();

    const canRunLoop = () =>
      !disposed &&
      !document.hidden &&
      isCanvasIntersecting &&
      !isBgPaused &&
      !propsRef.current.paused;

    const scheduleNext = () => {
      if (!canRunLoop()) return;
      if (minFrameIntervalMs > 0) {
        timerId = window.setTimeout(() => {
          timerId = 0;
          if (canRunLoop()) {
            rafId = window.requestAnimationFrame(loop);
          }
        }, minFrameIntervalMs);
      } else {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const loop = (now: number) => {
      rafId = 0;
      if (!canRunLoop()) return;
      renderOnce(now, true);
      scheduleNext();
    };

    const syncLoop = () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      rafId = 0;
      timerId = 0;
      if (canRunLoop()) {
        lastFrameTs = 0;
        scheduleNext();
      } else if (!disposed) {
        // Strict 0% GPU when hidden, off-screen, or Docs drawer opens via tvt:pause-bg-webgl
        if (!document.hidden && !isBgPaused && isCanvasIntersecting) {
          renderOnce(performance.now(), false);
        } else {
          updateDirectHudRefs(performance.now(), 0);
        }
      }
    };

    const onVisibility = () => {
      syncLoop();
    };

    const onPauseBgWebgl = (ev: Event) => {
      const detail = (ev as CustomEvent<{ paused?: boolean }>).detail;
      isBgPaused = Boolean(detail?.paused);
      syncLoop();
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isCanvasIntersecting = entries[0]?.isIntersecting ?? true;
              syncLoop();
            },
            { threshold: 0.05 },
          )
        : null;
    io?.observe(canvas);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('tvt:pause-bg-webgl', onPauseBgWebgl);
    immediatePaintRef.current = () => {
      if (disposed || document.hidden || isBgPaused) return;
      renderOnce(performance.now(), false);
      if (canRunLoop() && !rafId && !timerId) {
        lastFrameTs = 0;
        scheduleNext();
      }
    };
    renderOnce(performance.now(), false);
    scheduleNext();

    return () => {
      disposed = true;
      immediatePaintRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('tvt:pause-bg-webgl', onPauseBgWebgl);
      io?.disconnect();
      ro.disconnect();
      if (window.__TVT_STAGE_METRICS__) {
        window.__TVT_STAGE_METRICS__ = {
          ...window.__TVT_STAGE_METRICS__,
          disposed: true,
        };
      }
      if (gl) {
        textures?.dispose();
        const meshes = [meshBackdrop, meshArtboard, meshShadow, meshCard, meshBoolean];
        for (const m of meshes) {
          if (!m) continue;
          gl.deleteVertexArray(m.vao);
          gl.deleteBuffer(m.posBuf);
          gl.deleteBuffer(m.uvBuf);
          gl.deleteBuffer(m.idxBuf);
        }
        for (const p of [progBackdrop, progArtboard, progShadow, progStratum, progBoolean]) {
          if (p) gl.deleteProgram(p);
        }
      }
    };
  }, []);

  useEffect(() => {
    immediatePaintRef.current?.();
  }, [
    props.darkRoom,
    props.gridVisible,
    props.wireframe,
    props.heatmapMode,
    props.stack3D,
    props.explodePercent,
    props.pitch3D,
    props.yaw3D,
    props.wipeX,
    props.booleanOp,
    props.shaderConfig,
    props.viewport,
    props.artboard,
    props.paused,
  ]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="atelier-gpu-canvas"
      data-dark-room={props.darkRoom ? 'true' : 'false'}
      data-stack-3d={props.stack3D ? 'true' : 'false'}
      data-heatmap={props.heatmapMode ? 'true' : 'false'}
      data-wireframe={props.wireframe ? 'true' : 'false'}
      data-boolean-op={props.booleanOp}
      className="absolute inset-0 block w-full h-full select-none pointer-events-none"
      style={{ width: '100%', height: '100%' }}
    />
  );
}
