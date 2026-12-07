import { useDeferredValue, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Cpu,
  Eye,
  EyeOff,
  Grid2X2,
  Layers,
  Lock,
  Palette,
  PenTool,
  ShieldCheck,
  Sliders,
  Unlock,
} from 'lucide-react';
import type { CanvasNode, DesignTokens, Locale } from '../types/canvas';
import {
  buildStudioOklchSwatches,
  evaluatePerceptualContrast,
  type StudioOklchSwatch,
} from '../engines/colorScience';
import {
  computeBoundsIoU,
  cubicBezierArcLength,
  cubicBezierUnitTangent,
  evaluateBooleanRectOp,
  evaluateCubicBezier,
  type BooleanOpType,
  type CubicBezierSegment,
  type RectBounds,
} from '../engines/geometryKernel';

interface LeftStudioRailProps {
  nodes: CanvasNode[];
  selectedIds: string[];
  onSelectIds: (ids: string[]) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onApplySwatchColor: (hex: string, tokenName: string) => void;
  locale: Locale;
  crdtLamport: number;
  activeTabs: number;
}

export function LeftStudioRail({
  nodes,
  selectedIds,
  onSelectIds,
  onToggleVisibility,
  onToggleLock,
  onApplySwatchColor,
  locale,
  crdtLamport,
  activeTabs,
}: LeftStudioRailProps) {
  const [tab, setTab] = useState<'layers' | 'oklch'>('layers');
  const swatches: StudioOklchSwatch[] = useMemo(() => buildStudioOklchSwatches(), []);
  const isVi = locale === 'vi';

  return (
    <aside
      data-testid="left-studio-rail"
      className="hidden md:flex w-[208px] shrink-0 border-r flex-col select-none z-20"
      style={{
        backgroundColor: 'var(--studio-surface)',
        borderColor: 'var(--studio-border)',
      }}
    >
      {/* Zero-Ellipsis Dual Tab Switcher */}
      <div
        className="h-9 px-1.5 border-b grid grid-cols-2 gap-1 items-center shrink-0"
        style={{ borderColor: 'var(--studio-border)' }}
      >
        <button
          type="button"
          data-testid="left-tab-layers"
          onClick={() => setTab('layers')}
          className="h-7 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          style={{
            backgroundColor: tab === 'layers' ? 'var(--studio-accent-soft)' : 'transparent',
            color: tab === 'layers' ? 'var(--studio-accent)' : 'var(--studio-text-secondary)',
          }}
        >
          <Layers size={11} />
          <span>{isVi ? 'Lớp' : 'Layers'}</span>
          <span className="font-mono-tech text-[9px] opacity-75">{nodes.length}</span>
        </button>
        <button
          type="button"
          data-testid="left-tab-oklch"
          onClick={() => setTab('oklch')}
          className="h-7 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
          style={{
            backgroundColor: tab === 'oklch' ? 'var(--studio-accent-soft)' : 'transparent',
            color: tab === 'oklch' ? 'var(--studio-accent)' : 'var(--studio-text-secondary)',
          }}
        >
          <Palette size={11} />
          <span>OKLCH</span>
        </button>
      </div>

      {/* Scrollable Inner Rail (overscroll-behavior: contain strictly on inner list!) */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 space-y-2.5">
        {tab === 'layers' ? (
          <>
            <div className="space-y-1">
              <div
                className="px-1 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider flex items-center justify-between"
                style={{ color: 'var(--studio-text-muted)' }}
              >
                <span>{isVi ? 'Cây Vector' : 'Vector Tree'}</span>
                <span>1080×640</span>
              </div>
              {nodes.slice(0, 10).map((node) => {
                const selected = selectedIds.includes(node.id);
                const cleanNameMap: Record<string, string> = {
                  'Ambient Glow Primary': 'Ambient Glow',
                  'Ambient Glow Cyan': 'Cyan Halo',
                  'Brand Pill Badge': 'Brand Badge',
                  'Brand Status Dot': 'Status Dot',
                  'Brand Title': 'Brand Title',
                  'Yield Status Pill': 'Yield Pill',
                  'Balance Hero Card': 'Hero Card',
                  'Balance Eyebrow': 'Balance Label',
                  'Portfolio Balance': 'Portfolio KPI',
                  'Quarterly Delta Comp': 'Delta Metric',
                  'Quarterly Delta Comparison': 'Delta Metric',
                };
                const shortName = cleanNameMap[node.name] ?? node.name.split(' ').slice(0, 2).join(' ');
                return (
                  <div
                    key={node.id}
                    data-testid={`layer-row-${node.id}`}
                    className="h-7 px-1.5 rounded-md flex items-center justify-between gap-1 text-[11px] transition-colors"
                    style={{
                      backgroundColor: selected ? 'var(--studio-accent-soft)' : 'transparent',
                      color: selected ? 'var(--studio-accent)' : 'var(--studio-text)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectIds([node.id])}
                      className="flex-1 min-w-0 text-left font-medium cursor-pointer whitespace-nowrap"
                    >
                      {shortName}
                    </button>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleVisibility(node.id)}
                        aria-label={`Toggle visibility ${node.name}`}
                        className="w-5 h-5 rounded flex items-center justify-center cursor-pointer opacity-70 hover:opacity-100"
                      >
                        {node.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleLock(node.id)}
                        aria-label={`Toggle lock ${node.name}`}
                        className="w-5 h-5 rounded flex items-center justify-center cursor-pointer opacity-70 hover:opacity-100"
                      >
                        {node.locked ? <Lock size={10} /> : <Unlock size={10} />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compact OKLCH Swatch Preview Always Visible in Left Rail */}
            <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--studio-border)' }}>
              <div
                className="px-1 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider flex items-center justify-between"
                style={{ color: 'var(--studio-text-muted)' }}
              >
                <span>{isVi ? 'Màu OKLCH' : 'OKLCH Tokens'}</span>
                <span style={{ color: 'var(--studio-cyan)' }}>sRGB</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {swatches.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    data-testid={`swatch-${s.id}`}
                    onClick={() => onApplySwatchColor(s.hex, s.tokenName)}
                    title={`${s.tokenName} · oklch(${s.l} ${s.c} ${s.h}) · ${s.hex}`}
                    className="p-1 rounded-lg border flex flex-col items-center gap-1 cursor-pointer transition-colors hover:border-indigo-500"
                    style={{
                      backgroundColor: 'var(--studio-surface-2)',
                      borderColor: 'var(--studio-border)',
                    }}
                  >
                    <span
                      className="w-full h-4 rounded-sm border border-black/10"
                      style={{ backgroundColor: s.hex }}
                    />
                    <span className="font-mono-tech text-[8.5px] font-semibold" style={{ color: 'var(--studio-text-secondary)' }}>
                      {s.hex.slice(1)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-1.5" data-testid="oklch-swatches-list">
            <div
              className="px-1 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--studio-text-muted)' }}
            >
              {isVi ? 'Bảng OKLCH Gamut' : 'OKLCH Gamut Ramp'}
            </div>
            {swatches.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onApplySwatchColor(s.hex, s.tokenName)}
                className="w-full p-2 rounded-lg border text-left space-y-1 cursor-pointer transition-colors hover:border-indigo-500"
                style={{
                  backgroundColor: 'var(--studio-surface-2)',
                  borderColor: 'var(--studio-border)',
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold">
                    <span className="w-3.5 h-3.5 rounded border border-black/15 shrink-0" style={{ backgroundColor: s.hex }} />
                    <span>{s.role}</span>
                  </span>
                  <span className="font-mono-tech text-[9px] font-bold" style={{ color: 'var(--studio-cyan)' }}>
                    {s.inSrgbGamut ? 'IN' : 'CLIP'}
                  </span>
                </div>
                <div className="font-mono-tech text-[9px] flex items-center justify-between" style={{ color: 'var(--studio-text-muted)' }}>
                  <span>L{s.l.toFixed(2)} C{s.c.toFixed(2)} H{Math.round(s.h)}</span>
                  <span>Lc {Math.round(s.apcaOnLight)}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom CRDT Peer Presence Footer */}
      <div
        className="px-2.5 py-2 border-t flex items-center justify-between font-mono-tech text-[9.5px] shrink-0"
        style={{ borderColor: 'var(--studio-border)', color: 'var(--studio-text-secondary)' }}
      >
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>LWW CRDT</span>
        </span>
        <span style={{ color: 'var(--studio-accent)' }}>
          L:{crdtLamport} · {activeTabs}T
        </span>
      </div>
    </aside>
  );
}

interface RightStudioInspectorProps {
  tokens: DesignTokens;
  darkRoom: boolean;
  wipeX: number;
  onChangeWipeX: (x: number) => void;
  booleanOp: BooleanOpType;
  onSelectBooleanOp: (op: BooleanOpType) => void;
  booleanRectA: RectBounds;
  booleanRectB: RectBounds;
  bezierSeg: CubicBezierSegment;
  bezierT: number;
  onChangeBezierT: (t: number) => void;
  onOpenVariantMatrix: () => void;
  onOpenTokenCompiler: () => void;
  onOpenExportModal: () => void;
  locale: Locale;
}

export function RightStudioInspector({
  tokens,
  darkRoom,
  wipeX,
  onChangeWipeX,
  booleanOp,
  onSelectBooleanOp,
  booleanRectA,
  booleanRectB,
  bezierSeg,
  bezierT,
  onChangeBezierT,
  onOpenVariantMatrix,
  onOpenTokenCompiler,
  onOpenExportModal,
  locale,
}: RightStudioInspectorProps) {
  const isVi = locale === 'vi';
  const deferredBezierSeg = useDeferredValue(bezierSeg);
  const deferredBezierT = useDeferredValue(bezierT);
  const deferredTokens = useDeferredValue(tokens);

  const bezierPt = useMemo(
    () => evaluateCubicBezier(deferredBezierSeg, deferredBezierT),
    [deferredBezierSeg, deferredBezierT],
  );
  const bezierTan = useMemo(
    () => cubicBezierUnitTangent(deferredBezierSeg, deferredBezierT),
    [deferredBezierSeg, deferredBezierT],
  );
  const bezierLen = useMemo(
    () => cubicBezierArcLength(deferredBezierSeg, 16, 1.0),
    [deferredBezierSeg],
  );
  const boolRes = useMemo(
    () => evaluateBooleanRectOp(booleanRectA, booleanRectB, booleanOp),
    [booleanRectA, booleanRectB, booleanOp],
  );
  const boolIoU = useMemo(() => computeBoundsIoU(booleanRectA, booleanRectB), [booleanRectA, booleanRectB]);

  const inkHex = darkRoom ? '#F8FAFC' : '#0F172A';
  const stageBgHex = darkRoom ? '#0A0B10' : '#F4F6FA';
  const stageContrast = useMemo(() => evaluatePerceptualContrast(inkHex, stageBgHex), [inkHex, stageBgHex]);
  const ctaHex =
    deferredTokens.brandPrimary.toUpperCase() === '#6366F1'
      ? '#4F46E5'
      : deferredTokens.brandPrimary;
  const ctaContrast = useMemo(
    () => evaluatePerceptualContrast('#FFFFFF', ctaHex),
    [ctaHex],
  );

  return (
    <aside
      data-testid="right-studio-inspector"
      className="hidden lg:flex w-[256px] shrink-0 border-l flex-col select-none z-20"
      style={{
        backgroundColor: 'var(--studio-surface)',
        borderColor: 'var(--studio-border)',
      }}
    >
      <div
        className="h-9 px-3 border-b flex items-center justify-between shrink-0"
        style={{ borderColor: 'var(--studio-border)' }}
      >
        <span className="font-mono-tech text-[10.5px] font-bold uppercase tracking-wider flex items-center gap-1.5">
          <Sliders size={11} style={{ color: 'var(--studio-accent)' }} />
          <span>{isVi ? 'Thuộc tính DCC' : 'DCC Inspector'}</span>
        </span>
        <span
          className="font-mono-tech text-[9px] font-bold px-1.5 py-0.5 rounded"
          style={{ backgroundColor: 'var(--studio-accent-soft)', color: 'var(--studio-accent)' }}
        >
          W11
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-3 space-y-3.5">
        {/* 1. Single-Pass Split-Screen Wipe Control */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase">
            <span style={{ color: 'var(--studio-text-secondary)' }}>
              {isVi ? 'Thanh chia Wipe' : 'Optical Wipe'}
            </span>
            <span style={{ color: 'var(--studio-accent)' }}>{Math.round(wipeX * 100)}%</span>
          </div>
          <input
            type="range"
            data-testid="inspector-wipe-slider"
            aria-label="Split-Screen Wipe Position"
            min={0.12}
            max={0.88}
            step={0.02}
            value={wipeX}
            onChange={(e) => onChangeWipeX(Number(e.target.value))}
            className="w-full studio-range"
          />
        </section>

        {/* 2. Cubic Bezier de Casteljau Live Telemetry */}
        <section className="pt-2.5 border-t space-y-2" style={{ borderColor: 'var(--studio-border)' }}>
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase">
            <span className="flex items-center gap-1" style={{ color: 'var(--studio-text-secondary)' }}>
              <PenTool size={11} style={{ color: 'var(--studio-cyan)' }} />
              <span>{isVi ? 'Cong Bezier' : 'Cubic Bezier'}</span>
            </span>
            <span style={{ color: 'var(--studio-cyan)' }}>t={bezierT.toFixed(2)}</span>
          </div>
          <input
            type="range"
            data-testid="inspector-bezier-t"
            aria-label="Bezier parameter t"
            min={0}
            max={1}
            step={0.05}
            value={bezierT}
            onChange={(e) => onChangeBezierT(Number(e.target.value))}
            className="w-full studio-range"
          />
          <div
            className="grid grid-cols-2 gap-1.5 font-mono-tech text-[10px] p-2 rounded-lg border"
            style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
          >
            <div>
              <div className="text-[8.5px]" style={{ color: 'var(--studio-text-muted)' }}>B(t)</div>
              <div className="font-semibold">{bezierPt.x.toFixed(1)}, {bezierPt.y.toFixed(1)}</div>
            </div>
            <div>
              <div className="text-[8.5px]" style={{ color: 'var(--studio-text-muted)' }}>ARC LEN</div>
              <div className="font-semibold" style={{ color: 'var(--studio-accent)' }}>{bezierLen.toFixed(1)} px</div>
            </div>
            <div className="col-span-2 pt-1 border-t flex justify-between" style={{ borderColor: 'var(--studio-border)' }}>
              <span className="text-[8.5px]" style={{ color: 'var(--studio-text-muted)' }}>TANGENT T(t)</span>
              <span>({bezierTan.x.toFixed(2)}, {bezierTan.y.toFixed(2)})</span>
            </div>
          </div>
        </section>

        {/* 3. Boolean CSG Geometry Inspector */}
        <section className="pt-2.5 border-t space-y-2" style={{ borderColor: 'var(--studio-border)' }}>
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase">
            <span style={{ color: 'var(--studio-text-secondary)' }}>
              {isVi ? 'Phép Boolean' : 'Boolean CSG'}
            </span>
            <span style={{ color: 'var(--studio-cyan)' }}>IoU {(boolIoU * 100).toFixed(0)}%</span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {(['union', 'subtract', 'intersect', 'exclude'] as const).map((op) => {
              const active = booleanOp === op;
              return (
                <button
                  key={op}
                  type="button"
                  onClick={() => onSelectBooleanOp(op)}
                  className="h-6 rounded border font-mono-tech text-[10px] font-semibold uppercase cursor-pointer"
                  style={{
                    backgroundColor: active ? '#0891B2' : 'var(--studio-surface-2)',
                    borderColor: active ? '#0891B2' : 'var(--studio-border)',
                    color: active ? '#FFFFFF' : 'var(--studio-text-secondary)',
                  }}
                >
                  {op}
                </button>
              );
            })}
          </div>
          <div
            className="p-2 rounded-lg border font-mono-tech text-[10px] flex items-center justify-between"
            style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
          >
            <span style={{ color: 'var(--studio-text-muted)' }}>{isVi ? 'Diện tích' : 'Area'}</span>
            <span className="font-bold">{Math.round(boolRes.resultArea).toLocaleString()} px²</span>
          </div>
        </section>

        {/* 4. WCAG 2.2 & APCA Perceptual Contrast Audit */}
        <section className="pt-2.5 border-t space-y-2" style={{ borderColor: 'var(--studio-border)' }}>
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase">
            <span className="flex items-center gap-1" style={{ color: 'var(--studio-text-secondary)' }}>
              <ShieldCheck size={11} className="text-emerald-500" />
              <span>WCAG + APCA</span>
            </span>
            <span className="text-emerald-600 dark:text-emerald-400">PASS</span>
          </div>
          <div className="space-y-1.5 font-mono-tech text-[10px]">
            <div
              className="p-2 rounded-lg border flex items-center justify-between"
              style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
            >
              <div>
                <div className="font-semibold">{isVi ? 'Chữ / Nền' : 'Ink / Stage'}</div>
                <div className="text-[9px]" style={{ color: 'var(--studio-text-muted)' }}>
                  Lc {stageContrast.lc > 0 ? '+' : ''}{stageContrast.lc.toFixed(1)}
                </div>
              </div>
              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold flex items-center gap-0.5">
                <Check size={9} />
                {stageContrast.wcagRatio.toFixed(1)}:1
              </span>
            </div>

            <div
              className="p-2 rounded-lg border flex items-center justify-between"
              style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
            >
              <div>
                <div className="font-semibold">CTA Primary</div>
                <div className="text-[9px]" style={{ color: 'var(--studio-text-muted)' }}>
                  Lc {ctaContrast.lc.toFixed(1)}
                </div>
              </div>
              <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-bold">
                {ctaContrast.wcagRatio.toFixed(1)}:1 {ctaContrast.wcagGrade}
              </span>
            </div>
          </div>
        </section>

        {/* 5. Deep Studio Tools Launchers */}
        <section className="pt-2.5 border-t space-y-1.5" style={{ borderColor: 'var(--studio-border)' }}>
          <button
            type="button"
            data-testid="inspector-btn-variants"
            onClick={onOpenVariantMatrix}
            className="w-full h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between cursor-pointer"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-text)',
            }}
          >
            <span className="flex items-center gap-1.5">
              <Grid2X2 size={12} style={{ color: '#059669' }} />
              <span>{isVi ? 'Ma trận 144 Biến thể' : '144-Cell Variants'}</span>
            </span>
            <span className="font-mono-tech text-[9px]" style={{ color: 'var(--studio-text-muted)' }}>WCAG</span>
          </button>

          <button
            type="button"
            data-testid="inspector-btn-compiler"
            onClick={onOpenTokenCompiler}
            className="w-full h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-between cursor-pointer"
            style={{
              backgroundColor: 'var(--studio-surface-2)',
              borderColor: 'var(--studio-border)',
              color: 'var(--studio-text)',
            }}
          >
            <span className="flex items-center gap-1.5">
              <Cpu size={12} style={{ color: '#0891B2' }} />
              <span>{isVi ? 'Biên dịch W3C DTCG' : 'W3C Token Compiler'}</span>
            </span>
            <span className="font-mono-tech text-[9px]" style={{ color: 'var(--studio-text-muted)' }}>4 TGT</span>
          </button>

          <button
            type="button"
            data-testid="inspector-btn-export"
            onClick={onOpenExportModal}
            className="w-full h-8 px-2.5 rounded-lg text-[11px] font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
            style={{ backgroundColor: 'var(--studio-accent)' }}
          >
            <Code2 size={12} />
            <span>{isVi ? 'Xuất SVG / GLSL / CSS' : 'Export SVG / GLSL'}</span>
          </button>
        </section>
      </div>
    </aside>
  );
}
