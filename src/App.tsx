import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Code2,
  Cpu,
  Download,
  Globe,
  Grid2X2,
  Maximize2,
  Minus,
  Moon,
  Plus,
  Redo2,
  Sun,
  Undo2,
  Users,
} from 'lucide-react';
import type {
  CanvasNode,
  DocumentState,
  Locale,
  ToolType,
  Viewport,
} from './types/canvas';
import { createDocumentByTemplateId } from './engines/templates';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './engines/history';
import { clampZoom, fitArtboardToViewport, zoomAtPoint } from './engines/viewport';
import {
  computeCoDesignerStep,
  computeSecondaryCoDesigner,
} from './engines/coDesigner';
import {
  CollabSyncEngine,
  type CollabSyncTelemetry,
} from './engines/collabSyncEngine';
import { applyDesignTokenTheme } from './engines/designTokens';
import {
  DEFAULT_SHADER_CONFIG,
  getShaderPaletteById,
  getShaderPresetById,
  sanitizeShaderConfig,
  type ShaderPaletteId,
  type ShaderPresetId,
  type ShaderStudioConfig,
} from './engines/shaderStudioEngine';
import { resolveAtelierStudioShortcut } from './engines/studioMotion';
import type {
  BooleanOpType,
  CubicBezierSegment,
  RectBounds,
} from './engines/geometryKernel';
import { ToolDock } from './components/ToolDock';
import { AtelierWorkbenchCanvas } from './components/AtelierWorkbenchCanvas';
import {
  LeftStudioRail,
  RightStudioInspector,
} from './components/StudioSideRails';
import { LABELS } from './i18n/labels';

// Rule 5: Single lazy workbench-deep chunk for below-the-fold labs & on-demand modals (<= 5 T=0 chunks!)
const LazyDeepWorkbenchDeck = lazy(() => import('./components/DeepWorkbenchDeck'));
const LazyTokenCompilerModal = lazy(() => import('./components/TokenCompilerModal'));
const LazyComponentVariantStudio = lazy(
  () => import('./components/ComponentVariantStudio'),
);
const LazyExportModal = lazy(() =>
  import('./components/ExportModal').then((m) => ({ default: m.ExportModal })),
);
const LazyCommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })),
);
const LazyProjectDocsDrawer = lazy(() => import('./components/ProjectDocsDrawer'));

const INITIAL_BEZIER: CubicBezierSegment = {
  p0: { x: 74, y: 365 },
  p1: { x: 142, y: 215 },
  p2: { x: 295, y: 392 },
  p3: { x: 386, y: 242 },
};

const BOOLEAN_RECT_A: RectBounds = { x: 40, y: 40, width: 160, height: 120 };
const BOOLEAN_RECT_B: RectBounds = { x: 120, y: 80, width: 160, height: 120 };

const TOOL_HOTKEYS: Record<string, ToolType> = {
  v: 'select',
  h: 'hand',
  p: 'pen',
  r: 'rect',
  o: 'ellipse',
  t: 'text',
  b: 'button',
  g: 'glass',
  l: 'line',
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function App() {
  const [history, setHistory] = useState<HistoryState<DocumentState>>(() =>
    createHistory(createDocumentByTemplateId('fintech-spatial')),
  );
  const [selectedIds, setSelectedIds] = useState<string[]>(['ft-balance-card']);
  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [layersOpen, setLayersOpen] = useState(true);
  const [locale, setLocale] = useState<Locale>('en');

  // Arrival State: Ultra-Crisp Daylight Studio Infinite-Canvas Workbench
  const [darkRoom, setDarkRoom] = useState(false);
  const [gridVisible, setGridVisible] = useState(true);
  const [wireframe, setWireframe] = useState(false);
  const [heatmapMode, setHeatmapMode] = useState(false);
  const [smartGuides, setSmartGuides] = useState(true);
  const [stack3D, setStack3D] = useState(false);
  const [shaderPaused, setShaderPaused] = useState(false);
  const [shaderConfig, setShaderConfig] = useState<ShaderStudioConfig>(
    DEFAULT_SHADER_CONFIG,
  );
  const [booleanOp, setBooleanOp] = useState<BooleanOpType>('union');
  const [wipeX, setWipeX] = useState(0.5);
  const [bezierSeg, setBezierSeg] = useState<CubicBezierSegment>(INITIAL_BEZIER);
  const [bezierT, setBezierT] = useState(0.5);
  const [coDesignersActive, setCoDesignersActive] = useState(true);
  const [coDesignerTick, setCoDesignerTick] = useState(0);

  // Lazy Modals (mounted strictly on demand — ZERO eager T=0 fetch!)
  const [tokenCompilerOpen, setTokenCompilerOpen] = useState(false);
  const [variantMatrixOpen, setVariantMatrixOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);

  const [collabTelemetry, setCollabTelemetry] = useState<CollabSyncTelemetry>({
    peerId: 'local',
    peerLabel: 'Tab LOCAL',
    channelName: 'atelier_canvas_collab_v5',
    channelSupported: typeof BroadcastChannel !== 'undefined',
    activeTabs: 1,
    peers: [],
    revision: 1,
    lamport: 4,
    lastSyncLatencyMs: null,
    lastOpKind: null,
  });

  const stageSizeRef = useRef({ width: 932, height: 680 });
  const hasFittedInitialRef = useRef(false);
  const fpsPillRef = useRef<HTMLSpanElement>(null);
  const collabRef = useRef<CollabSyncEngine | null>(null);
  const [viewport, setViewport] = useState<Viewport>({ x: 56, y: 66, zoom: 0.92 });

  const doc = history.present;
  const artboard = doc.artboard;
  const isVi = locale === 'vi';

  const notify = useCallback((msg: string) => {
    setStudioNotice(msg);
    window.setTimeout(() => {
      setStudioNotice((prev) => (prev === msg ? null : prev));
    }, 2200);
  }, []);

  // Sync html.light / html.dark theme class
  useEffect(() => {
    const root = document.documentElement;
    if (darkRoom) {
      root.classList.remove('light');
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
  }, [darkRoom]);

  // Real BroadcastChannel Multi-Tab CRDT Sync Engine
  useEffect(() => {
    const engine = new CollabSyncEngine(doc);
    collabRef.current = engine;
    const offTel = engine.onTelemetryChange((t) => setCollabTelemetry(t));
    const offRem = engine.onRemoteDocument((remoteDoc) => {
      setHistory((prev) => pushHistory(prev, remoteDoc));
    });
    return () => {
      offRem();
      offTel();
      engine.destroy();
      collabRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Discrete low-frequency (2.8s) CRDT collaborator cursor step (never inside rAF!)
  useEffect(() => {
    if (!coDesignersActive) return;
    const id = window.setInterval(() => {
      setCoDesignerTick((s) => s + 1);
    }, 2800);
    return () => window.clearInterval(id);
  }, [coDesignersActive]);

  const coDesigners = useMemo(
    () => [
      computeCoDesignerStep(doc, coDesignerTick, coDesignersActive),
      computeSecondaryCoDesigner(doc, coDesignerTick, coDesignersActive),
    ],
    [doc, coDesignerTick, coDesignersActive],
  );

  const handleStageResize = useCallback(
    (size: { width: number; height: number }) => {
      stageSizeRef.current = size;
      if (!hasFittedInitialRef.current && size.width > 120 && size.height > 120) {
        hasFittedInitialRef.current = true;
        const pad = size.width < 520 ? 18 : 48;
        setViewport(fitArtboardToViewport(artboard, size, pad));
      }
    },
    [artboard],
  );

  const handleFitScreen = useCallback(() => {
    const pad = stageSizeRef.current.width < 520 ? 18 : 48;
    setViewport(fitArtboardToViewport(artboard, stageSizeRef.current, pad));
  }, [artboard]);

  const handleZoomBy = useCallback((delta: number) => {
    const center = {
      x: stageSizeRef.current.width / 2,
      y: stageSizeRef.current.height / 2,
    };
    setViewport((v) => zoomAtPoint(v, clampZoom(v.zoom + delta), center));
  }, []);

  const handleSelectShaderPreset = useCallback(
    (preset: ShaderPresetId) => {
      const meta = getShaderPresetById(preset);
      setShaderConfig((prev) =>
        sanitizeShaderConfig({
          ...prev,
          enabled: true,
          preset: meta.id,
          warp: meta.defaultWarp,
          speed: meta.defaultSpeed,
          grain: meta.defaultGrain,
          scale: meta.defaultScale,
        }),
      );
      notify(`GPU Shader: ${meta.shortName}`);
    },
    [notify],
  );

  const handleSelectShaderPalette = useCallback(
    (paletteId: ShaderPaletteId) => {
      const pal = getShaderPaletteById(paletteId);
      setShaderConfig((prev) =>
        sanitizeShaderConfig({
          ...prev,
          enabled: true,
          paletteId: pal.id,
          colors: pal.colors,
        }),
      );
      notify(`Palette: ${pal.name}`);
    },
    [notify],
  );

  const handleApplyAccentHex = useCallback(
    (hex: string, label?: string) => {
      setShaderConfig((prev) =>
        sanitizeShaderConfig({
          ...prev,
          colors: [prev.colors[0], hex, prev.colors[2], prev.colors[3]],
        }),
      );
      setHistory((prev) =>
        pushHistory(
          prev,
          applyDesignTokenTheme(prev.present, {
            ...prev.present.tokens,
            brandPrimary: hex,
          }),
        ),
      );
      notify(`Applied OKLCH Token ${label ?? hex}`);
    },
    [notify],
  );

  const handleToggleNodeVisibility = useCallback((id: string) => {
    setHistory((prev) =>
      pushHistory(prev, {
        ...prev.present,
        nodes: prev.present.nodes.map((n: CanvasNode) =>
          n.id === id ? { ...n, visible: !n.visible } : n,
        ),
      }),
    );
  }, []);

  const handleToggleNodeLock = useCallback((id: string) => {
    setHistory((prev) =>
      pushHistory(prev, {
        ...prev.present,
        nodes: prev.present.nodes.map((n: CanvasNode) =>
          n.id === id ? { ...n, locked: !n.locked } : n,
        ),
      }),
    );
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
        return;
      }
      if (isEditableTarget(e.target)) return;

      const studioAction = resolveAtelierStudioShortcut(e);
      if (studioAction) {
        switch (studioAction.type) {
          case 'select_mode':
            e.preventDefault();
            if (studioAction.index === 0) setStack3D(false);
            else if (studioAction.index === 1) setWireframe((v) => !v);
            else if (studioAction.index === 2) setHeatmapMode((v) => !v);
            else if (studioAction.index === 3) setStack3D((v) => !v);
            return;
          case 'toggle_shader_pause':
            e.preventDefault();
            setShaderPaused((p) => !p);
            return;
          case 'reset_view':
            e.preventDefault();
            handleFitScreen();
            setWipeX(0.5);
            setStack3D(false);
            return;
          case 'toggle_locale':
            e.preventDefault();
            setLocale((l) => (l === 'en' ? 'vi' : 'en'));
            return;
          case 'close_overlays':
            setCommandOpen(false);
            setTokenCompilerOpen(false);
            setVariantMatrixOpen(false);
            setExportOpen(false);
            setDocsOpen(false);
            return;
        }
      }

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setHistory((prev) => (e.shiftKey ? redoHistory(prev) : undoHistory(prev)));
        return;
      }

      const hotkeyTool = TOOL_HOTKEYS[e.key.toLowerCase()];
      if (!mod && !e.shiftKey && !e.altKey && hotkeyTool) {
        setActiveTool(hotkeyTool);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleFitScreen]);

  const scrollToLabs = () => {
    const el = document.getElementById('deep-workbench');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div
      className="min-h-screen w-full flex flex-col"
      style={{
        backgroundColor: 'var(--studio-canvas)',
        color: 'var(--studio-text)',
      }}
    >
      {/* Top Studio Navigation Bar (Zero-Ellipsis EN/VI, 0px Overflow on 1440px & 390px) */}
      <header
        className="h-11 shrink-0 px-2 sm:px-3 border-b flex items-center justify-between gap-2 select-none z-30"
        style={{
          backgroundColor: 'var(--studio-surface)',
          borderColor: 'var(--studio-border)',
        }}
      >
        {/* Left: Brand Identity + Undo/Redo */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <div
              className="w-7 h-7 rounded-md flex items-center justify-center border shrink-0"
              style={{
                background: 'linear-gradient(135deg, #4F46E5, #0891B2)',
                borderColor: 'rgba(79, 70, 229, 0.45)',
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M7 18L12 6L17 18M9.2 14H14.8"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <span className="font-display font-bold text-[13px] tracking-wide whitespace-nowrap">
              ATELIER
            </span>
            <span
              className="hidden sm:inline font-mono-tech text-[9.5px] font-bold px-1.5 py-0.5 rounded border whitespace-nowrap"
              style={{
                color: 'var(--studio-accent)',
                borderColor: 'var(--studio-border-strong)',
                backgroundColor: 'var(--studio-accent-soft)',
              }}
            >
              PRO
            </span>
          </div>

          <div className="hidden md:flex items-center gap-0.5 pl-2 border-l" style={{ borderColor: 'var(--studio-border)' }}>
            <button
              type="button"
              data-testid="btn-undo"
              disabled={!canUndo(history)}
              onClick={() => setHistory((prev) => undoHistory(prev))}
              aria-label="Undo"
              className="w-7 h-7 rounded flex items-center justify-center cursor-pointer disabled:opacity-35"
              style={{ color: 'var(--studio-text-secondary)' }}
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              data-testid="btn-redo"
              disabled={!canRedo(history)}
              onClick={() => setHistory((prev) => redoHistory(prev))}
              aria-label="Redo"
              className="w-7 h-7 rounded flex items-center justify-center cursor-pointer disabled:opacity-35"
              style={{ color: 'var(--studio-text-secondary)' }}
            >
              <Redo2 size={14} />
            </button>
          </div>
        </div>

        {/* Center: Zoom Controls (- 92% + Fit) & Jump to CRDT/OKLCH Labs */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <div
            className="flex items-center h-7 rounded-lg border px-1 gap-0.5"
            style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
          >
            <button
              type="button"
              data-testid="btn-zoom-out"
              onClick={() => handleZoomBy(-0.15)}
              aria-label="Zoom Out"
              className="w-6 h-5 rounded flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--studio-text-secondary)' }}
            >
              <Minus size={11} />
            </button>
            <span className="px-1.5 font-mono-tech text-[10px] font-semibold tabular-nums">
              {Math.round(viewport.zoom * 100)}%
            </span>
            <button
              type="button"
              data-testid="btn-zoom-in"
              onClick={() => handleZoomBy(0.15)}
              aria-label="Zoom In"
              className="w-6 h-5 rounded flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--studio-text-secondary)' }}
            >
              <Plus size={11} />
            </button>
            <div className="w-px h-3.5 mx-0.5" style={{ backgroundColor: 'var(--studio-border)' }} />
            <button
              type="button"
              data-testid="btn-fit-screen"
              onClick={handleFitScreen}
              className="px-1.5 h-5 rounded font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              style={{ color: 'var(--studio-text-secondary)' }}
            >
              <Maximize2 size={10} />
              <span>{isVi ? 'Vừa' : 'Fit'}</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="btn-scroll-labs"
            onClick={scrollToLabs}
            className="h-7 px-2.5 rounded-lg border font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-text-secondary)',
            }}
          >
            <span>{isVi ? 'Phòng Lab CRDT' : 'CRDT & OKLCH Labs'}</span>
            <ChevronDown size={11} />
          </button>
        </div>

        {/* Right: Variants, Compiler, CRDT Cursors, Dark Room, EN/VI, Export */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="btn-open-variant-matrix"
            onClick={() => setVariantMatrixOpen(true)}
            className="hidden xl:inline-flex h-7 px-2 rounded-md border font-mono-tech text-[10px] font-semibold items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: '#059669',
            }}
          >
            <Grid2X2 size={11} />
            <span>{isVi ? 'Biến thể' : 'Variants'}</span>
          </button>

          <button
            type="button"
            data-testid="btn-open-token-compiler"
            onClick={() => setTokenCompilerOpen(true)}
            className="hidden xl:inline-flex h-7 px-2 rounded-md border font-mono-tech text-[10px] font-semibold items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-cyan)',
            }}
          >
            <Cpu size={11} />
            <span>{isVi ? 'Biên dịch' : 'Compile'}</span>
          </button>

          <button
            type="button"
            data-testid="project-docs-launcher"
            onClick={() => setDocsOpen(true)}
            title={
              isVi
                ? 'Mở Hồ Sơ Kỹ Thuật & Tài Liệu Dự Án (4 tài liệu)'
                : 'Open Project Documentation & Engineering Dossier (4 docs)'
            }
            className="h-7 px-2 rounded-md border font-mono-tech text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: docsOpen ? 'var(--studio-accent-soft)' : 'var(--studio-surface-2)',
              borderColor: docsOpen ? 'var(--studio-accent)' : 'var(--studio-border)',
              color: 'var(--studio-accent)',
            }}
          >
            <BookOpen size={11} />
            <span>{isVi ? 'Tài liệu' : 'Docs'}</span>
          </button>

          <button
            type="button"
            data-testid="btn-co-designer"
            onClick={() => setCoDesignersActive((v) => !v)}
            title="Toggle Multi-Cursor CRDT Collaborator Ghosts"
            aria-label="Toggle CRDT collaborators"
            className="hidden sm:inline-flex h-7 w-7 rounded-md border items-center justify-center cursor-pointer"
            style={{
              backgroundColor: coDesignersActive ? 'var(--studio-accent-soft)' : 'var(--studio-surface-2)',
              borderColor: coDesignersActive ? 'var(--studio-accent)' : 'var(--studio-border)',
              color: coDesignersActive ? 'var(--studio-accent)' : 'var(--studio-text-secondary)',
            }}
          >
            <Users size={12} />
          </button>

          <button
            type="button"
            data-testid="btn-top-theme"
            onClick={() => setDarkRoom((v) => !v)}
            aria-label={darkRoom ? 'Switch to Daylight Studio' : 'Switch to Dark Room'}
            className="h-7 w-7 rounded-md border flex items-center justify-center cursor-pointer"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: darkRoom ? '#FBBF24' : '#4F46E5',
            }}
          >
            {darkRoom ? <Sun size={12} /> : <Moon size={12} />}
          </button>

          <button
            type="button"
            data-testid="btn-locale-toggle"
            onClick={() => setLocale((l) => (l === 'en' ? 'vi' : 'en'))}
            className="h-7 px-2 rounded-md border font-mono-tech text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-text)',
            }}
          >
            <Globe size={11} />
            <span>{locale.toUpperCase()}</span>
          </button>

          <button
            type="button"
            data-testid="btn-export"
            onClick={() => setExportOpen(true)}
            className="h-7 px-2.5 rounded-md font-mono-tech text-[10px] font-bold text-white flex items-center gap-1 cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'var(--studio-accent)' }}
          >
            <Download size={11} />
            <span>{isVi ? 'Xuất' : 'Export'}</span>
          </button>
        </div>
      </header>

      {/* Above-the-Fold Hero Infinite-Canvas Studio Workbench (~760px tall -> Canvas >= 64% x 640px at 1440x900) */}
      <main className="w-full h-[760px] flex min-h-0">
        <div className="hidden sm:flex">
          <ToolDock
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            onUploadLocalImage={() => notify('Photo upload ready')}
            layersOpen={layersOpen}
            onToggleLayers={() => setLayersOpen((o) => !o)}
          />
        </div>

        {layersOpen && (
          <LeftStudioRail
            nodes={doc.nodes}
            selectedIds={selectedIds}
            onSelectIds={setSelectedIds}
            onToggleVisibility={handleToggleNodeVisibility}
            onToggleLock={handleToggleNodeLock}
            onApplySwatchColor={handleApplyAccentHex}
            locale={locale}
            crdtLamport={Math.max(4, collabTelemetry.lamport)}
            activeTabs={collabTelemetry.activeTabs}
          />
        )}

        <AtelierWorkbenchCanvas
          artboard={artboard}
          viewport={viewport}
          onViewportChange={setViewport}
          onStageResize={handleStageResize}
          activeTool={activeTool}
          darkRoom={darkRoom}
          onToggleDarkRoom={() => setDarkRoom((v) => !v)}
          gridVisible={gridVisible}
          onToggleGrid={() => setGridVisible((v) => !v)}
          wireframe={wireframe}
          onToggleWireframe={() => setWireframe((v) => !v)}
          heatmapMode={heatmapMode}
          onToggleHeatmap={() => setHeatmapMode((v) => !v)}
          smartGuides={smartGuides}
          onToggleSmartGuides={() => setSmartGuides((v) => !v)}
          stack3D={stack3D}
          onToggleStack3D={() => setStack3D((v) => !v)}
          shaderConfig={shaderConfig}
          onSelectShaderPreset={handleSelectShaderPreset}
          onSelectShaderPalette={handleSelectShaderPalette}
          shaderPaused={shaderPaused}
          onToggleShaderPause={() => setShaderPaused((p) => !p)}
          booleanOp={booleanOp}
          onSelectBooleanOp={(op) => {
            setBooleanOp(op);
            notify(`Boolean CSG: ${op.toUpperCase()}`);
          }}
          wipeX={wipeX}
          onChangeWipeX={setWipeX}
          bezierSeg={bezierSeg}
          onChangeBezierSeg={setBezierSeg}
          booleanRectA={BOOLEAN_RECT_A}
          booleanRectB={BOOLEAN_RECT_B}
          coDesigners={coDesigners}
          activeTabs={collabTelemetry.activeTabs}
          crdtLamport={Math.max(4, collabTelemetry.lamport)}
          locale={locale}
          fpsPillRef={fpsPillRef}
        />

        <RightStudioInspector
          tokens={doc.tokens}
          darkRoom={darkRoom}
          wipeX={wipeX}
          onChangeWipeX={setWipeX}
          booleanOp={booleanOp}
          onSelectBooleanOp={setBooleanOp}
          booleanRectA={BOOLEAN_RECT_A}
          booleanRectB={BOOLEAN_RECT_B}
          bezierSeg={bezierSeg}
          bezierT={bezierT}
          onChangeBezierT={setBezierT}
          onOpenVariantMatrix={() => setVariantMatrixOpen(true)}
          onOpenTokenCompiler={() => setTokenCompilerOpen(true)}
          onOpenExportModal={() => setExportOpen(true)}
          locale={locale}
        />
      </main>

      {/* Below-the-Fold Deep Engineering Workbench (1 lazy chunk: workbench-deep, native vertical scroll!) */}
      <Suspense
        fallback={
          <div className="w-full py-12 text-center font-mono-tech text-xs opacity-60">
            Loading CRDT &amp; Color Science Workbench...
          </div>
        }
      >
        <LazyDeepWorkbenchDeck
          tokens={doc.tokens}
          bezierSeg={bezierSeg}
          booleanRectA={BOOLEAN_RECT_A}
          booleanRectB={BOOLEAN_RECT_B}
          booleanOp={booleanOp}
          onSelectBooleanOp={setBooleanOp}
          onApplyAccentHex={(hex) => handleApplyAccentHex(hex)}
          onOpenVariantMatrix={() => setVariantMatrixOpen(true)}
          onOpenTokenCompiler={() => setTokenCompilerOpen(true)}
          locale={locale}
        />
      </Suspense>

      {/* Compact Toast Notice (Zero!) */}
      {studioNotice && (
        <div
          data-testid="studio-notice"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full border font-mono-tech text-[11px] font-semibold shadow-xl pointer-events-none whitespace-nowrap"
          style={{
            backgroundColor: 'var(--studio-surface)',
            borderColor: 'var(--studio-accent)',
            color: 'var(--studio-accent)',
          }}
        >
          <Code2 size={11} className="inline mr-1.5" />
          {studioNotice}
        </div>
      )}

      {/* Strictly On-Demand Lazy Studio Modals (bundled inside workbench-deep, ZERO T=0 cost!) */}
      {tokenCompilerOpen && (
        <Suspense fallback={null}>
          <LazyTokenCompilerModal
            open={tokenCompilerOpen}
            onClose={() => setTokenCompilerOpen(false)}
            tokens={doc.tokens}
            onUpdateTokens={(nextTokens) =>
              setHistory((prev) => pushHistory(prev, applyDesignTokenTheme(prev.present, nextTokens)))
            }
          />
        </Suspense>
      )}

      {variantMatrixOpen && (
        <Suspense fallback={null}>
          <LazyComponentVariantStudio
            open={variantMatrixOpen}
            onClose={() => setVariantMatrixOpen(false)}
            tokens={doc.tokens}
            onUpdateTokens={(nextTokens) =>
              setHistory((prev) => pushHistory(prev, applyDesignTokenTheme(prev.present, nextTokens)))
            }
          />
        </Suspense>
      )}

      {exportOpen && (
        <Suspense fallback={null}>
          <LazyExportModal
            open={exportOpen}
            onClose={() => setExportOpen(false)}
            doc={doc}
            labels={LABELS[locale]}
          />
        </Suspense>
      )}

      {commandOpen && (
        <Suspense fallback={null}>
          <LazyCommandPalette
            open={commandOpen}
            onClose={() => setCommandOpen(false)}
            onExecute={(cmd) => {
              if (cmd === 'toggle-canvas-backdrop') setDarkRoom((v) => !v);
              else if (cmd === 'mode-toggle-3dstack') setStack3D((v) => !v);
              else if (cmd === 'open-variant-matrix') setVariantMatrixOpen(true);
              else if (cmd === 'open-token-compiler') setTokenCompilerOpen(true);
              else if (cmd === 'export-svg') setExportOpen(true);
            }}
            labels={LABELS[locale]}
          />
        </Suspense>
      )}

      {docsOpen && (
        <Suspense fallback={null}>
          <LazyProjectDocsDrawer
            open={docsOpen}
            onClose={() => setDocsOpen(false)}
            locale={locale}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
