import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Award,
  Box,
  Brush,
  Compass,
  Grid3X3,
  Layers,
  Magnet,
  Moon,
  Pause,
  PenTool,
  Play,
  RefreshCw,
  RotateCcw,
  ScanEye,
  SlidersHorizontal,
  Sun,
  SunMedium,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AtelierGpuStage, type EyedropperDomRefs } from '../graphics/AtelierGpuStage';
import { LivingArtistOverlay } from './LivingArtistOverlay';
import {
  STUDIO_PHASES,
  createEmptyStudioFrame,
  getStudioPhaseMeta,
  type StudioFrameSnapshot,
  type StudioPhaseId,
} from '../engines/studioActivityDirector';
import {
  cubicBezierArcLength,
  evaluateBooleanRectOp,
  evaluateCubicBezier,
  type BooleanOpType,
  type CubicBezierSegment,
  type RectBounds,
} from '../engines/geometryKernel';
import {
  SHADER_PALETTES,
  SHADER_PRESETS,
  type ShaderPaletteId,
  type ShaderPresetId,
  type ShaderStudioConfig,
} from '../engines/shaderConfig';
import { clampZoom, getRulerTicks, zoomAtPoint } from '../engines/viewport';
import type { Artboard, CollaboratorCursor, Locale, ToolType, Viewport } from '../types/canvas';

export interface AtelierWorkbenchCanvasProps {
  artboard: Artboard;
  viewport: Viewport;
  onViewportChange: (next: Viewport) => void;
  onStageResize: (size: { width: number; height: number }) => void;
  activeTool: ToolType;
  darkRoom: boolean;
  onToggleDarkRoom: () => void;
  gridVisible: boolean;
  onToggleGrid: () => void;
  wireframe: boolean;
  onToggleWireframe: () => void;
  heatmapMode: boolean;
  onToggleHeatmap: () => void;
  smartGuides: boolean;
  onToggleSmartGuides: () => void;
  stack3D: boolean;
  onToggleStack3D: () => void;
  shaderConfig: ShaderStudioConfig;
  onSelectShaderPreset: (preset: ShaderPresetId) => void;
  onSelectShaderPalette: (paletteId: ShaderPaletteId) => void;
  shaderPaused: boolean;
  onToggleShaderPause: () => void;
  booleanOp: BooleanOpType;
  onSelectBooleanOp: (op: BooleanOpType) => void;
  wipeX: number;
  onChangeWipeX: (x: number) => void;
  bezierSeg: CubicBezierSegment;
  onChangeBezierSeg: (seg: CubicBezierSegment) => void;
  booleanRectA: RectBounds;
  booleanRectB: RectBounds;
  coDesigners: CollaboratorCursor[];
  activeTabs: number;
  crdtLamport: number;
  locale: Locale;
  fpsPillRef: RefObject<HTMLSpanElement | null>;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onAudioDetent?: (pitchRatio?: number) => void;
  onPhaseTransitionAudio?: (phase: StudioPhaseId) => void;
}

export interface Atelier25DOrbitAngles {
  readonly yawDeg: number;
  readonly pitchDeg: number;
}

/**
 * Wave 22 Wide 2.5D Z-Stack Orbit Bounds:
 * Expands isometric strata inspection tilt while preventing gimbal flip-over.
 */
export function clampAtelier25DOrbit(yawDeg: number, pitchDeg: number): Atelier25DOrbitAngles {
  return {
    yawDeg: Math.max(-78, Math.min(78, Math.round(yawDeg))) || 0,
    pitchDeg: Math.max(4, Math.min(72, Math.round(pitchDeg))) || 0,
  };
}

const RULER_SIZE = 20;

const BOOLEAN_OPS: Array<{ id: BooleanOpType; en: string; vi: string }> = [
  { id: 'union', en: 'Union', vi: 'Hợp' },
  { id: 'subtract', en: 'Subtract', vi: 'Trừ' },
  { id: 'intersect', en: 'Intersect', vi: 'Giao' },
  { id: 'exclude', en: 'Exclude', vi: 'Loại' },
];

export function AtelierWorkbenchCanvas({
  artboard,
  viewport,
  onViewportChange,
  onStageResize,
  activeTool,
  darkRoom,
  onToggleDarkRoom,
  gridVisible,
  onToggleGrid,
  wireframe,
  onToggleWireframe,
  heatmapMode,
  onToggleHeatmap,
  smartGuides,
  onToggleSmartGuides,
  stack3D,
  onToggleStack3D,
  shaderConfig,
  onSelectShaderPreset,
  onSelectShaderPalette,
  shaderPaused,
  onToggleShaderPause,
  booleanOp,
  onSelectBooleanOp,
  wipeX,
  onChangeWipeX,
  bezierSeg,
  onChangeBezierSeg,
  booleanRectA,
  booleanRectB,
  coDesigners,
  activeTabs,
  crdtLamport,
  locale,
  fpsPillRef,
  soundEnabled,
  onToggleSound,
  onAudioDetent,
  onPhaseTransitionAudio,
}: AtelierWorkbenchCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState({ width: 928, height: 640 });
  const [pitch3D, setPitch3D] = useState(34);
  const [yaw3D, setYaw3D] = useState(-22);
  const [explodePercent, setExplodePercent] = useState(82);
  const [pointerNorm, setPointerNorm] = useState({ x: 0.62, y: 0.44 });
  const [draggingHandle, setDraggingHandle] = useState<null | 'p0' | 'p1' | 'p2' | 'p3' | 'wipe' | 'pan' | 'orbit'>(null);
  const [studioPhase, setStudioPhase] = useState<StudioPhaseId>('sketch-pass');
  const [autoCycle, setAutoCycle] = useState<boolean>(true);
  const [gpuTier, setGpuTier] = useState<'high-gpu' | 'balanced-swiftshader'>('high-gpu');

  const livingFrameRef = useRef<StudioFrameSnapshot>(createEmptyStudioFrame());
  const rigTelemetryRef = useRef<HTMLSpanElement>(null);
  const activePhaseMeta = useMemo(() => getStudioPhaseMeta(studioPhase), [studioPhase]);

  const handleGpuBackendReady = useCallback(
    (tier: 'high-gpu' | 'balanced-swiftshader') => {
      setGpuTier(tier);
    },
    [],
  );

  const handleSelectStudioPhase = useCallback(
    (nextPhase: StudioPhaseId) => {
      onPhaseTransitionAudio?.(nextPhase);
      startTransition(() => {
        setStudioPhase(nextPhase);
        onChangeWipeX(getStudioPhaseMeta(nextPhase).recommendedWipeX);
      });
    },
    [onChangeWipeX, onPhaseTransitionAudio],
  );

  const handleAutoAdvancePhase = useCallback(
    (nextPhase: StudioPhaseId) => {
      onPhaseTransitionAudio?.(nextPhase);
      startTransition(() => {
        setStudioPhase(nextPhase);
      });
    },
    [onPhaseTransitionAudio],
  );

  const dragOriginRef = useRef({ x: 0, y: 0, vpX: 0, vpY: 0, pitch: 34, yaw: -22 });
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ startDist: number; startViewport: Viewport }>({
    startDist: 0,
    startViewport: viewport,
  });
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  // Direct DOM refs for zero-re-render GPU Eyedropper & RGB Histogram (Rule 9!)
  const swatchRef = useRef<HTMLSpanElement>(null);
  const hexRef = useRef<HTMLSpanElement>(null);
  const oklchRef = useRef<HTMLSpanElement>(null);
  const apcaRef = useRef<HTMLSpanElement>(null);
  const histRRef = useRef<HTMLDivElement>(null);
  const histGRef = useRef<HTMLDivElement>(null);
  const histBRef = useRef<HTMLDivElement>(null);
  const coordRef = useRef<HTMLSpanElement>(null);

  const eyedropperRefs: EyedropperDomRefs = useMemo(
    () => ({
      swatchRef,
      hexRef,
      oklchRef,
      apcaRef,
      histRRef,
      histGRef,
      histBRef,
    }),
    [],
  );

  // Measure stage cleanly via ResizeObserver (never calls scrollTo!)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      const next = { width: Math.max(300, Math.round(r.width)), height: Math.max(280, Math.round(r.height)) };
      setStageSize(next);
      onStageResize(next);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onStageResize]);

  // Rule 12: Anti-Scroll-Trap Wheel Law!
  // Bare wheel scrolls page natively (ZERO preventDefault). Only Ctrl/Meta/Alt+Wheel zooms canvas.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) {
        return;
      }
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const anchor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      onViewportChange(
        zoomAtPoint(viewportRef.current, clampZoom(viewportRef.current.zoom * factor), anchor),
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onViewportChange]);

  const toArtboardLocal = useCallback(
    (clientX: number, clientY: number) => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0, nx: 0.5, ny: 0.5 };
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const worldX = (sx - viewportRef.current.x) / viewportRef.current.zoom;
      const worldY = (sy - viewportRef.current.y) / viewportRef.current.zoom;
      const localX = worldX - artboard.x;
      const localY = worldY - artboard.y;
      return {
        x: localX,
        y: localY,
        nx: Math.max(0, Math.min(1, localX / Math.max(1, artboard.width))),
        ny: Math.max(0, Math.min(1, localY / Math.max(1, artboard.height))),
      };
    },
    [artboard.x, artboard.y, artboard.width, artboard.height],
  );

  // Global pointer drag handling for Bezier handles, Wipe Bar, Pan, and 2.5D Orbit
  useEffect(() => {
    if (!draggingHandle) return;
    const onMove = (e: PointerEvent) => {
      const loc = toArtboardLocal(e.clientX, e.clientY);
      if (draggingHandle === 'wipe') {
        onChangeWipeX(Math.max(0.12, Math.min(0.88, loc.nx)));
        return;
      }
      if (draggingHandle === 'pan') {
        const dx = e.clientX - dragOriginRef.current.x;
        const dy = e.clientY - dragOriginRef.current.y;
        onViewportChange({
          ...viewportRef.current,
          x: Math.round(dragOriginRef.current.vpX + dx),
          y: Math.round(dragOriginRef.current.vpY + dy),
        });
        return;
      }
      if (draggingHandle === 'orbit') {
        const dx = e.clientX - dragOriginRef.current.x;
        const dy = e.clientY - dragOriginRef.current.y;
        const clamped = clampAtelier25DOrbit(
          dragOriginRef.current.yaw + dx * 0.28,
          dragOriginRef.current.pitch - dy * 0.24,
        );
        setYaw3D(clamped.yawDeg);
        setPitch3D(clamped.pitchDeg);
        return;
      }
      // Bezier control point drag clamped inside left vector half
      const cx = Math.max(24, Math.min(artboard.width - 24, Math.round(loc.x)));
      const cy = Math.max(24, Math.min(artboard.height - 24, Math.round(loc.y)));
      onChangeBezierSeg({
        ...bezierSeg,
        [draggingHandle]: { x: cx, y: cy },
      });
    };
    const onUp = () => setDraggingHandle(null);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [
    draggingHandle,
    toArtboardLocal,
    onChangeWipeX,
    onViewportChange,
    artboard.width,
    artboard.height,
    bezierSeg,
    onChangeBezierSeg,
  ]);

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2) {
        const el = stageRef.current;
        if (el) {
          const pts = Array.from(activeTouchesRef.current.values());
          const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          const rect = el.getBoundingClientRect();
          const mid = {
            x: (pts[0].x + pts[1].x) * 0.5 - rect.left,
            y: (pts[0].y + pts[1].y) * 0.5 - rect.top,
          };
          const factor = dist / Math.max(10, pinchRef.current.startDist);
          onViewportChange(
            zoomAtPoint(
              pinchRef.current.startViewport,
              clampZoom(pinchRef.current.startViewport.zoom * factor),
              mid,
            ),
          );
        }
        return;
      }
    }

    const loc = toArtboardLocal(e.clientX, e.clientY);
    // Direct DOM coordinate readout without triggering React state churn on idle hover
    if (coordRef.current) {
      coordRef.current.textContent = `X:${Math.round(loc.x)} Y:${Math.round(loc.y)}`;
    }
    if (!draggingHandle && Math.abs(loc.nx - pointerNorm.x) + Math.abs(loc.ny - pointerNorm.y) > 0.04) {
      setPointerNorm({ x: loc.nx, y: loc.ny });
    }
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2) {
        const pts = Array.from(activeTouchesRef.current.values());
        pinchRef.current = {
          startDist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          startViewport: viewportRef.current,
        };
        setDraggingHandle(null);
        return;
      }
    }

    const isPanButton = e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey);
    if (isPanButton || (!stack3D && activeTool === 'hand' && e.button === 0)) {
      dragOriginRef.current = { x: e.clientX, y: e.clientY, vpX: viewport.x, vpY: viewport.y, pitch: pitch3D, yaw: yaw3D };
      setDraggingHandle('pan');
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer fallback
      }
      return;
    }

    if (e.button !== 0) return;
    if (stack3D) {
      dragOriginRef.current = { x: e.clientX, y: e.clientY, vpX: viewport.x, vpY: viewport.y, pitch: pitch3D, yaw: yaw3D };
      setDraggingHandle('orbit');
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer fallback
      }
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activeTouchesRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Already released
      }
    }
  };

  const deferredBezierSeg = useDeferredValue(bezierSeg);
  const bezierMid = useMemo(() => evaluateCubicBezier(deferredBezierSeg, 0.5), [deferredBezierSeg]);
  const bezierLen = useMemo(() => cubicBezierArcLength(deferredBezierSeg, 16, 1.0), [deferredBezierSeg]);
  const boolEval = useMemo(
    () => evaluateBooleanRectOp(booleanRectA, booleanRectB, booleanOp),
    [booleanRectA, booleanRectB, booleanOp],
  );

  const topTicks = useMemo(
    () => getRulerTicks(viewport.x - RULER_SIZE, viewport.zoom, Math.max(0, stageSize.width - RULER_SIZE)),
    [viewport.x, viewport.zoom, stageSize.width],
  );
  const leftTicks = useMemo(
    () => getRulerTicks(viewport.y - RULER_SIZE, viewport.zoom, Math.max(0, stageSize.height - RULER_SIZE)),
    [viewport.y, viewport.zoom, stageSize.height],
  );

  const artScreenX = viewport.x + artboard.x * viewport.zoom;
  const artScreenY = viewport.y + artboard.y * viewport.zoom;

  const isVi = locale === 'vi';
  const hudBg = darkRoom ? 'rgba(13, 16, 24, 0.92)' : 'rgba(255, 255, 255, 0.94)';
  const hudBorder = darkRoom ? 'rgba(148, 163, 184, 0.24)' : 'rgba(15, 23, 42, 0.14)';
  const hudText = darkRoom ? '#F1F5F9' : '#0F172A';
  const hudMuted = darkRoom ? '#94A3B8' : '#475569';

  const activeModeLabel = stack3D
    ? isVi ? 'Tách lớp 2.5D' : '2.5D Z-Stack'
    : heatmapMode
      ? isVi ? 'Bản đồ APCA' : 'APCA Heatmap'
      : wireframe
        ? isVi ? 'Khung dây CAD' : 'CAD Wireframe'
        : darkRoom
          ? isVi ? 'Phòng tối' : 'Dark Room'
          : isVi ? 'Studio Sáng' : 'Daylight Studio';

  const bezierPathD = `M ${bezierSeg.p0.x} ${bezierSeg.p0.y} C ${bezierSeg.p1.x} ${bezierSeg.p1.y}, ${bezierSeg.p2.x} ${bezierSeg.p2.y}, ${bezierSeg.p3.x} ${bezierSeg.p3.y}`;

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col">
      {/* Studio GPU Control Sub-Bar (Single-Row Crisp Desktop Bar, Clean Mobile Wrap) */}
      <div
        data-testid="shader-studio-bar"
        className="min-h-10 shrink-0 px-2 py-1 border-b flex flex-wrap xl:flex-nowrap items-center justify-between gap-1 select-none z-20"
        style={{
          backgroundColor: 'var(--studio-surface)',
          borderColor: 'var(--studio-border)',
        }}
      >
        {/* Left: 4 GPU Shaders + Palettes + Boolean Op Switcher */}
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1 min-w-0">
          <div
            className="flex items-center h-7 p-0.5 rounded-md border gap-0.5"
            style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
          >
            {SHADER_PRESETS.map((preset) => {
              const active = shaderConfig.preset === preset.id;
              const shortLbl =
                preset.id === 'kinetic-dot-orbit'
                  ? 'SDF'
                  : preset.id === 'liquid-glass-refract'
                    ? 'Caustic'
                    : preset.id === 'liquid-iridescence'
                      ? 'Irid'
                      : 'Mesh';
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`shader-preset-${preset.id}`}
                  onClick={() => onSelectShaderPreset(preset.id)}
                  title={preset.name}
                  className="h-full px-1.5 rounded font-mono-tech text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'var(--studio-accent)' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--studio-text-secondary)',
                  }}
                >
                  {shortLbl}
                </button>
              );
            })}
          </div>

          {/* 4 Studio Palettes */}
          <div className="hidden 2xl:flex items-center gap-1 pl-1 border-l" style={{ borderColor: 'var(--studio-border)' }}>
            {SHADER_PALETTES.map((pal) => {
              const active = shaderConfig.paletteId === pal.id;
              return (
                <button
                  key={pal.id}
                  type="button"
                  data-testid={`shader-palette-${pal.id}`}
                  onClick={() => onSelectShaderPalette(pal.id)}
                  aria-label={`Palette ${pal.name}`}
                  title={pal.name}
                  className="w-4 h-4 rounded-full p-0.5 cursor-pointer flex items-center justify-center"
                  style={{
                    border: active ? '2px solid var(--studio-accent)' : '1px solid var(--studio-border-strong)',
                  }}
                >
                  <span
                    className="w-full h-full rounded-full block"
                    style={{ background: `linear-gradient(135deg, ${pal.colors[1]}, ${pal.colors[2]})` }}
                  />
                </button>
              );
            })}
          </div>

          {/* Interactive Boolean CSG Selector */}
          <div
            data-testid="boolean-op-group"
            className="flex items-center h-7 p-0.5 rounded-md border gap-0.5"
            style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
          >
            {BOOLEAN_OPS.map((op) => {
              const active = booleanOp === op.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  data-testid={`btn-bool-${op.id}`}
                  onClick={() => onSelectBooleanOp(op.id)}
                  className="h-full px-1.5 rounded font-mono-tech text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: active ? '#0891B2' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--studio-text-secondary)',
                  }}
                >
                  {isVi ? op.vi : op.en}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Mode Toggles (Dark Room, 2.5D Explode, Heatmap Lab, Wireframe, Grid, FPS) */}
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="btn-darkroom-toggle"
            onClick={onToggleDarkRoom}
            className="h-7 px-1.5 rounded-md border font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: darkRoom ? '#1E1B4B' : 'var(--studio-surface-2)',
              borderColor: darkRoom ? '#6366F1' : 'var(--studio-border)',
              color: darkRoom ? '#E0E7FF' : 'var(--studio-text)',
            }}
          >
            {darkRoom ? <Sun size={11} /> : <Moon size={11} />}
            <span>{darkRoom ? (isVi ? 'Sáng' : 'Daylight') : (isVi ? 'Tối' : 'Dark Room')}</span>
          </button>

          <button
            type="button"
            data-testid="btn-toggle-3dstack"
            onClick={onToggleStack3D}
            className="h-7 px-1.5 rounded-md border font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: stack3D ? 'var(--studio-accent)' : 'var(--studio-surface-2)',
              borderColor: stack3D ? 'var(--studio-accent)' : 'var(--studio-border)',
              color: stack3D ? '#FFFFFF' : 'var(--studio-text)',
            }}
          >
            <Box size={11} />
            <span>{isVi ? '2.5D' : '2.5D Explode'}</span>
          </button>

          <button
            type="button"
            data-testid="btn-toggle-heatmap"
            onClick={onToggleHeatmap}
            className="h-7 px-1.5 rounded-md border font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: heatmapMode ? '#059669' : 'var(--studio-surface-2)',
              borderColor: heatmapMode ? '#059669' : 'var(--studio-border)',
              color: heatmapMode ? '#FFFFFF' : 'var(--studio-text)',
            }}
          >
            <ScanEye size={11} />
            <span>{isVi ? 'APCA' : 'Heatmap'}</span>
          </button>

          <button
            type="button"
            data-testid="btn-toggle-wireframe"
            onClick={onToggleWireframe}
            className="hidden sm:inline-flex h-7 px-1.5 rounded-md border font-mono-tech text-[10px] font-semibold items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: wireframe ? '#4F46E5' : 'var(--studio-surface-2)',
              borderColor: wireframe ? '#4F46E5' : 'var(--studio-border)',
              color: wireframe ? '#FFFFFF' : 'var(--studio-text)',
            }}
          >
            <Layers size={11} />
            <span>{isVi ? 'Dây' : 'Wire'}</span>
          </button>

          <button
            type="button"
            data-testid="btn-toggle-grid"
            onClick={onToggleGrid}
            aria-label={isVi ? 'Bật tắt lưới' : 'Toggle Grid'}
            title={isVi ? 'Lưới' : 'Grid'}
            className="hidden lg:inline-flex h-7 w-7 rounded-md border items-center justify-center cursor-pointer shrink-0"
            style={{
              backgroundColor: gridVisible ? 'var(--studio-accent-soft)' : 'var(--studio-surface-2)',
              borderColor: gridVisible ? 'var(--studio-accent)' : 'var(--studio-border)',
              color: gridVisible ? 'var(--studio-accent)' : 'var(--studio-text-secondary)',
            }}
          >
            <Grid3X3 size={11} />
          </button>

          <button
            type="button"
            data-testid="btn-toggle-guides"
            onClick={onToggleSmartGuides}
            aria-label={isVi ? 'Bật tắt đường gióng' : 'Toggle Smart Guides'}
            title={isVi ? 'Đường gióng' : 'Smart Guides'}
            className="hidden 2xl:inline-flex h-7 w-7 rounded-md border items-center justify-center cursor-pointer shrink-0"
            style={{
              backgroundColor: smartGuides ? 'rgba(225, 29, 72, 0.14)' : 'var(--studio-surface-2)',
              borderColor: smartGuides ? 'rgba(225, 29, 72, 0.45)' : 'var(--studio-border)',
              color: smartGuides ? '#E11D48' : 'var(--studio-text-secondary)',
            }}
          >
            <Magnet size={11} />
          </button>

          {/* Clamped Real FPS + CPU Duration Pill (Rule 3 & Rule 9 direct DOM ref) */}
          <div
            data-testid="shader-fps-pill"
            aria-live="off"
            className="hidden md:inline-flex items-center gap-1.5 h-7 px-2 rounded-md border font-mono-tech text-[10px] font-semibold tabular-nums shrink-0 whitespace-nowrap"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-cyan)',
            }}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: shaderPaused ? '#D97706' : '#10B981' }}
            />
            <span ref={fpsPillRef}>60 FPS · 1.6ms | SW</span>
          </div>

          <button
            type="button"
            data-testid="btn-shader-play-pause"
            onClick={onToggleShaderPause}
            aria-label={shaderPaused ? 'Resume GPU stage' : 'Pause GPU stage'}
            className="h-7 w-7 rounded-md border flex items-center justify-center cursor-pointer shrink-0"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-text-secondary)',
            }}
          >
            {shaderPaused ? <Play size={11} /> : <Pause size={11} />}
          </button>
        </div>
      </div>

      {/* Wave 18 Living Atelier Session Bar (4 Interactive Choreography Phases + Color Harmony + Auto-Cycle) */}
      <div
        data-testid="living-atelier-session-bar"
        className="min-h-9 shrink-0 px-2 py-1 border-b flex flex-wrap xl:flex-nowrap items-center justify-between gap-1.5 select-none z-20 max-w-full overflow-x-clip"
        style={{
          backgroundColor: 'var(--studio-surface-2)',
          borderColor: 'var(--studio-border)',
        }}
      >
        <div className="flex flex-wrap items-center gap-1 min-w-0">
          <div
            className="hidden sm:inline-flex items-center gap-1.5 pr-2 mr-0.5 border-r font-mono-tech text-[9.5px] font-bold uppercase tracking-wider whitespace-nowrap"
            style={{ borderColor: 'var(--studio-border)', color: 'var(--studio-text-secondary)' }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: activePhaseMeta.accentHex,
                boxShadow: `0 0 8px ${activePhaseMeta.accentHex}`,
              }}
            />
            <span>{isVi ? 'Xưởng Sống' : 'Living Atelier'}</span>
          </div>

          {STUDIO_PHASES.map((p) => {
            const active = studioPhase === p.id;
            const PhaseIcon =
              p.id === 'sketch-pass'
                ? PenTool
                : p.id === 'shader-paint'
                  ? Brush
                  : p.id === 'light-sculpt'
                    ? SunMedium
                    : Award;
            return (
              <button
                key={p.id}
                type="button"
                data-testid={`studio-phase-${p.id}`}
                aria-pressed={active}
                onClick={() => handleSelectStudioPhase(p.id)}
                className="h-6 px-2 rounded-md border font-mono-tech text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: active ? p.accentHex : 'var(--studio-surface)',
                  borderColor: active ? p.accentHex : 'var(--studio-border)',
                  color: active ? '#FFFFFF' : 'var(--studio-text-secondary)',
                }}
              >
                <PhaseIcon size={10.5} />
                <span>{isVi ? p.labelVi : p.labelEn}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Dynamic Phase Color-Harmony Spectrum Swatches */}
          <div
            data-testid="living-harmony-swatches"
            className="hidden lg:flex items-center gap-1 px-1.5 h-6 rounded-md border"
            style={{ backgroundColor: 'var(--studio-surface)', borderColor: 'var(--studio-border)' }}
            title={isVi ? 'Quang phổ hòa sắc Studio' : 'Studio Color Harmony Spectrum'}
          >
            {activePhaseMeta.harmonySwatches.map((swatch, idx) => (
              <span
                key={`${activePhaseMeta.id}-sw-${idx}`}
                className="w-2.5 h-2.5 rounded-full border border-black/15"
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>

          <span
            ref={rigTelemetryRef}
            className="hidden 2xl:inline-flex font-mono-tech text-[9.5px] font-semibold tabular-nums whitespace-nowrap"
            style={{ color: 'var(--studio-text-muted)' }}
          >
            RIG -32° · P 74%
          </span>

          {/* Opt-In Procedural Web Audio Foley Pill (Muted by default, 0 AudioContext until clicked!) */}
          <button
            type="button"
            data-testid="btn-atelier-sound"
            aria-pressed={soundEnabled}
            onClick={onToggleSound}
            title={
              isVi
                ? 'Bật / tắt âm thanh tổng hợp Web Audio Atelier (mặc định tắt)'
                : 'Toggle procedural Web Audio atelier foley (muted by default)'
            }
            className="h-6 px-2 rounded-md border font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
            style={{
              backgroundColor: soundEnabled
                ? 'rgba(16, 185, 129, 0.14)'
                : 'var(--studio-surface)',
              borderColor: soundEnabled ? '#059669' : 'var(--studio-border)',
              color: soundEnabled ? '#059669' : 'var(--studio-text-secondary)',
            }}
          >
            {soundEnabled ? <Volume2 size={10.5} /> : <VolumeX size={10.5} />}
            <span>
              {soundEnabled
                ? isVi
                  ? 'Âm Thanh: BẬT'
                  : 'Sound: ON'
                : isVi
                  ? 'Âm Thanh: TẮT'
                  : 'Sound: OFF'}
            </span>
          </button>

          <button
            type="button"
            data-testid="btn-studio-autocycle"
            aria-pressed={autoCycle}
            onClick={() => {
              onAudioDetent?.(1.06);
              startTransition(() => setAutoCycle((prev) => !prev));
            }}
            className="h-6 px-2 rounded-md border font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: autoCycle ? 'var(--studio-accent-soft)' : 'var(--studio-surface)',
              borderColor: autoCycle ? 'var(--studio-accent)' : 'var(--studio-border)',
              color: autoCycle ? 'var(--studio-accent)' : 'var(--studio-text-secondary)',
            }}
          >
            <RefreshCw size={10} />
            <span>{isVi ? 'Tự động' : 'Auto-Cycle'}</span>
          </button>
        </div>
      </div>

      {/* Main Full-Bleed WebGL2 Hybrid Stage Viewport (>= 64% x 640px at 1440x900) */}
      <div
        ref={stageRef}
        data-testid="canvas-stage"
        onPointerMove={handleStagePointerMove}
        onPointerDown={handleStagePointerDown}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        onContextMenu={(e) => e.preventDefault()}
        className="flex-1 min-h-[520px] sm:min-h-[580px] relative overflow-hidden touch-none select-none"
        style={{
          cursor:
            draggingHandle === 'pan' || draggingHandle === 'orbit'
              ? 'grabbing'
              : stack3D || activeTool === 'hand'
                ? 'grab'
                : 'default',
        }}
      >
        {/* ONE Persistent Full-Bleed WebGL2 GPU Canvas (NEVER unmounted across modes!) */}
        <AtelierGpuStage
          shaderConfig={shaderConfig}
          artboard={artboard}
          viewport={viewport}
          darkRoom={darkRoom}
          gridVisible={gridVisible}
          wireframe={wireframe}
          heatmapMode={heatmapMode}
          stack3D={stack3D}
          explodePercent={explodePercent}
          pitch3D={pitch3D}
          yaw3D={yaw3D}
          wipeX={wipeX}
          booleanOp={booleanOp}
          pointerNorm={pointerNorm}
          paused={shaderPaused}
          fpsPillRef={fpsPillRef}
          eyedropperRefs={eyedropperRefs}
          livingFrameRef={livingFrameRef}
          onBackendReady={handleGpuBackendReady}
        />

        {/* Wave 18 Living Digital Artist Studio Overlay (Animated Avatar, Stylus Halo, Brush Trails & Softbox Rig) */}
        <LivingArtistOverlay
          phase={studioPhase}
          autoCycle={autoCycle}
          onAutoAdvancePhase={handleAutoAdvancePhase}
          livingFrameRef={livingFrameRef}
          artboard={artboard}
          viewport={viewport}
          stageSize={stageSize}
          darkRoom={darkRoom}
          stack3D={stack3D}
          paused={shaderPaused}
          softwareGpu={gpuTier === 'balanced-swiftshader'}
          locale={locale}
          rigTelemetryRef={rigTelemetryRef}
        />

        {/* Crisp Architectural Pixel Rulers (2D Mode) */}
        {!stack3D && (
          <>
            <div
              className="absolute top-0 left-0 z-20 border-r border-b flex items-center justify-center font-mono-tech text-[8px] font-semibold"
              style={{
                width: RULER_SIZE,
                height: RULER_SIZE,
                backgroundColor: hudBg,
                borderColor: hudBorder,
                color: hudMuted,
              }}
            >
              PX
            </div>
            <div
              className="absolute top-0 right-0 z-10 border-b overflow-hidden pointer-events-none"
              style={{
                left: RULER_SIZE,
                height: RULER_SIZE,
                backgroundColor: hudBg,
                borderColor: hudBorder,
              }}
            >
              {topTicks.map((tick) => (
                <div key={`tx-${tick.canvasValue}`} className="absolute bottom-0" style={{ left: tick.screenPos }}>
                  <div style={{ width: 1, height: tick.major ? 7 : 3, backgroundColor: hudBorder }} />
                  {tick.major && (
                    <span className="absolute left-1 -top-3 font-mono-tech text-[8px]" style={{ color: hudMuted }}>
                      {tick.canvasValue}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div
              className="absolute bottom-0 left-0 z-10 border-r overflow-hidden pointer-events-none"
              style={{
                top: RULER_SIZE,
                width: RULER_SIZE,
                backgroundColor: hudBg,
                borderColor: hudBorder,
              }}
            >
              {leftTicks.map((tick) => (
                <div key={`ty-${tick.canvasValue}`} className="absolute right-0" style={{ top: tick.screenPos }}>
                  <div style={{ height: 1, width: tick.major ? 7 : 3, backgroundColor: hudBorder }} />
                  {tick.major && (
                    <span className="absolute -left-3 top-2 font-mono-tech text-[7.5px] origin-top-left -rotate-90" style={{ color: hudMuted }}>
                      {tick.canvasValue}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {/* Top-Left Live Mode Status Pill (Rule 7 dynamic state indicator, ZERO) */}
        <div
          data-testid="stage-mode-hud"
          className="absolute top-[22px] left-7 z-20 px-2.5 py-0.5 rounded-lg border font-mono-tech text-[10px] font-semibold flex items-center gap-2 pointer-events-none"
          style={{ backgroundColor: hudBg, borderColor: hudBorder, color: hudText }}
        >
          <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />
          <span>{activeModeLabel}</span>
          <span style={{ color: hudMuted }}>|</span>
          <span style={{ color: '#0891B2' }}>{booleanOp.toUpperCase()} · {Math.round(boolEval.resultArea).toLocaleString()} px²</span>
        </div>

        {/* 2.5D Isometric Z-Stack Floating HUD (Zero, Same Persistent Canvas!) */}
        {stack3D && (
          <div
            data-testid="zstack-hud"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-16 left-7 z-20 w-52 rounded-xl border p-2.5 space-y-2 shadow-xl"
            style={{ backgroundColor: hudBg, borderColor: hudBorder, color: hudText }}
          >
            <div className="flex items-center justify-between font-mono-tech text-[10px] font-semibold">
              <span className="flex items-center gap-1 text-indigo-500">
                <Compass size={11} />
                <span>2.5D Z-STACK</span>
              </span>
              <button
                type="button"
                data-testid="btn-zstack-reset"
                onClick={() => {
                  setPitch3D(34);
                  setYaw3D(-22);
                  setExplodePercent(82);
                }}
                aria-label="Reset 2.5D camera"
                className="p-1 rounded hover:opacity-80 cursor-pointer"
                style={{ color: hudMuted }}
              >
                <RotateCcw size={10} />
              </button>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between font-mono-tech text-[9.5px]" style={{ color: hudMuted }}>
                <span>Z-DEPTH</span>
                <span style={{ color: '#0891B2' }}>{explodePercent}%</span>
              </div>
              <input
                type="range"
                data-testid="zstack-explode-slider"
                aria-label="Z-Depth Explode"
                min={0}
                max={100}
                step={5}
                value={explodePercent}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setExplodePercent(next);
                  onAudioDetent?.(0.85 + (next / 100) * 0.45);
                }}
                className="w-full studio-range"
              />
            </div>
            <div className="space-y-1 pt-1 border-t font-mono-tech text-[9.5px]" style={{ borderColor: hudBorder }}>
              {[
                ['Z+0', 'Shader + Wipe Base', '#06B6D4'],
                ['Z+44', 'Vector Surface', '#6366F1'],
                ['Z+88', 'Boolean SDF Mesh', '#10B981'],
                ['Z+132', 'Auto-Layout & CTA', '#F43F5E'],
              ].map(([z, lbl, col]) => (
                <div key={z} className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: col }} />
                    <span>{lbl}</span>
                  </span>
                  <span style={{ color: col }}>{z}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Synchronized 2D Interactive SVG Vector / Bezier / Smart-Guides / Wipe / CRDT Overlay */}
        {!stack3D && (
          <div
            className="absolute pointer-events-none z-10"
            style={{
              left: artScreenX,
              top: artScreenY,
              width: artboard.width,
              height: artboard.height,
              transform: `scale(${viewport.zoom})`,
              transformOrigin: 'top left',
            }}
          >
            {/* Artboard Header Metadata (Compact Left-Aligned so Top-Right Artist Vignette has 100% Open Sky) */}
            <div
              className="absolute left-0 flex items-center gap-3 font-mono-tech font-semibold whitespace-nowrap"
              style={{ top: -22, fontSize: 11, color: hudMuted }}
            >
              <span>01 · {artboard.name} · WebGL2 Hybrid</span>
              <span>
                {artboard.width}×{artboard.height} · Wipe {Math.round(wipeX * 100)}%
              </span>
            </div>

            {/* Crisp Artboard Typography & Cards Composed 1:1 Over WebGL2 Strata */}
            <div className="absolute inset-0 overflow-hidden rounded-[20px]">
              {/* Stratum 4 Eyebrow Badge (Top-Left, aligned with WebGL2 top accent strip) */}
              <div
                className="absolute flex items-center justify-between px-3 rounded-lg"
                style={{ left: 48, top: 44, width: 370, height: 42 }}
              >
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                  ATELIER VECTOR · W3C DTCG
                </span>
                <span className="font-mono-tech text-[9.5px] font-semibold text-cyan-600 dark:text-cyan-300">
                  OKLCH · APCA
                </span>
              </div>

              {/* Clean Studio Heading between Stratum 4 and Bezier Card (ZERO collision!) */}
              <div className="absolute" style={{ left: 52, top: 96, width: 365 }}>
                <div
                  className="font-display font-bold leading-tight tracking-tight"
                  style={{
                    fontSize: 22,
                    color: darkRoom ? '#F8FAFC' : '#0F172A',
                  }}
                >
                  Parametric Design Engine
                </div>
                <div
                  className="mt-0.5 font-mono-tech text-[11px]"
                  style={{ color: darkRoom ? '#94A3B8' : '#334155' }}
                >
                  de Casteljau L={bezierLen.toFixed(1)}px · APCA Lc +99
                </div>
              </div>

              {/* Right GPU Column: Live Boolean SDF Header Badge aligned 1:1 with Stratum 2 */}
              <div
                className="absolute flex items-center justify-between px-3.5 rounded-xl border"
                style={{
                  left: 460,
                  top: 52,
                  width: 356,
                  height: 68,
                  backgroundColor: darkRoom ? 'rgba(10, 12, 20, 0.84)' : 'rgba(255, 255, 255, 0.88)',
                  borderColor: darkRoom ? 'rgba(6, 182, 212, 0.45)' : 'rgba(79, 70, 229, 0.28)',
                }}
              >
                <div>
                  <div
                    className="font-mono-tech text-[9.5px] font-bold uppercase tracking-wider"
                    style={{ color: darkRoom ? '#22D3EE' : '#4F46E5' }}
                  >
                    GPU BOOLEAN CSG · {booleanOp.toUpperCase()}
                  </div>
                  <div
                    className="font-mono-tech text-[11px] mt-0.5"
                    style={{ color: darkRoom ? '#94A3B8' : '#475569' }}
                  >
                    Signed Distance Field · Single-Pass Wipe
                  </div>
                </div>
                <span
                  className="font-mono-tech text-[13px] font-bold"
                  style={{ color: darkRoom ? '#F8FAFC' : '#0F172A' }}
                >
                  {Math.round(boolEval.resultArea).toLocaleString()} px²
                </span>
              </div>

              {/* Bottom-Left Auto-Layout Strip aligned 1:1 with Stratum 3 */}
              <div
                className="absolute flex items-center justify-between px-3.5 rounded-xl border"
                style={{
                  left: 48,
                  bottom: 48,
                  width: 370,
                  height: 52,
                  backgroundColor: darkRoom ? 'rgba(15, 20, 34, 0.88)' : 'rgba(255, 255, 255, 0.92)',
                  borderColor: darkRoom ? 'rgba(16, 185, 129, 0.42)' : 'rgba(16, 185, 129, 0.35)',
                }}
              >
                <div className="font-mono-tech text-[10.5px] font-semibold" style={{ color: darkRoom ? '#E2E8F0' : '#0F172A' }}>
                  AUTO-LAYOUT FLEX · GAP 16PX
                </div>
                <span className="font-mono-tech text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-600 text-white">
                  AAA 16.5:1
                </span>
              </div>
            </div>

            {/* Interactive SVG Cubic Bezier Handles + Auto-Layout Smart Redline Guides */}
            <svg
              viewBox={`0 0 ${artboard.width} ${artboard.height}`}
              className="absolute inset-0 w-full h-full overflow-visible"
              fill="none"
            >
              {/* Smart Auto-Layout Coral Redline Spacing Guides */}
              {smartGuides && (
                <g data-testid="smart-guides-overlay">
                  <line x1={0} y1={65} x2={48} y2={65} stroke="#E11D48" strokeWidth={1.6} strokeDasharray="4 3" />
                  <rect x={8} y={46} width={34} height={15} rx={4} fill="#E11D48" />
                  <text x={25} y={56.5} textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontFamily="monospace" fontWeight="700">
                    48px
                  </text>
                  <line x1={418} y1={86} x2={460} y2={86} stroke="#E11D48" strokeWidth={1.6} strokeDasharray="4 3" />
                  <rect x={422} y={66} width={34} height={15} rx={4} fill="#E11D48" />
                  <text x={439} y={76.5} textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontFamily="monospace" fontWeight="700">
                    42px
                  </text>
                  <line x1={artboard.width * 0.5} y1={0} x2={artboard.width * 0.5} y2={artboard.height} stroke="#E11D48" strokeWidth={1} strokeDasharray="6 6" opacity={0.35} />
                </g>
              )}

              {/* Live Cubic Bezier Tangent Levers */}
              <line x1={bezierSeg.p0.x} y1={bezierSeg.p0.y} x2={bezierSeg.p1.x} y2={bezierSeg.p1.y} stroke="#0891B2" strokeWidth={1.6} strokeDasharray="4 3" />
              <line x1={bezierSeg.p3.x} y1={bezierSeg.p3.y} x2={bezierSeg.p2.x} y2={bezierSeg.p2.y} stroke="#0891B2" strokeWidth={1.6} strokeDasharray="4 3" />

              {/* Crisp Cubic Bezier Curve */}
              <path
                data-testid="bezier-live-curve"
                d={bezierPathD}
                stroke={darkRoom ? '#38BDF8' : '#4F46E5'}
                strokeWidth={3.2}
                strokeLinecap="round"
              />

              {/* Exact de Casteljau Midpoint B(0.5) */}
              <circle cx={bezierMid.x} cy={bezierMid.y} r={5} fill="#10B981" stroke="#FFFFFF" strokeWidth={2} />
              <rect x={bezierMid.x - 42} y={bezierMid.y - 26} width={84} height={18} rx={5} fill={darkRoom ? '#0F172A' : '#1E1B4B'} />
              <text
                x={bezierMid.x}
                y={bezierMid.y - 14}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="9.5"
                fontFamily="monospace"
                fontWeight="700"
              >
                L={bezierLen.toFixed(1)}px
              </text>

              {/* Draggable Anchor Nodes (P0, P3) & Control Handles (P1, P2) */}
              {(['p0', 'p1', 'p2', 'p3'] as const).map((key) => {
                const pt = bezierSeg[key];
                const isAnchor = key === 'p0' || key === 'p3';
                return (
                  <g
                    key={key}
                    data-testid={`bezier-handle-${key}`}
                    className="pointer-events-auto cursor-grab"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDraggingHandle(key);
                    }}
                  >
                    {isAnchor ? (
                      <rect
                        x={pt.x - 6}
                        y={pt.y - 6}
                        width={12}
                        height={12}
                        rx={2.5}
                        fill="#FFFFFF"
                        stroke="#4F46E5"
                        strokeWidth={2.4}
                      />
                    ) : (
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={6}
                        fill="#06B6D4"
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Interactive Single-Pass Split-Screen Wipe Bar Handle */}
            <div
              data-testid="wipe-bar-handle"
              onPointerDown={(e) => {
                e.stopPropagation();
                setDraggingHandle('wipe');
              }}
              title="Drag Split-Screen Wipe Bar (Raw Vector Base | Live GPU Shader / APCA Heatmap)"
              className="absolute top-0 bottom-0 z-20 w-7 -ml-3.5 cursor-ew-resize pointer-events-auto flex flex-col items-center justify-between py-3"
              style={{ left: `${wipeX * 100}%` }}
            >
              <span
                className="px-2 py-0.5 rounded-full border font-mono-tech text-[9.5px] font-bold whitespace-nowrap shadow-md"
                style={{ backgroundColor: hudBg, borderColor: '#4F46E5', color: hudText }}
              >
                {heatmapMode ? 'VECTOR | APCA' : 'VECTOR | GLSL'}
              </span>
              <span
                className="w-6 h-6 rounded-full border-2 flex items-center justify-center shadow-lg"
                style={{ backgroundColor: '#4F46E5', borderColor: '#FFFFFF', color: '#FFFFFF' }}
              >
                <SlidersHorizontal size={11} />
              </span>
              <span className="h-2" />
            </div>

            {/* Multi-Cursor CRDT Collaborator Ghosts (Scaled proportionally in artboard space!) */}
            {coDesigners.map((peer) => {
              if (!peer.active) return null;
              return (
                <div
                  key={peer.id}
                  data-testid={`crdt-cursor-${peer.id}`}
                  className="absolute pointer-events-none transition-transform duration-700 ease-out"
                  style={{
                    left: 0,
                    top: 0,
                    transform: `translate3d(${peer.x}px, ${peer.y}px, 0)`,
                  }}
                >
                  <svg width="16" height="18" viewBox="0 0 18 20" fill="none">
                    <path d="M1 1L16 8.5L9.2 10.7L6.8 18L1 1Z" fill={peer.color} stroke="#FFFFFF" strokeWidth="1.6" strokeLinejoin="round" />
                  </svg>
                  <div
                    className="ml-3 -mt-1 px-2 py-0.5 rounded-md font-mono-tech text-[10px] font-semibold text-white whitespace-nowrap shadow-md"
                    style={{ backgroundColor: peer.color }}
                  >
                    {peer.name} · {peer.role}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom-Left Compact Telemetry & Ctrl+Scroll Zoom Hint (Zero) */}
        <div
          className="absolute bottom-3 left-7 z-20 h-7 px-3 rounded-full border flex items-center gap-2.5 font-mono-tech text-[10px] font-medium whitespace-nowrap pointer-events-none"
          style={{ backgroundColor: hudBg, borderColor: hudBorder, color: hudText }}
        >
          <span ref={coordRef} className="min-w-[76px] tabular-nums">X:430 Y:280</span>
          <span style={{ color: hudMuted }}>|</span>
          <span className="hidden md:inline" style={{ color: hudMuted }}>
            {isVi ? 'Chuột phải: Di chuyển · Ctrl+Cuộn: Thu phóng · Kéo Wipe' : 'Right-Drag: Pan · Ctrl+Scroll: Zoom · Drag Wipe'}
          </span>
          <span className="hidden md:inline" style={{ color: hudMuted }}>|</span>
          <span data-testid="stage-collab-badge" className="text-emerald-600 dark:text-emerald-400 font-semibold">
            CRDT L:{crdtLamport} · {activeTabs} {activeTabs === 1 ? 'Tab' : 'Tabs'}
          </span>
        </div>

        {/* Bottom-Right Live GPU Pixel Eyedropper & RGB Histogram (Direct DOM Refs, Zero rAF setState) */}
        <div
          data-testid="gpu-eyedropper-card"
          className="hidden sm:flex absolute bottom-3 right-3 z-20 rounded-xl border px-3 py-2 items-center gap-3 shadow-lg pointer-events-none"
          style={{ backgroundColor: hudBg, borderColor: hudBorder, color: hudText }}
        >
          <div className="flex items-center gap-2">
            <span
              ref={swatchRef}
              className="w-7 h-7 rounded-lg border shrink-0"
              style={{ backgroundColor: '#4F46E5', borderColor: hudBorder }}
            />
            <div className="font-mono-tech leading-tight">
              <div className="flex items-center gap-1.5 text-[10px] font-bold">
                <span ref={hexRef}>#4F46E5</span>
                <span ref={apcaRef} className="text-[9px] px-1 py-0.2 rounded bg-indigo-500/15 text-indigo-500">
                  Lc +72
                </span>
              </div>
              <span ref={oklchRef} className="block text-[9px]" style={{ color: hudMuted }}>
                oklch(0.52 0.23 274)
              </span>
            </div>
          </div>
          <div className="w-16 space-y-1">
            <div className="h-1.5 rounded-full overflow-hidden bg-slate-500/20">
              <div ref={histRRef} className="h-full bg-rose-500 rounded-full" style={{ width: '31%' }} />
            </div>
            <div className="h-1.5 rounded-full overflow-hidden bg-slate-500/20">
              <div ref={histGRef} className="h-full bg-emerald-500 rounded-full" style={{ width: '28%' }} />
            </div>
            <div className="h-1.5 rounded-full overflow-hidden bg-slate-500/20">
              <div ref={histBRef} className="h-full bg-indigo-500 rounded-full" style={{ width: '90%' }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
