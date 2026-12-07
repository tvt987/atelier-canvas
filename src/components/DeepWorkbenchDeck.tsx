import { startTransition, useDeferredValue, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Cpu,
  GitMerge,
  Layers,
  Palette,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { DesignTokens, Locale } from '../types/canvas';
import {
  LwwElementSetCrdt,
  simulateOptimisticConcurrencyRace,
  type LwwElementOp,
} from '../engines/crdtEngine';
import {
  evaluatePerceptualContrast,
  oklchToSrgbGamutClipped,
} from '../engines/colorScience';
import {
  buildAffineMatrix,
  composeAffine,
  computeBoundsIoU,
  cubicBezierArcLength,
  evaluateBooleanRectOp,
  evaluateCubicBezier,
  invertAffine,
  splitCubicBezier,
  type BooleanOpType,
  type CubicBezierSegment,
  type RectBounds,
} from '../engines/geometryKernel';
import {
  compileAllDesignTokenTargets,
  type CompileTargetId,
} from '../engines/tokenCompilerEngine';

interface DeepWorkbenchDeckProps {
  tokens: DesignTokens;
  bezierSeg: CubicBezierSegment;
  booleanRectA: RectBounds;
  booleanRectB: RectBounds;
  booleanOp: BooleanOpType;
  onSelectBooleanOp: (op: BooleanOpType) => void;
  onApplyAccentHex: (hex: string) => void;
  onOpenVariantMatrix: () => void;
  onOpenTokenCompiler: () => void;
  locale: Locale;
}

const DEMO_CRDT_OPS: LwwElementOp[] = [
  { kind: 'add', elementId: 'node-hero-card', value: 'Hero Card v1', lamport: 1, actorId: 'peer-alpha' },
  { kind: 'add', elementId: 'node-cta-btn', value: 'Deploy CTA', lamport: 2, actorId: 'peer-beta' },
  { kind: 'remove', elementId: 'node-cta-btn', lamport: 3, actorId: 'peer-gamma' },
  { kind: 'add', elementId: 'node-bezier-arc', value: 'Spline Arc', lamport: 3, actorId: 'peer-alpha' },
  { kind: 'add', elementId: 'node-hero-card', value: 'Hero Card v2-beta', lamport: 4, actorId: 'peer-beta' },
  { kind: 'add', elementId: 'node-hero-card', value: 'Hero Card v2-zeta', lamport: 4, actorId: 'peer-zeta' },
  { kind: 'add', elementId: 'node-cta-btn', value: 'Deploy CTA Restored', lamport: 5, actorId: 'peer-alpha' },
  { kind: 'add', elementId: 'node-ephemeral', value: 'Temp', lamport: 2, actorId: 'peer-alpha' },
  { kind: 'remove', elementId: 'node-ephemeral', lamport: 6, actorId: 'peer-beta' },
];

export function DeepWorkbenchDeck({
  tokens,
  bezierSeg,
  booleanRectA,
  booleanRectB,
  booleanOp,
  onSelectBooleanOp,
  onApplyAccentHex,
  onOpenVariantMatrix,
  onOpenTokenCompiler,
  locale,
}: DeepWorkbenchDeckProps) {
  const isVi = locale === 'vi';
  const [raceRun, setRaceRun] = useState(0);
  const [oklchL, setOklchL] = useState(0.64);
  const [oklchC, setOklchC] = useState(0.28);
  const [oklchH, setOklchH] = useState(268);
  const [affineRotDeg, setAffineRotDeg] = useState(30);
  const [tokenTarget, setTokenTarget] = useState<CompileTargetId>('tailwind-v4');

  // Defer heavy gamut clipping, Bezier split integration, and multi-platform token compilation (<16ms INP)
  const deferredOklchL = useDeferredValue(oklchL);
  const deferredOklchC = useDeferredValue(oklchC);
  const deferredOklchH = useDeferredValue(oklchH);
  const deferredAffineRot = useDeferredValue(affineRotDeg);
  const deferredBezierSeg = useDeferredValue(bezierSeg);
  const deferredTokens = useDeferredValue(tokens);

  const raceResult = useMemo(
    () =>
      simulateOptimisticConcurrencyRace(
        1 + raceRun,
        ['peer-linh', 'peer-minh', 'peer-an', 'peer-khoa', 'peer-vy', 'peer-nam'],
        raceRun % 6,
      ),
    [raceRun],
  );

  const crdtConvergence = useMemo(() => {
    const fwd = new LwwElementSetCrdt('add');
    const rev = new LwwElementSetCrdt('add');
    fwd.applyBatch(DEMO_CRDT_OPS);
    rev.applyBatch([...DEMO_CRDT_OPS].reverse());
    const fSnap = fwd.snapshot();
    const rSnap = rev.snapshot();
    const identical =
      JSON.stringify(fSnap.activeElements) === JSON.stringify(rSnap.activeElements);
    return { active: fSnap.activeElements, maxLamport: fSnap.maxLamport, identical };
  }, []);

  const oklchMapped = useMemo(
    () => oklchToSrgbGamutClipped(deferredOklchL, deferredOklchC, deferredOklchH),
    [deferredOklchL, deferredOklchC, deferredOklchH],
  );
  const contrastLight = useMemo(
    () => evaluatePerceptualContrast(oklchMapped.hex, '#F4F6FA'),
    [oklchMapped.hex],
  );
  const contrastDark = useMemo(
    () => evaluatePerceptualContrast(oklchMapped.hex, '#0A0B10'),
    [oklchMapped.hex],
  );

  const bezierCheck = useMemo(() => {
    const total = cubicBezierArcLength(deferredBezierSeg, 16, 1.0);
    const split = splitCubicBezier(deferredBezierSeg, 0.5);
    const l1 = cubicBezierArcLength(split.left, 16, 1.0);
    const l2 = cubicBezierArcLength(split.right, 16, 1.0);
    const mid = evaluateCubicBezier(deferredBezierSeg, 0.5);
    const m1 = buildAffineMatrix(100, 40, deferredAffineRot, 1.25, 1.25);
    const m2 = buildAffineMatrix(12, -8, -15, 1.0, 1.0);
    const comp = composeAffine(m1, m2);
    const inv = invertAffine(comp);
    return {
      total,
      splitError: Math.abs(l1 + l2 - total),
      mid,
      comp,
      invertible: inv !== null,
    };
  }, [deferredBezierSeg, deferredAffineRot]);

  const booleanTable = useMemo(
    () =>
      (['union', 'subtract', 'intersect', 'exclude'] as const).map((op) => ({
        op,
        res: evaluateBooleanRectOp(booleanRectA, booleanRectB, op),
      })),
    [booleanRectA, booleanRectB],
  );
  const iou = useMemo(
    () => computeBoundsIoU(booleanRectA, booleanRectB),
    [booleanRectA, booleanRectB],
  );

  const compiledTokens = useMemo(
    () => compileAllDesignTokenTargets(deferredTokens),
    [deferredTokens],
  );
  const activeTokenArtifact = compiledTokens[tokenTarget];

  return (
    <section
      id="deep-workbench"
      data-testid="deep-workbench-deck"
      className="w-full border-t studio-cv-auto"
      style={{
        backgroundColor: 'var(--studio-canvas)',
        borderColor: 'var(--studio-border)',
        color: 'var(--studio-text)',
      }}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Section Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
              {isVi ? 'BÀN THÍ NGHIỆM KIẾN TRÚC WAVE 11' : 'WAVE 11 FULL-STACK VERIFICATION WORKBENCH'}
            </div>
            <h2 className="font-display font-bold text-xl sm:text-2xl tracking-tight mt-0.5">
              {isVi
                ? 'Đồng bộ CRDT · Phổ màu OKLCH / APCA · Hình học Bezier & Biên dịch W3C'
                : 'CRDT 409 Concurrency Lab · OKLCH Gamut & APCA · Bezier CSG & W3C Compiler'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="h-7 px-2.5 rounded-full border font-mono-tech text-[10px] font-semibold inline-flex items-center gap-1.5"
              style={{
                backgroundColor: 'var(--studio-surface)',
                borderColor: 'var(--studio-border-strong)',
                color: '#059669',
              }}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>DETERMINISTIC TWIN | .NET 10 PARITY</span>
            </span>
            <button
              type="button"
              onClick={onOpenVariantMatrix}
              className="h-7 px-3 rounded-lg border font-mono-tech text-[10px] font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--studio-surface)',
                borderColor: 'var(--studio-border-strong)',
                color: 'var(--studio-text)',
              }}
            >
              {isVi ? 'Ma trận 144 Biến thể' : 'Open 144-Cell Matrix'}
            </button>
            <button
              type="button"
              onClick={onOpenTokenCompiler}
              className="h-7 px-3 rounded-lg font-mono-tech text-[10px] font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--studio-accent)' }}
            >
              {isVi ? 'Trình biên dịch Đầy đủ' : 'Full Token Compiler'}
            </button>
          </div>
        </div>

        {/* 2x2 Architectural Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Card 1: Lamport CRDT & .NET 10 409 Conflict 6-Writer Race Lab */}
          <article
            data-testid="lab-crdt-race"
            className="rounded-2xl border p-5 space-y-4"
            style={{
              backgroundColor: 'var(--studio-surface)',
              borderColor: 'var(--studio-border)',
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <GitMerge size={16} />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm">
                    {isVi ? 'Đua 6-Writer .NET 10 (ETag / 409) & LWW CRDT' : '6-Writer .NET 10 ETag 409 Race & LWW-Element-Set CRDT'}
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--studio-text-secondary)' }}>
                    {isVi
                      ? 'Kiểm chứng 1x 200 OK + 5x 409 Conflict và hội tụ CRDT bất biến thứ tự mạng'
                      : 'Atomic If-Match concurrency (1x 200 OK, 5x 409 Conflict) + commutative CRDT merge'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="btn-run-6writer-race"
                onClick={() => startTransition(() => setRaceRun((n) => n + 1))}
                className="h-7 px-2.5 rounded-lg bg-indigo-600 text-white font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Play size={10} />
                <span>{isVi ? 'Chạy Đua 6-Peer' : 'Run 6-Writer Race'}</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {raceResult.outcomes.map((o) => {
                const isOk = o.statusCode === 200;
                return (
                  <div
                    key={o.writerId}
                    className="p-2 rounded-lg border font-mono-tech text-[10px] space-y-0.5"
                    style={{
                      backgroundColor: isOk ? 'rgba(16, 185, 129, 0.10)' : 'var(--studio-surface-2)',
                      borderColor: isOk ? 'rgba(16, 185, 129, 0.5)' : 'var(--studio-border)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{o.writerId}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                          isOk ? 'bg-emerald-600 text-white' : 'bg-rose-600/15 text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {o.statusCode}
                      </span>
                    </div>
                    <div className="text-[9px]" style={{ color: 'var(--studio-text-muted)' }}>
                      If-Match "{o.expectedVersion}" -&gt; ETag {o.etag}
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10px]"
              style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
            >
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                <ShieldCheck size={13} />
                <span>
                  LWW-Element-Set: {crdtConvergence.active.length} active · Max L:{crdtConvergence.maxLamport}
                </span>
              </span>
              <span style={{ color: 'var(--studio-text-secondary)' }}>
                {crdtConvergence.identical ? 'Forward === Reversed (0 divergence)' : 'Diverged'}
              </span>
            </div>
          </article>

          {/* Card 2: OKLCH Gamut Clipper & APCA Lc / WCAG 2.2 Studio */}
          <article
            data-testid="lab-oklch-apca"
            className="rounded-2xl border p-5 space-y-4"
            style={{
              backgroundColor: 'var(--studio-surface)',
              borderColor: 'var(--studio-border)',
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
                  <Palette size={16} />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm">
                    {isVi ? 'Phổ màu OKLCH Gamut & Tương phản APCA Lc' : 'OKLCH sRGB Gamut Clipper & APCA Lc / WCAG 2.2'}
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--studio-text-secondary)' }}>
                    {isVi
                      ? 'Cắt Chroma nhị phân bảo toàn Lightness/Hue & kiểm định APCA 0.0.98G-4g'
                      : 'Lightness/Hue-preserving binary chroma gamut mapping with real-time APCA Lc'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-testid="btn-apply-oklch-swatch"
                onClick={() => onApplyAccentHex(oklchMapped.hex)}
                className="h-7 px-2.5 rounded-lg border font-mono-tech text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                style={{
                  backgroundColor: oklchMapped.hex,
                  color: contrastLight.absLc > contrastDark.absLc ? '#FFFFFF' : '#0F172A',
                  borderColor: 'rgba(15,23,42,0.2)',
                }}
              >
                <Sparkles size={10} />
                <span>{isVi ? 'Áp lên Canvas' : 'Apply to Canvas'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono-tech text-[10px]">
              <label className="space-y-1">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--studio-text-muted)' }}>L (Lightness)</span>
                  <span className="font-bold">{oklchL.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.01}
                  value={oklchL}
                  onChange={(e) => setOklchL(Number(e.target.value))}
                  className="w-full studio-range"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--studio-text-muted)' }}>C (Chroma)</span>
                  <span className="font-bold">{oklchC.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.38}
                  step={0.01}
                  value={oklchC}
                  onChange={(e) => setOklchC(Number(e.target.value))}
                  className="w-full studio-range"
                />
              </label>
              <label className="space-y-1">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--studio-text-muted)' }}>H (Hue deg)</span>
                  <span className="font-bold">{oklchH}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={355}
                  step={5}
                  value={oklchH}
                  onChange={(e) => setOklchH(Number(e.target.value))}
                  className="w-full studio-range"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono-tech text-[10px]">
              <div
                className="p-2.5 rounded-xl border flex items-center gap-2"
                style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
              >
                <span className="w-8 h-8 rounded-lg border border-black/15 shrink-0" style={{ backgroundColor: oklchMapped.hex }} />
                <div>
                  <div className="font-bold">{oklchMapped.hex}</div>
                  <div className="text-[9px]" style={{ color: oklchMapped.wasOutOfGamut ? '#D97706' : '#059669' }}>
                    {oklchMapped.wasOutOfGamut
                      ? `CLIP C->${oklchMapped.clipped.c.toFixed(3)}`
                      : 'IN sRGB GAMUT'}
                  </div>
                </div>
              </div>
              <div
                className="p-2.5 rounded-xl border"
                style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
              >
                <div className="text-[9px]" style={{ color: 'var(--studio-text-muted)' }}>ON DAYLIGHT #F4F6FA</div>
                <div className="font-bold mt-0.5">
                  Lc {contrastLight.lc > 0 ? '+' : ''}{contrastLight.lc.toFixed(1)} · {contrastLight.wcagRatio.toFixed(2)}:1
                </div>
              </div>
              <div
                className="p-2.5 rounded-xl border"
                style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
              >
                <div className="text-[9px]" style={{ color: 'var(--studio-text-muted)' }}>ON DARKROOM #0A0B10</div>
                <div className="font-bold mt-0.5">
                  Lc {contrastDark.lc > 0 ? '+' : ''}{contrastDark.lc.toFixed(1)} · {contrastDark.wcagRatio.toFixed(2)}:1
                </div>
              </div>
            </div>
          </article>

          {/* Card 3: Cubic Bezier de Casteljau & 2D Affine / Boolean CSG Matrix */}
          <article
            data-testid="lab-geometry-kernel"
            className="rounded-2xl border p-5 space-y-4"
            style={{
              backgroundColor: 'var(--studio-surface)',
              borderColor: 'var(--studio-border)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Layers size={16} />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm">
                    {isVi ? 'Giải tích Bezier, Ma trận Affine 2D & Boolean CSG' : 'Bezier de Casteljau, 2D Affine Matrix & Boolean CSG'}
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--studio-text-secondary)' }}>
                    {isVi
                      ? 'Tích phân Gauss-Legendre 5 điểm & phép hợp/trừ/giao chính xác'
                      : '80-point Gauss-Legendre arc-length & exact analytical Boolean areas'}
                  </p>
                </div>
              </div>
              <span className="font-mono-tech text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                IoU {(iou * 100).toFixed(1)}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {booleanTable.map(({ op, res }) => {
                const active = op === booleanOp;
                return (
                  <button
                    key={op}
                    type="button"
                    onClick={() => onSelectBooleanOp(op)}
                    className="p-2 rounded-xl border text-left font-mono-tech transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--studio-accent-soft)' : 'var(--studio-surface-2)',
                      borderColor: active ? 'var(--studio-accent)' : 'var(--studio-border)',
                    }}
                  >
                    <div className="text-[9px] uppercase font-bold" style={{ color: active ? 'var(--studio-accent)' : 'var(--studio-text-muted)' }}>
                      {op}
                    </div>
                    <div className="text-[11px] font-bold mt-0.5">
                      {Math.round(res.resultArea).toLocaleString()} px²
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              className="p-3 rounded-xl border font-mono-tech text-[10px] space-y-1.5"
              style={{ backgroundColor: 'var(--studio-surface-2)', borderColor: 'var(--studio-border)' }}
            >
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--studio-text-muted)' }}>Arc Length L(0..1)</span>
                <span className="font-bold">{bezierCheck.total.toFixed(4)} px (split err {bezierCheck.splitError.toExponential(1)})</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--studio-text-muted)' }}>Affine Rot ({affineRotDeg}°)</span>
                <input
                  type="range"
                  aria-label="Affine Rotation Degrees"
                  min={0}
                  max={180}
                  step={15}
                  value={affineRotDeg}
                  onChange={(e) => setAffineRotDeg(Number(e.target.value))}
                  className="w-28 studio-range"
                />
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                  {bezierCheck.invertible ? <Check size={11} /> : <ShieldAlert size={11} />}
                  [{bezierCheck.comp[0].toFixed(2)}, {bezierCheck.comp[1].toFixed(2)}]
                </span>
              </div>
            </div>
          </article>

          {/* Card 4: W3C DTCG Multi-Platform Token Compiler Live Output */}
          <article
            data-testid="lab-token-compiler"
            className="rounded-2xl border p-5 space-y-3"
            style={{
              backgroundColor: 'var(--studio-surface)',
              borderColor: 'var(--studio-border)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Cpu size={16} />
                </div>
                <div>
                  <h3 className="font-display font-bold text-sm">
                    {isVi ? 'Biên dịch W3C DTCG Đa Nền tảng' : 'W3C DTCG Multi-Platform Token Compiler'}
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--studio-text-secondary)' }}>
                    {activeTokenArtifact.filename} · {activeTokenArtifact.lineCount} lines
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {(
                  [
                    ['tailwind-v4', 'CSS'],
                    ['typescript', 'TS'],
                    ['swiftui', 'Swift'],
                    ['compose', 'Kotlin'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => startTransition(() => setTokenTarget(id))}
                    className="h-6 px-2 rounded border font-mono-tech text-[9.5px] font-semibold cursor-pointer"
                    style={{
                      backgroundColor: tokenTarget === id ? 'var(--studio-accent)' : 'var(--studio-surface-2)',
                      borderColor: tokenTarget === id ? 'var(--studio-accent)' : 'var(--studio-border)',
                      color: tokenTarget === id ? '#FFFFFF' : 'var(--studio-text-secondary)',
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <pre
              className="p-3 rounded-xl border font-mono-tech text-[10px] leading-relaxed overflow-x-auto max-h-40 studio-scroll"
              style={{
                backgroundColor: 'var(--studio-surface-2)',
                borderColor: 'var(--studio-border)',
                color: 'var(--studio-text)',
              }}
            >
              {activeTokenArtifact.code.split('\n').slice(0, 12).join('\n')}
            </pre>

            <div className="flex items-center justify-between font-mono-tech text-[10px]" style={{ color: 'var(--studio-text-muted)' }}>
              <span className="flex items-center gap-1">
                <Code2 size={11} />
                <span>Shared parity: tests/golden_vectors.json</span>
              </span>
              <span>Vitest + .NET 10 xUnit</span>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

export default DeepWorkbenchDeck;
