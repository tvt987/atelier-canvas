import { useEffect, useRef, type RefObject } from 'react';
import {
  createStudioDirectorState,
  getStudioPhaseMeta,
  sampleGallerySignaturePoint,
  sampleStudioFrameInto,
  stepStudioDirectorMutable,
  type StudioDirectorState,
  type StudioFrameSnapshot,
  type StudioPhaseId,
} from '../engines/studioActivityDirector';
import type { Artboard, Locale, Viewport } from '../types/canvas';

export interface LivingArtistOverlayProps {
  phase: StudioPhaseId;
  autoCycle: boolean;
  onAutoAdvancePhase: (nextPhase: StudioPhaseId) => void;
  livingFrameRef: RefObject<StudioFrameSnapshot | null>;
  artboard: Artboard;
  viewport: Viewport;
  stageSize: { width: number; height: number };
  darkRoom: boolean;
  stack3D: boolean;
  paused: boolean;
  softwareGpu?: boolean;
  locale: Locale;
  rigTelemetryRef?: RefObject<HTMLSpanElement | null>;
}

const TRAIL_CAPACITY = 72;
const SPARK_COUNT = 18;
const PHI = 1.61803398875;

function phaseToCode(phase: StudioPhaseId): number {
  switch (phase) {
    case 'shader-paint':
      return 1;
    case 'light-sculpt':
      return 2;
    case 'gallery-sign':
      return 3;
    case 'sketch-pass':
    default:
      return 0;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function LivingArtistOverlay({
  phase,
  autoCycle,
  onAutoAdvancePhase,
  livingFrameRef,
  artboard,
  viewport,
  stageSize,
  darkRoom,
  stack3D,
  paused,
  softwareGpu = false,
  locale,
  rigTelemetryRef,
}: LivingArtistOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Direct SVG & HUD DOM refs mutated inside rAF (ZERO 60Hz React re-renders!)
  const headGroupRef = useRef<SVGGElement>(null);
  const breathGroupRef = useRef<SVGGElement>(null);
  const gazeGroupRef = useRef<SVGGElement>(null);
  const eyelidLeftRef = useRef<SVGRectElement>(null);
  const eyelidRightRef = useRef<SVGRectElement>(null);
  const handGroupRef = useRef<SVGGElement>(null);
  const rimLightRef = useRef<SVGPathElement>(null);
  const pressureBarRef = useRef<HTMLDivElement>(null);
  const vignetteMetricRef = useRef<HTMLSpanElement>(null);

  const directorRef = useRef<StudioDirectorState>(
    createStudioDirectorState(phase, autoCycle),
  );
  const prevPropPhaseRef = useRef<StudioPhaseId>(phase);
  const needsSeedRef = useRef<boolean>(true);

  const propsRef = useRef({
    artboard,
    viewport,
    stageSize,
    darkRoom,
    stack3D,
    paused,
    softwareGpu,
    locale,
    onAutoAdvancePhase,
    rigTelemetryRef,
  });
  propsRef.current = {
    artboard,
    viewport,
    stageSize,
    darkRoom,
    stack3D,
    paused,
    softwareGpu,
    locale,
    onAutoAdvancePhase,
    rigTelemetryRef,
  };

  // Sync external clicks on phase buttons / auto-cycle toggle cleanly into mutable director state
  if (prevPropPhaseRef.current !== phase) {
    prevPropPhaseRef.current = phase;
    directorRef.current.phase = phase;
    directorRef.current.phaseElapsedSec = 0;
    needsSeedRef.current = true;
  }
  directorRef.current.autoCycle = autoCycle;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Pre-allocated typed ring buffer for zero-GC 60 FPS calligraphic brush trails
    const trailX = new Float32Array(TRAIL_CAPACITY);
    const trailY = new Float32Array(TRAIL_CAPACITY);
    const trailP = new Float32Array(TRAIL_CAPACITY);
    const trailAge = new Float32Array(TRAIL_CAPACITY);
    const trailMode = new Uint8Array(TRAIL_CAPACITY);
    let trailHead = 0;
    let trailCount = 0;

    // Pre-allocated sparkle pigment motes (zero per-frame allocations)
    const sparkX = new Float32Array(SPARK_COUNT);
    const sparkY = new Float32Array(SPARK_COUNT);
    const sparkVx = new Float32Array(SPARK_COUNT);
    const sparkVy = new Float32Array(SPARK_COUNT);
    const sparkLife = new Float32Array(SPARK_COUNT);
    const sparkMaxLife = new Float32Array(SPARK_COUNT);
    const sparkVariant = new Uint8Array(SPARK_COUNT);
    let sparkCursor = 0;
    let sparkSpawnAccum = 0;

    // Pre-allocated scratch director + frame for historical seeding
    const seedDirector: StudioDirectorState = createStudioDirectorState(
      directorRef.current.phase,
      directorRef.current.autoCycle,
    );
    const scratchFrame: StudioFrameSnapshot = livingFrameRef.current
      ? { ...livingFrameRef.current }
      : {
          phase: 'sketch-pass',
          phaseIndex: 0,
          phaseProgress: 0,
          stylusX: 0.5,
          stylusY: 0.5,
          stylusVx: 0,
          stylusVy: 0,
          stylusPressure: 0.72,
          stylusTiltDeg: -24,
          brushActive: true,
          trailPrimaryHex: '#D97706',
          trailSecondaryHex: '#4F46E5',
          lightAngleDeg: -32,
          lightIntensity: 0.52,
          lightSweepX: 0.48,
          lightSweepY: 0.36,
          sketchGuideProgress: 0.65,
          galleryFrameOpacity: 0,
          signatureProgress: 0,
          sealProgress: 0,
          artistHeadTiltDeg: 0,
          artistNodY: 0,
          artistBreathScale: 1,
          artistBlink: 0,
          artistGazeX: 0,
          artistGazeY: 0,
          artistArmLift: 0,
          artistMood: 'focused',
          shaderBrushGlow: 0.45,
          shaderLightBoost: 0.25,
          shaderGallerySheen: 0,
        };

    const pushTrailPoint = (nx: number, ny: number, pressure: number, modeCode: number, initialAge: number) => {
      trailX[trailHead] = nx;
      trailY[trailHead] = ny;
      trailP[trailHead] = pressure;
      trailAge[trailHead] = initialAge;
      trailMode[trailHead] = modeCode;
      trailHead = (trailHead + 1) % TRAIL_CAPACITY;
      if (trailCount < TRAIL_CAPACITY) trailCount += 1;
    };

    const seedPhaseHistory = (activePhase: StudioPhaseId) => {
      trailHead = 0;
      trailCount = 0;
      sparkLife.fill(0);
      const modeCode = phaseToCode(activePhase);
      if (activePhase === 'light-sculpt') {
        needsSeedRef.current = false;
        return;
      }
      const steps = activePhase === 'shader-paint' ? 42 : 30;
      const dtBack = 0.036;
      if (directorRef.current.phaseElapsedSec < 1.2) {
        directorRef.current.phaseElapsedSec = 1.2;
      }
      if (directorRef.current.totalElapsedSec < 2.4) {
        directorRef.current.totalElapsedSec = 2.4;
      }
      const baseElapsed = directorRef.current.phaseElapsedSec;
      const baseTotal = directorRef.current.totalElapsedSec;
      for (let i = steps; i >= 0; i -= 1) {
        const backSec = i * dtBack;
        seedDirector.phase = activePhase;
        seedDirector.autoCycle = directorRef.current.autoCycle;
        seedDirector.phaseElapsedSec = Math.max(0, baseElapsed - backSec);
        seedDirector.totalElapsedSec = Math.max(0, baseTotal - backSec);
        seedDirector.cycleCount = directorRef.current.cycleCount;
        sampleStudioFrameInto(seedDirector, scratchFrame);
        if (scratchFrame.brushActive) {
          pushTrailPoint(
            scratchFrame.stylusX,
            scratchFrame.stylusY,
            scratchFrame.stylusPressure,
            modeCode,
            backSec,
          );
        }
      }
      // Pre-seed a few sparkling pigment motes for Shader Paint so immediate frames shimmer
      if (activePhase === 'shader-paint') {
        for (let k = 0; k < 8; k += 1) {
          const idx = (trailHead - 1 - k * 4 + TRAIL_CAPACITY) % TRAIL_CAPACITY;
          sparkX[k] = trailX[idx];
          sparkY[k] = trailY[idx];
          sparkVx[k] = Math.cos(k * 1.7) * 0.028;
          sparkVy[k] = Math.sin(k * 1.7) * 0.028 - 0.014;
          sparkMaxLife[k] = 1.1;
          sparkLife[k] = 0.45 + (k % 4) * 0.14;
          sparkVariant[k] = k % 2;
        }
      }
      needsSeedRef.current = false;
    };

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let lastTs = 0;
    let isVisible = true;
    let isBgPaused = false;
    let lastDomTelemetryTs = 0;
    let trailEmitAccum = 0;

    const getDprCap = () =>
      propsRef.current.softwareGpu ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.5);
    let lastDpr = getDprCap();
    const syncBackingSize = () => {
      const dpr = getDprCap();
      lastDpr = dpr;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(300, Math.round(rect.width * dpr));
      const targetH = Math.max(240, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    const drawSketchGuides = (
      bx: number,
      by: number,
      bw: number,
      bh: number,
      progress: number,
      isDark: boolean,
      totalSec: number,
    ) => {
      ctx.save();
      drawRoundedRectPath(ctx, bx, by, bw, bh, 18);
      ctx.clip();

      const goldStroke = isDark ? 'rgba(251, 191, 36, 0.54)' : 'rgba(217, 119, 6, 0.46)';
      const goldSoft = isDark ? 'rgba(251, 191, 36, 0.22)' : 'rgba(217, 119, 6, 0.18)';
      const indigoGuide = isDark ? 'rgba(129, 140, 248, 0.34)' : 'rgba(79, 70, 229, 0.26)';

      // Golden-ratio vertical & horizontal construction dividers
      const phiX = bx + bw / PHI;
      const phiY = by + bh / PHI;
      const invPhiX = bx + bw - bw / PHI;

      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = goldSoft;
      ctx.beginPath();
      ctx.moveTo(phiX, by + 16);
      ctx.lineTo(phiX, by + bh - 16);
      ctx.moveTo(invPhiX, by + 16);
      ctx.lineTo(invPhiX, by + bh - 16);
      ctx.moveTo(bx + 16, phiY);
      ctx.lineTo(bx + bw - 16, phiY);
      ctx.stroke();

      // Diagonal golden composition tangent line
      ctx.strokeStyle = indigoGuide;
      ctx.beginPath();
      ctx.moveTo(bx + 26, by + bh - 26);
      ctx.lineTo(bx + bw - 26, by + 26);
      ctx.stroke();

      // Sweeping golden-ratio Fibonacci composition arc
      ctx.setLineDash([]);
      const arcCx = bx + bw * 0.49;
      const arcCy = by + bh * 0.51;
      const rx = bw * 0.285;
      const ry = bh * 0.235;
      const sweepEnd = -Math.PI * 0.72 + Math.PI * 1.92 * progress;

      ctx.strokeStyle = goldStroke;
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.ellipse(arcCx, arcCy, rx, ry, -0.12, -Math.PI * 0.72, sweepEnd);
      ctx.stroke();

      // Secondary inner golden harmonic orbit
      ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.42)' : 'rgba(8, 145, 178, 0.34)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.ellipse(
        arcCx + bw * 0.05,
        arcCy - bh * 0.02,
        rx / PHI,
        ry / PHI,
        0.18 + Math.sin(totalSec * 0.4) * 0.05,
        0,
        Math.PI * 1.75 * progress,
      );
      ctx.stroke();

      // Precision golden-section intersection pips
      ctx.setLineDash([]);
      const pipPulse = 3.4 + Math.sin(totalSec * 3.2) * 0.7;
      ctx.fillStyle = isDark ? '#FBBF24' : '#D97706';
      ctx.beginPath();
      ctx.arc(phiX, phiY, pipPulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isDark ? 'rgba(251, 191, 36, 0.55)' : 'rgba(217, 119, 6, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(phiX, phiY, pipPulse + 5, 0, Math.PI * 2);
      ctx.stroke();

      // Micro architectural ratio badge
      ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = isDark ? 'rgba(253, 224, 71, 0.85)' : 'rgba(180, 83, 9, 0.88)';
      ctx.fillText('PHI 1:1.618', phiX + 9, phiY - 7);

      ctx.restore();
    };

    const drawStudioLightRig = (
      bx: number,
      by: number,
      bw: number,
      bh: number,
      frame: StudioFrameSnapshot,
      isDark: boolean,
    ) => {
      const angleRad = (frame.lightAngleDeg * Math.PI) / 180;
      const isSculptPhase = frame.phase === 'light-sculpt';
      const rigAlpha = isSculptPhase ? 1.0 : 0.42;

      const pivotX = bx + bw * 0.5;
      const pivotY = by + bh * 0.46;
      const rigRadius = Math.min(bw * 0.46, bh * 0.58);
      const lampX = pivotX + Math.sin(angleRad) * rigRadius;
      const lampY = Math.max(by - 8, pivotY - Math.cos(angleRad) * (bh * 0.52));

      const targetX = bx + frame.lightSweepX * bw;
      const targetY = by + frame.lightSweepY * bh;

      ctx.save();

      // Volumetric translucent studio softbox cone clipped neatly inside artboard
      ctx.save();
      drawRoundedRectPath(ctx, bx, by, bw, bh, 18);
      ctx.clip();

      const dx = targetX - lampX;
      const dy = targetY - lampY;
      const len = Math.max(1, Math.hypot(dx, dy));
      const perpX = -dy / len;
      const perpY = dx / len;
      const spreadStart = isSculptPhase ? 30 : 22;
      const spreadEnd = isSculptPhase ? bw * 0.34 : bw * 0.22;

      const coneGrad = ctx.createLinearGradient(lampX, lampY, targetX, targetY + bh * 0.32);
      if (isDark) {
        coneGrad.addColorStop(0, `rgba(125, 211, 252, ${0.34 * rigAlpha})`);
        coneGrad.addColorStop(0.55, `rgba(129, 140, 248, ${0.15 * rigAlpha})`);
        coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      } else {
        coneGrad.addColorStop(0, `rgba(79, 70, 229, ${0.18 * rigAlpha})`);
        coneGrad.addColorStop(0.45, `rgba(14, 165, 233, ${0.11 * rigAlpha})`);
        coneGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }

      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(lampX - perpX * spreadStart, lampY - perpY * spreadStart);
      ctx.lineTo(lampX + perpX * spreadStart, lampY + perpY * spreadStart);
      ctx.lineTo(targetX + perpX * spreadEnd, targetY + bh * 0.28 + perpY * spreadEnd);
      ctx.lineTo(targetX - perpX * spreadEnd, targetY + bh * 0.28 - perpY * spreadEnd);
      ctx.closePath();
      ctx.fill();

      // Crisp studio light-angle boundary vector rays
      ctx.strokeStyle = isDark
        ? `rgba(125, 211, 252, ${0.42 * rigAlpha})`
        : `rgba(79, 70, 229, ${0.34 * rigAlpha})`;
      ctx.lineWidth = isSculptPhase ? 1.3 : 0.9;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(lampX - perpX * spreadStart, lampY - perpY * spreadStart);
      ctx.lineTo(targetX - perpX * (spreadEnd * 0.65), targetY + bh * 0.14);
      ctx.moveTo(lampX + perpX * spreadStart, lampY + perpY * spreadStart);
      ctx.lineTo(targetX + perpX * (spreadEnd * 0.65), targetY + bh * 0.14);
      ctx.stroke();

      // Specular highlight focal bloom & azimuth horizon ring during Light Sculpt
      if (isSculptPhase) {
        const specGrad = ctx.createRadialGradient(targetX, targetY, 4, targetX, targetY, bw * 0.18);
        specGrad.addColorStop(0, isDark ? 'rgba(224, 242, 254, 0.34)' : 'rgba(255, 255, 255, 0.42)');
        specGrad.addColorStop(0.5, isDark ? 'rgba(99, 102, 241, 0.14)' : 'rgba(99, 102, 241, 0.08)');
        specGrad.addColorStop(1, 'rgba(99, 102, 241, 0)');
        ctx.fillStyle = specGrad;
        ctx.beginPath();
        ctx.arc(targetX, targetY, bw * 0.18, 0, Math.PI * 2);
        ctx.fill();

        ctx.setLineDash([]);
        ctx.strokeStyle = isDark ? 'rgba(125, 211, 252, 0.7)' : 'rgba(79, 70, 229, 0.62)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(targetX, targetY, 15, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Overhead Protractor Arc + Softbox Canopy Bar (visible cleanly above top edge in Light Sculpt)
      if (isSculptPhase) {
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(71, 85, 105, 0.34)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(
          pivotX,
          pivotY,
          rigRadius,
          bh * 0.52,
          0,
          -Math.PI * 0.5 - 0.96,
          -Math.PI * 0.5 + 0.96,
        );
        ctx.stroke();
        ctx.setLineDash([]);

        // Sculpted Softbox Diffuser Canopy rotated perpendicular to beam
        ctx.save();
        ctx.translate(lampX, lampY);
        ctx.rotate(angleRad);
        ctx.fillStyle = isDark ? '#1E293B' : '#0F172A';
        drawRoundedRectPath(ctx, -28, -7, 56, 11, 4);
        ctx.fill();
        ctx.fillStyle = isDark ? '#7DD3FC' : '#38BDF8';
        ctx.fillRect(-23, 2, 46, 3.5);
        ctx.restore();

        // Compact softbox angle badge
        const degText = `SOFTBOX ${frame.lightAngleDeg >= 0 ? '+' : ''}${Math.round(frame.lightAngleDeg)}°`;
        ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        const tw = ctx.measureText(degText).width + 12;
        ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.9)' : 'rgba(255, 255, 255, 0.94)';
        drawRoundedRectPath(ctx, lampX - tw * 0.5, lampY - 24, tw, 15, 4);
        ctx.fill();
        ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.65)' : 'rgba(79, 70, 229, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = isDark ? '#BAE6FD' : '#312E81';
        ctx.fillText(degText, lampX - tw * 0.5 + 6, lampY - 13.5);
      }

      ctx.restore();
    };

    const drawGallerySignFrame = (
      bx: number,
      by: number,
      bw: number,
      bh: number,
      frame: StudioFrameSnapshot,
      isDark: boolean,
      totalSec: number,
    ) => {
      const op = frame.galleryFrameOpacity;
      if (op <= 0.01) return;

      ctx.save();
      const goldMain = isDark
        ? `rgba(250, 204, 21, ${0.9 * op})`
        : `rgba(180, 128, 12, ${0.92 * op})`;
      const goldBright = `rgba(254, 240, 138, ${0.85 * op})`;

      // Outer museum exhibition double hairline frame
      ctx.strokeStyle = goldMain;
      ctx.lineWidth = 2.4;
      drawRoundedRectPath(ctx, bx + 2, by + 2, bw - 4, bh - 4, 19);
      ctx.stroke();

      ctx.strokeStyle = goldBright;
      ctx.lineWidth = 1.0;
      drawRoundedRectPath(ctx, bx + 9, by + 9, bw - 18, bh - 18, 14);
      ctx.stroke();

      // Architectural gold corner registration L-brackets
      const cLen = 18;
      ctx.strokeStyle = goldMain;
      ctx.lineWidth = 2.8;
      const corners: ReadonlyArray<[number, number, number, number]> = [
        [bx - 4, by - 4, 1, 1],
        [bx + bw + 4, by - 4, -1, 1],
        [bx - 4, by + bh + 4, 1, -1],
        [bx + bw + 4, by + bh + 4, -1, -1],
      ];
      for (let i = 0; i < corners.length; i += 1) {
        const [cx, cy, sx, sy] = corners[i];
        ctx.beginPath();
        ctx.moveTo(cx, cy + sy * cLen);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + sx * cLen, cy);
        ctx.stroke();
      }

      // Top-center museum archival plate
      const plateText = 'ATELIER GALLERY EDITION  01 / 01';
      ctx.font = '700 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      const plateW = ctx.measureText(plateText).width + 20;
      const plateX = bx + (bw - plateW) * 0.5;
      const plateY = by + 13;
      ctx.fillStyle = isDark
        ? `rgba(15, 20, 32, ${0.9 * op})`
        : `rgba(255, 251, 235, ${0.94 * op})`;
      drawRoundedRectPath(ctx, plateX, plateY, plateW, 18, 9);
      ctx.fill();
      ctx.strokeStyle = goldMain;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.fillStyle = isDark
        ? `rgba(253, 224, 71, ${0.95 * op})`
        : `rgba(146, 64, 14, ${0.96 * op})`;
      ctx.fillText(plateText, plateX + 10, plateY + 12);

      // Progressive calligraphic cursive signature curve in lower-right archival zone
      if (frame.signatureProgress > 0.02) {
        const segs = 44;
        const maxSeg = Math.max(2, Math.floor(segs * frame.signatureProgress));

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Soft gold glow backing
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.38 * op})`;
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        for (let i = 0; i <= maxSeg; i += 1) {
          const pt = sampleGallerySignaturePoint(i / segs);
          const sx = bx + pt.x * bw;
          const sy = by + pt.y * bh;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();

        // Crisp calligraphic ink core
        ctx.strokeStyle = isDark
          ? `rgba(254, 240, 138, ${0.96 * op})`
          : `rgba(161, 98, 7, ${0.95 * op})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }

      // Embossed Gold Atelier Edition Seal in lower-right corner
      if (frame.sealProgress > 0.02) {
        const sealOp = frame.sealProgress * op;
        const sealX = bx + bw * 0.905;
        const sealY = by + bh * 0.815;
        const sealR = 23 * (0.78 + 0.22 * frame.sealProgress);

        ctx.save();
        ctx.translate(sealX, sealY);

        // Outer foil halo
        const halo = ctx.createRadialGradient(0, 0, sealR * 0.4, 0, 0, sealR * 1.65);
        halo.addColorStop(0, `rgba(250, 204, 21, ${0.42 * sealOp})`);
        halo.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, sealR * 1.65, 0, Math.PI * 2);
        ctx.fill();

        // Metallic gold foil disc
        const disc = ctx.createLinearGradient(-sealR, -sealR, sealR, sealR);
        disc.addColorStop(0, `rgba(254, 240, 138, ${0.95 * sealOp})`);
        disc.addColorStop(0.5, `rgba(202, 138, 4, ${0.96 * sealOp})`);
        disc.addColorStop(1, `rgba(161, 98, 7, ${0.95 * sealOp})`);
        ctx.fillStyle = disc;
        ctx.beginPath();
        ctx.arc(0, 0, sealR, 0, Math.PI * 2);
        ctx.fill();

        // Rotating dashed micro-guilloche ring
        ctx.save();
        ctx.rotate(totalSec * 0.25);
        ctx.strokeStyle = `rgba(255, 251, 235, ${0.82 * sealOp})`;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([2.5, 2.5]);
        ctx.beginPath();
        ctx.arc(0, 0, sealR - 4.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Monogram embossing
        ctx.fillStyle = `rgba(255, 251, 235, ${0.98 * sealOp})`;
        ctx.font = '800 10px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ATELIER', 0, -3.5);
        ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText('01 / 01', 0, 6.5);
        ctx.restore();
      }

      ctx.restore();
    };

    const drawGenerativeBrushTrails = (
      bx: number,
      by: number,
      bw: number,
      bh: number,
      frame: StudioFrameSnapshot,
      isDark: boolean,
    ) => {
      if (trailCount < 2) return;

      ctx.save();
      drawRoundedRectPath(ctx, bx, by, bw, bh, 18);
      ctx.clip();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const oldestIdx = (trailHead - trailCount + TRAIL_CAPACITY) % TRAIL_CAPACITY;
      const isPaint = frame.phase === 'shader-paint';
      const maxAge = isPaint ? 2.1 : 1.75;

      for (let i = 1; i < trailCount; i += 1) {
        const idx0 = (oldestIdx + i - 1) % TRAIL_CAPACITY;
        const idx1 = (oldestIdx + i) % TRAIL_CAPACITY;
        if (trailMode[idx0] !== trailMode[idx1]) continue;

        const jumpDx = trailX[idx1] - trailX[idx0];
        const jumpDy = trailY[idx1] - trailY[idx0];
        if (jumpDx * jumpDx + jumpDy * jumpDy > 0.018) continue;

        const age = trailAge[idx1];
        if (age >= maxAge) continue;

        const life = 1 - age / maxAge;
        const smoothLife = life * life;
        const x0 = bx + trailX[idx0] * bw;
        const y0 = by + trailY[idx0] * bh;
        const x1 = bx + trailX[idx1] * bw;
        const y1 = by + trailY[idx1] * bh;
        const pressure = trailP[idx1];
        const segRatio = i / Math.max(1, trailCount - 1);

        if (isPaint) {
          // Outer luminous cyan/gold aura ribbon
          const useGold = segRatio < 0.45;
          ctx.strokeStyle = useGold
            ? `rgba(245, 158, 11, ${0.42 * smoothLife})`
            : `rgba(34, 211, 238, ${0.48 * smoothLife})`;
          ctx.lineWidth = (7.5 + pressure * 10.5) * smoothLife;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          // Inner vibrant plasma stroke
          ctx.strokeStyle = useGold
            ? `rgba(253, 224, 71, ${0.88 * smoothLife})`
            : `rgba(103, 232, 249, ${0.92 * smoothLife})`;
          ctx.lineWidth = (2.6 + pressure * 4.4) * smoothLife;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          // Specular white ink crest
          ctx.strokeStyle = `rgba(255, 255, 255, ${0.65 * smoothLife})`;
          ctx.lineWidth = Math.max(0.8, 1.4 * smoothLife);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        } else {
          // Sketch Pass / Gallery Sign crisp golden architectural ink ribbon
          ctx.strokeStyle = isDark
            ? `rgba(251, 191, 36, ${0.34 * smoothLife})`
            : `rgba(217, 119, 6, ${0.28 * smoothLife})`;
          ctx.lineWidth = (5.0 + pressure * 5.0) * smoothLife;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();

          ctx.strokeStyle = isDark
            ? `rgba(254, 240, 138, ${0.88 * smoothLife})`
            : `rgba(180, 83, 9, ${0.86 * smoothLife})`;
          ctx.lineWidth = (1.6 + pressure * 2.1) * smoothLife;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.stroke();
        }
      }

      // Draw shimmering pigment motes during Shader Paint
      if (isPaint) {
        for (let k = 0; k < SPARK_COUNT; k += 1) {
          if (sparkLife[k] <= 0) continue;
          const alpha = Math.min(1, sparkLife[k] / Math.max(0.01, sparkMaxLife[k]));
          const sx = bx + sparkX[k] * bw;
          const sy = by + sparkY[k] * bh;
          const r = 1.6 + alpha * 2.4;
          ctx.fillStyle =
            sparkVariant[k] === 0
              ? `rgba(253, 224, 71, ${0.85 * alpha})`
              : `rgba(103, 232, 249, ${0.9 * alpha})`;
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    };

    const drawStylusAndCalibrationHalo = (
      sx: number,
      sy: number,
      frame: StudioFrameSnapshot,
      isDark: boolean,
      totalSec: number,
    ) => {
      const meta = getStudioPhaseMeta(frame.phase);
      const haloR = 16 + frame.stylusPressure * 10;

      ctx.save();

      // Reactive nib radial bloom + concentric shader ripple pulse during Shader Paint
      const glowR = haloR * 2.25;
      const nibGlow = ctx.createRadialGradient(sx, sy, 1, sx, sy, glowR);
      nibGlow.addColorStop(0, frame.phase === 'shader-paint' ? 'rgba(34, 211, 238, 0.65)' : 'rgba(245, 158, 11, 0.48)');
      nibGlow.addColorStop(0.5, frame.phase === 'shader-paint' ? 'rgba(245, 158, 11, 0.24)' : 'rgba(79, 70, 229, 0.14)');
      nibGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = nibGlow;
      ctx.beginPath();
      ctx.arc(sx, sy, glowR, 0, Math.PI * 2);
      ctx.fill();

      if (frame.phase === 'shader-paint') {
        const ripplePhase = (totalSec * 1.15) % 1;
        const rippleR = haloR + 6 + ripplePhase * 34;
        ctx.strokeStyle = `rgba(34, 211, 238, ${(1 - ripplePhase) * 0.52})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, rippleR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Rotating Wacom/Pencil calibration outer ring
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(totalSec * 0.9);
      ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.52)' : 'rgba(15, 23, 42, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Live stylus pressure arc gauge around halo
      ctx.strokeStyle = meta.accentHex;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(
        sx,
        sy,
        haloR - 3.5,
        -Math.PI * 0.5,
        -Math.PI * 0.5 + Math.PI * 2 * frame.stylusPressure,
      );
      ctx.stroke();

      // Precision 4-point azimuth calibration ticks
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.72)' : 'rgba(15, 23, 42, 0.58)';
      ctx.lineWidth = 1.1;
      for (let tIdx = 0; tIdx < 4; tIdx += 1) {
        const ang = tIdx * (Math.PI * 0.5);
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(ang) * (haloR + 2), sy + Math.sin(ang) * (haloR + 2));
        ctx.lineTo(sx + Math.cos(ang) * (haloR + 6), sy + Math.sin(ang) * (haloR + 6));
        ctx.stroke();
      }

      // Orbiting color-harmony micro palette nodes during Shader Paint & Light Sculpt
      if (frame.phase === 'shader-paint' || frame.phase === 'light-sculpt') {
        for (let sw = 0; sw < 4; sw += 1) {
          const swAng = -Math.PI * 0.85 + sw * 0.34 + Math.sin(totalSec * 1.4) * 0.08;
          const swX = sx + Math.cos(swAng) * (haloR + 13);
          const swY = sy + Math.sin(swAng) * (haloR + 13);
          ctx.fillStyle = meta.harmonySwatches[sw];
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(swX, swY, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Glowing brush contact nib core
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = meta.accentHex;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Sculpted ergonomic Wacom / Atelier Digital Stylus barrel anchored at nib tip
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(((frame.stylusTiltDeg + 38) * Math.PI) / 180);

      // Soft drop shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.moveTo(2, 3);
      ctx.lineTo(14, -44);
      ctx.lineTo(20, -42);
      ctx.closePath();
      ctx.fill();

      // Metallic chamfered nib cone
      ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-3.8, -11);
      ctx.lineTo(3.8, -11);
      ctx.closePath();
      ctx.fill();

      // Main anodized aluminum/ivory studio stylus barrel
      const barrelGrad = ctx.createLinearGradient(-4.5, -11, 4.5, -52);
      if (isDark) {
        barrelGrad.addColorStop(0, '#1E293B');
        barrelGrad.addColorStop(0.5, '#334155');
        barrelGrad.addColorStop(1, '#0F172A');
      } else {
        barrelGrad.addColorStop(0, '#1E293B');
        barrelGrad.addColorStop(0.45, '#475569');
        barrelGrad.addColorStop(1, '#0F172A');
      }
      ctx.fillStyle = barrelGrad;
      drawRoundedRectPath(ctx, -4.1, -54, 8.2, 43.5, 3.6);
      ctx.fill();

      // Illuminated phase LED collar ring on stylus grip
      ctx.fillStyle = meta.accentHex;
      ctx.fillRect(-4.1, -21, 8.2, 4.2);

      // Subtle brushed specular highlight strip along barrel
      ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.fillRect(-2.2, -51, 1.5, 36);

      // Stylus tail cap
      ctx.fillStyle = meta.secondaryHex;
      drawRoundedRectPath(ctx, -3.5, -57, 7, 4, 2);
      ctx.fill();
      ctx.restore();

      // Compact floating nib telemetry chip
      const chipText =
        frame.phase === 'shader-paint'
          ? `BRUSH ${Math.round(frame.stylusPressure * 100)}%`
          : frame.phase === 'light-sculpt'
            ? `RIG ${frame.lightAngleDeg >= 0 ? '+' : ''}${Math.round(frame.lightAngleDeg)}°`
            : frame.phase === 'gallery-sign'
              ? 'SIGN 01/01'
              : `ARC ${Math.round(frame.sketchGuideProgress * 100)}%`;

      ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      const chipW = ctx.measureText(chipText).width + 10;
      const chipX = sx + haloR + 8;
      const chipY = sy + 6;
      ctx.fillStyle = isDark ? 'rgba(13, 16, 26, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      drawRoundedRectPath(ctx, chipX, chipY, chipW, 15, 4);
      ctx.fill();
      ctx.strokeStyle = meta.accentHex;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = isDark ? '#F1F5F9' : '#0F172A';
      ctx.fillText(chipText, chipX + 5, chipY + 10.5);

      ctx.restore();
    };

    const updateAvatarSvgAndTelemetry = (frame: StudioFrameSnapshot, nowMs: number) => {
      if (breathGroupRef.current) {
        breathGroupRef.current.setAttribute(
          'transform',
          `translate(44, 72) scale(1, ${frame.artistBreathScale.toFixed(4)}) translate(-44, -72)`,
        );
      }
      if (headGroupRef.current) {
        headGroupRef.current.setAttribute(
          'transform',
          `translate(0, ${frame.artistNodY.toFixed(2)}) rotate(${frame.artistHeadTiltDeg.toFixed(2)}, 44, 44)`,
        );
      }
      if (gazeGroupRef.current) {
        const gx = (frame.artistGazeX * 1.55).toFixed(2);
        const gy = (frame.artistGazeY * 1.05).toFixed(2);
        gazeGroupRef.current.setAttribute('transform', `translate(${gx}, ${gy})`);
      }
      const blinkScale = frame.artistBlink.toFixed(3);
      if (eyelidLeftRef.current) {
        eyelidLeftRef.current.setAttribute('transform', `translate(36, 37.5) scale(1, ${blinkScale}) translate(-36, -37.5)`);
      }
      if (eyelidRightRef.current) {
        eyelidRightRef.current.setAttribute('transform', `translate(52, 37.5) scale(1, ${blinkScale}) translate(-52, -37.5)`);
      }
      if (handGroupRef.current) {
        const liftY = (-frame.artistArmLift * 3.8).toFixed(2);
        const rot = (frame.artistArmLift * 8).toFixed(2);
        handGroupRef.current.setAttribute('transform', `translate(0, ${liftY}) rotate(${rot}, 66, 72)`);
      }
      if (rimLightRef.current) {
        const rimOp = (0.28 + frame.lightIntensity * 0.55).toFixed(2);
        rimLightRef.current.setAttribute('opacity', rimOp);
      }

      if (nowMs - lastDomTelemetryTs >= 120) {
        lastDomTelemetryTs = nowMs;
        if (pressureBarRef.current) {
          pressureBarRef.current.style.width = `${Math.round(frame.stylusPressure * 100)}%`;
        }
        if (vignetteMetricRef.current) {
          vignetteMetricRef.current.textContent = `P ${Math.round(frame.stylusPressure * 100)}% · ${frame.lightAngleDeg >= 0 ? '+' : ''}${Math.round(frame.lightAngleDeg)}°`;
        }
        const rigEl = propsRef.current.rigTelemetryRef?.current;
        if (rigEl) {
          rigEl.textContent = `RIG ${frame.lightAngleDeg >= 0 ? '+' : ''}${Math.round(frame.lightAngleDeg)}° · P ${Math.round(frame.stylusPressure * 100)}%`;
        }
      }
    };

    const renderFrame = (nowMs: number, advanceClock: boolean) => {
      if (disposed) return;
      const p = propsRef.current;

      const rawDt = !advanceClock || lastTs === 0 ? 0 : (nowMs - lastTs) / 1000;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      lastTs = nowMs;

      if (needsSeedRef.current) {
        seedPhaseHistory(directorRef.current.phase);
      }

      if (advanceClock && !p.paused && dt > 0) {
        const transitioned = stepStudioDirectorMutable(directorRef.current, dt);
        if (transitioned) {
          const nextPhase = directorRef.current.phase;
          prevPropPhaseRef.current = nextPhase;
          seedPhaseHistory(nextPhase);
          p.onAutoAdvancePhase(nextPhase);
        }
      }

      // Write choreography frame into shared mutable ref (ZERO allocation)
      const sharedTarget = livingFrameRef.current ?? scratchFrame;
      sampleStudioFrameInto(directorRef.current, sharedTarget);

      // Age trail ring buffer & emit new samples cleanly
      if (dt > 0 && !p.paused) {
        for (let i = 0; i < trailCount; i += 1) {
          const idx = (trailHead - 1 - i + TRAIL_CAPACITY) % TRAIL_CAPACITY;
          trailAge[idx] += dt;
        }
        trailEmitAccum += dt;
        if (sharedTarget.brushActive && trailEmitAccum >= 0.022) {
          trailEmitAccum = 0;
          pushTrailPoint(
            sharedTarget.stylusX,
            sharedTarget.stylusY,
            sharedTarget.stylusPressure,
            phaseToCode(sharedTarget.phase),
            0,
          );
        }

        // Advance and spawn shimmering pigment sparks during Shader Paint
        for (let k = 0; k < SPARK_COUNT; k += 1) {
          if (sparkLife[k] > 0) {
            sparkLife[k] -= dt;
            sparkX[k] += sparkVx[k] * dt;
            sparkY[k] += sparkVy[k] * dt;
          }
        }
        if (sharedTarget.phase === 'shader-paint') {
          sparkSpawnAccum += dt;
          if (sparkSpawnAccum >= 0.075) {
            sparkSpawnAccum = 0;
            const k = sparkCursor;
            sparkCursor = (sparkCursor + 1) % SPARK_COUNT;
            sparkX[k] = sharedTarget.stylusX;
            sparkY[k] = sharedTarget.stylusY;
            const ang = directorRef.current.totalElapsedSec * 5.3 + k * 1.1;
            sparkVx[k] = Math.cos(ang) * 0.035;
            sparkVy[k] = Math.sin(ang) * 0.035 - 0.018;
            sparkMaxLife[k] = 0.95;
            sparkLife[k] = 0.95;
            sparkVariant[k] = k % 2;
          }
        }
      }

      // Compute artboard screen coordinates cleanly in CSS pixels
      const activeDpr = getDprCap();
      if (activeDpr !== lastDpr) {
        syncBackingSize();
      }
      const cssW = canvas.width / activeDpr;
      const cssH = canvas.height / activeDpr;
      let bx: number;
      let by: number;
      let bw: number;
      let bh: number;

      if (p.stack3D) {
        bw = cssW * 0.62;
        bh = cssH * 0.64;
        bx = (cssW - bw) * 0.5;
        by = (cssH - bh) * 0.5;
      } else {
        bx = p.viewport.x + p.artboard.x * p.viewport.zoom;
        by = p.viewport.y + p.artboard.y * p.viewport.zoom;
        bw = p.artboard.width * p.viewport.zoom;
        bh = p.artboard.height * p.viewport.zoom;
      }

      ctx.save();
      ctx.setTransform(activeDpr, 0, 0, activeDpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      // 1. Studio Softbox Light-Angle Cones & Protractor Rig
      drawStudioLightRig(bx, by, bw, bh, sharedTarget, p.darkRoom);

      // 2. Golden-Ratio Construction Arcs during Sketch Pass
      if (sharedTarget.sketchGuideProgress > 0.01) {
        drawSketchGuides(
          bx,
          by,
          bw,
          bh,
          sharedTarget.sketchGuideProgress,
          p.darkRoom,
          directorRef.current.totalElapsedSec,
        );
      }

      // 3. Generative Luminous Brush & Sketch Trails
      if (sharedTarget.phase !== 'light-sculpt') {
        drawGenerativeBrushTrails(bx, by, bw, bh, sharedTarget, p.darkRoom);
      }

      // 4. Museum Exhibition Gold Frame + Live Calligraphic Signature + Edition Seal
      if (sharedTarget.galleryFrameOpacity > 0.01) {
        drawGallerySignFrame(
          bx,
          by,
          bw,
          bh,
          sharedTarget,
          p.darkRoom,
          directorRef.current.totalElapsedSec,
        );
      }

      // 5. Floating Glowing Wacom/Pencil Calibration Halo & Live Animated Brush Nib
      const sx = bx + sharedTarget.stylusX * bw;
      const sy = by + sharedTarget.stylusY * bh;
      drawStylusAndCalibrationHalo(
        sx,
        sy,
        sharedTarget,
        p.darkRoom,
        directorRef.current.totalElapsedSec,
      );

      ctx.restore();

      // 6. Animate Digital Artist Avatar SVG & direct HUD refs (zero React re-renders!)
      updateAvatarSvgAndTelemetry(sharedTarget, nowMs);
    };

    const canRun = () =>
      !disposed &&
      !document.hidden &&
      isVisible &&
      !isBgPaused &&
      !propsRef.current.paused;

    const scheduleNext = () => {
      if (!canRun()) return;
      if (propsRef.current.softwareGpu) {
        timerId = window.setTimeout(() => {
          timerId = 0;
          if (canRun()) {
            rafId = window.requestAnimationFrame(tick);
          }
        }, 55);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const tick = (now: number) => {
      rafId = 0;
      if (!canRun()) return;
      renderFrame(now, true);
      scheduleNext();
    };

    const syncLoop = () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      rafId = 0;
      timerId = 0;
      if (canRun()) {
        lastTs = 0;
        scheduleNext();
      } else if (!disposed && !document.hidden && !isBgPaused && isVisible) {
        renderFrame(performance.now(), false);
      }
    };

    const ro = new ResizeObserver(() => {
      syncBackingSize();
      renderFrame(performance.now(), false);
    });
    ro.observe(canvas);
    syncBackingSize();

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isVisible = entries[0]?.isIntersecting ?? true;
              syncLoop();
            },
            { threshold: 0.05 },
          )
        : null;
    io?.observe(canvas);

    const onVisibility = () => syncLoop();
    const onPauseBgWebgl = (ev: Event) => {
      const detail = (ev as CustomEvent<{ paused?: boolean }>).detail;
      isBgPaused = Boolean(detail?.paused);
      syncLoop();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('tvt:pause-bg-webgl', onPauseBgWebgl);

    // Synchronous frame 0 paint so initial screenshot & first paint are immediately vivid
    renderFrame(performance.now(), false);
    syncLoop();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('tvt:pause-bg-webgl', onPauseBgWebgl);
      io?.disconnect();
      ro.disconnect();
    };
  }, [livingFrameRef]);

  const meta = getStudioPhaseMeta(phase);
  const isVi = locale === 'vi';
  const cardBg = darkRoom ? 'rgba(13, 16, 26, 0.93)' : 'rgba(255, 255, 255, 0.94)';
  const cardBorder = darkRoom ? 'rgba(148, 163, 184, 0.28)' : 'rgba(15, 23, 42, 0.14)';
  const textMain = darkRoom ? '#F8FAFC' : '#0F172A';
  const textMuted = darkRoom ? '#94A3B8' : '#475569';

  // Mood-tuned eyebrow & smile paths (all clean unobstructed open face)
  const smilePath =
    meta.artistMood === 'proud'
      ? 'M 38.5 53.2 Q 44 58.6 49.5 53.2'
      : meta.artistMood === 'expressive'
        ? 'M 39.2 53.5 Q 44 57.6 48.8 53.5'
        : 'M 40 53.8 Q 44 56.6 48 53.8';

  const leftBrowPath =
    meta.artistMood === 'focused'
      ? 'M 31.8 35.8 Q 36 33.8 40.2 35.2'
      : 'M 31.8 34.8 Q 36 32.5 40.2 34.2';

  const rightBrowPath =
    meta.artistMood === 'calibrating'
      ? 'M 47.8 34.0 Q 52 31.6 56.2 33.6'
      : meta.artistMood === 'focused'
        ? 'M 47.8 35.2 Q 52 33.8 56.2 35.8'
        : 'M 47.8 34.2 Q 52 32.5 56.2 34.8';

  return (
    <>
      {/* Full-Bleed Zero-Allocation Living Brush, Golden Guides, Softbox Rig & Gallery Frame Canvas */}
      <canvas
        ref={canvasRef}
        data-testid="living-artist-canvas"
        data-studio-phase={phase}
        className="absolute inset-0 block w-full h-full pointer-events-none select-none z-[15]"
        style={{ width: '100%', height: '100%' }}
      />

      {/* Non-Blocking Expressive Digital Artist Corner Vignette (Top-Right, Zero Overlap!) */}
      <div
        data-testid="living-artist-vignette"
        className="absolute top-6 right-3 z-20 rounded-2xl border shadow-lg pointer-events-none select-none flex items-center gap-2.5 p-1.5 sm:pr-3"
        style={{
          backgroundColor: cardBg,
          borderColor: cardBorder,
          color: textMain,
        }}
      >
        {/* Sculpted Transparent Portrait Medallion with Expressive Open-Face Illustrator */}
        <div
          className="relative w-12 h-12 sm:w-[62px] sm:h-[62px] rounded-xl overflow-hidden shrink-0 border"
          style={{
            borderColor: meta.accentHex,
            background: darkRoom
              ? 'radial-gradient(circle at 30% 22%, rgba(99, 102, 241, 0.34), rgba(15, 23, 42, 0.92))'
              : 'radial-gradient(circle at 30% 22%, rgba(254, 243, 199, 0.85), rgba(224, 231, 255, 0.92))',
          }}
        >
          <svg
            viewBox="0 0 88 88"
            className="w-full h-full block"
            aria-label="Digital Artist Atelier Avatar"
          >
            <defs>
              <radialGradient id="atelier-skin-grad" cx="44%" cy="38%" r="60%">
                <stop offset="0%" stopColor="#FFE6CE" />
                <stop offset="72%" stopColor="#F5C39C" />
                <stop offset="100%" stopColor="#E4A478" />
              </radialGradient>
              <linearGradient id="atelier-hair-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#2A3150" />
                <stop offset="55%" stopColor="#1B2138" />
                <stop offset="100%" stopColor="#111526" />
              </linearGradient>
              <linearGradient id="atelier-smock-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={darkRoom ? '#312E81' : '#4338CA'} />
                <stop offset="100%" stopColor={darkRoom ? '#0E7490' : '#0891B2'} />
              </linearGradient>
            </defs>

            {/* Soft Studio Halo Behind Artist */}
            <circle cx="44" cy="40" r="32" fill={meta.accentHex} opacity={darkRoom ? 0.2 : 0.15} />

            {/* Breathing Studio Torso & Tailored Atelier Smock */}
            <g ref={breathGroupRef}>
              <path
                d="M 16 88 C 18 68, 28 62, 44 62 C 60 62, 70 68, 72 88 Z"
                fill="url(#atelier-smock-grad)"
              />
              {/* Crisp Architectural Cream Studio Collar */}
              <path
                d="M 34 62 L 44 73 L 54 62 L 50 60 L 44 66 L 38 60 Z"
                fill="#F8FAFC"
              />
              {/* Artist Apron Strap & Gold Atelier Pin */}
              <path d="M 31 65 L 33 88" stroke="#E0E7FF" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
              <path d="M 57 65 L 55 88" stroke="#E0E7FF" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
              <circle cx="32" cy="74" r="2.2" fill="#FBBF24" />
            </g>

            {/* Expressive Head Group (Tilts & Nods Smoothly in rAF) */}
            <g ref={headGroupRef}>
              {/* Back Hair Framing Behind Head & Neck (NEVER obstructs front face!) */}
              <path
                d="M 22 44 C 20 24, 30 14, 44 14 C 58 14, 68 24, 66 44 C 66 56, 61 62, 56 64 L 32 64 C 27 62, 22 56, 22 44 Z"
                fill="url(#atelier-hair-grad)"
              />
              {/* Top Sculpted Artist Bun Accent */}
              <ellipse cx="44" cy="14" rx="11" ry="7.5" fill="url(#atelier-hair-grad)" />
              <path
                d="M 37 13 Q 44 9.5 51 13"
                stroke={meta.accentHex}
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />

              {/* Neck + Subtle Shadow */}
              <rect x="38.5" y="55" width="11" height="11" rx="4.5" fill="#E8B089" />

              {/* Ears */}
              <ellipse cx="26.5" cy="43" rx="3.4" ry="4.6" fill="#F2BE96" />
              <ellipse cx="61.5" cy="43" rx="3.4" ry="4.6" fill="#F2BE96" />
              {/* Minimal Gold Studio Ear-Cuff */}
              <circle cx="26.2" cy="46.5" r="1.4" fill="#F59E0B" />
              <circle cx="61.8" cy="46.5" r="1.4" fill="#F59E0B" />

              {/* Open, Bright, Fully Illuminated Face Oval */}
              <path
                d="M 27.5 39 C 27.5 26.5, 34.5 22, 44 22 C 53.5 22, 60.5 26.5, 60.5 39 C 60.5 51.5, 53 59.5, 44 59.5 C 35 59.5, 27.5 51.5, 27.5 39 Z"
                fill="url(#atelier-skin-grad)"
              />

              {/* Soft Dynamic Softbox Rim-Light Sheen along Right Cheek */}
              <path
                ref={rimLightRef}
                d="M 55.5 28 C 60.2 33, 60.2 46, 54.5 54"
                stroke="#FEF3C7"
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
                opacity="0.55"
              />

              {/* Warm Cheek Blush */}
              <ellipse cx="33.5" cy="47.5" rx="4.2" ry="2.4" fill="#FB7185" opacity="0.24" />
              <ellipse cx="54.5" cy="47.5" rx="4.2" ry="2.4" fill="#FB7185" opacity="0.24" />

              {/* Crown Hairline Strictly Above Forehead (100% Open Forehead & Eyes!) */}
              <path
                d="M 26.2 35 C 26.5 22, 34.2 16.8, 44 16.8 C 53.8 16.8, 61.5 22, 61.8 35 C 58.6 28.5, 52.5 25.4, 46.5 25.8 C 40.2 26.2, 33.2 27.2, 26.2 35 Z"
                fill="url(#atelier-hair-grad)"
              />
              {/* Specular Hair Highlight */}
              <path
                d="M 33.5 21.8 Q 44 18.2 54.5 21.8"
                stroke="#64748B"
                strokeWidth="1.6"
                strokeLinecap="round"
                fill="none"
                opacity="0.55"
              />

              {/* Expressive Arched Eyebrows */}
              <path d={leftBrowPath} stroke="#1E2438" strokeWidth="1.9" strokeLinecap="round" fill="none" />
              <path d={rightBrowPath} stroke="#1E2438" strokeWidth="1.9" strokeLinecap="round" fill="none" />

              {/* Crisp 3-Layer Expressive Eyes (White Sclera + Iris + Dual Catchlights) */}
              <ellipse cx="36" cy="41.2" rx="4.1" ry="3.3" fill="#FFFFFF" />
              <ellipse cx="52" cy="41.2" rx="4.1" ry="3.3" fill="#FFFFFF" />

              {/* Gaze-Tracking Irises & Pupils */}
              <g ref={gazeGroupRef}>
                <circle cx="36.2" cy="41.3" r="2.4" fill="#1E1B4B" />
                <circle cx="36.2" cy="41.3" r="1.25" fill="#090B14" />
                <circle cx="35.2" cy="40.2" r="0.85" fill="#FFFFFF" />
                <circle cx="37.2" cy="42.1" r="0.45" fill="#FFFFFF" />

                <circle cx="52.2" cy="41.3" r="2.4" fill="#1E1B4B" />
                <circle cx="52.2" cy="41.3" r="1.25" fill="#090B14" />
                <circle cx="51.2" cy="40.2" r="0.85" fill="#FFFFFF" />
                <circle cx="53.2" cy="42.1" r="0.45" fill="#FFFFFF" />
              </g>

              {/* Crisp Upper Lash Lines */}
              <path d="M 31.7 40.4 Q 36 37.6 40.3 40.4" stroke="#181D2E" strokeWidth="1.5" strokeLinecap="round" fill="none" />
              <path d="M 47.7 40.4 Q 52 37.6 56.3 40.4" stroke="#181D2E" strokeWidth="1.5" strokeLinecap="round" fill="none" />

              {/* Animated Blink Eyelids */}
              <rect
                ref={eyelidLeftRef}
                x="31.5"
                y="37.5"
                width="9"
                height="7.5"
                rx="3.5"
                fill="#F4C29B"
                transform="translate(36, 37.5) scale(1, 0) translate(-36, -37.5)"
              />
              <rect
                ref={eyelidRightRef}
                x="47.5"
                y="37.5"
                width="9"
                height="7.5"
                rx="3.5"
                fill="#F4C29B"
                transform="translate(52, 37.5) scale(1, 0) translate(-52, -37.5)"
              />

              {/* Subtle Nose Contour */}
              <path d="M 44 43.2 Q 45.2 47 43.3 48.2" stroke="#D99870" strokeWidth="1.4" strokeLinecap="round" fill="none" />

              {/* Warm Expressive Artist Smile */}
              <path d={smilePath} stroke="#B8564B" strokeWidth="1.9" strokeLinecap="round" fill="none" />
            </g>

            {/* Animated Foreground Sketching Hand + Miniature Glowing Stylus */}
            <g ref={handGroupRef}>
              <line
                x1="61"
                y1="78"
                x2="78"
                y2="56"
                stroke="#0F172A"
                strokeWidth="3.4"
                strokeLinecap="round"
              />
              <line
                x1="73"
                y1="62.5"
                x2="78"
                y2="56"
                stroke={meta.accentHex}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
              <circle cx="78.5" cy="55.3" r="2.1" fill="#FFFFFF" stroke={meta.accentHex} strokeWidth="1.3" />
              <ellipse cx="66" cy="74.5" rx="6.2" ry="4.8" fill="#F3BE96" stroke="#D99870" strokeWidth="0.9" />
            </g>
          </svg>
        </div>

        {/* Live Studio Actor Readout (Hidden on ultra-compact mobile to guarantee 0px overflow) */}
        <div className="hidden sm:flex flex-col min-w-[132px] max-w-[152px] gap-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="flex items-center gap-1.5 font-mono-tech text-[9.5px] font-bold tracking-wider uppercase whitespace-nowrap">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor: meta.accentHex,
                  boxShadow: `0 0 8px ${meta.accentHex}`,
                }}
              />
              <span>{isVi ? 'LINH · HỌA SĨ' : 'LINH · ARTIST'}</span>
            </span>
            <span
              className="font-mono-tech text-[8.5px] font-bold px-1 py-0.5 rounded uppercase"
              style={{
                backgroundColor: darkRoom ? 'rgba(99, 102, 241, 0.22)' : 'rgba(79, 70, 229, 0.1)',
                color: meta.accentHex,
              }}
            >
              {`0${meta.index + 1}/04`}
            </span>
          </div>

          <div
            className="text-[10px] font-medium leading-tight whitespace-nowrap overflow-hidden text-ellipsis"
            style={{ color: textMuted }}
          >
            {isVi ? meta.activityVi : meta.activityEn}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex-1 h-1.5 rounded-full overflow-hidden bg-slate-500/20">
              <div
                ref={pressureBarRef}
                className="h-full rounded-full transition-colors"
                style={{ width: '74%', backgroundColor: meta.accentHex }}
              />
            </div>
            <span
              ref={vignetteMetricRef}
              className="font-mono-tech text-[8.5px] font-semibold tabular-nums whitespace-nowrap"
              style={{ color: textMuted }}
            >
              P 74% · -32°
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
