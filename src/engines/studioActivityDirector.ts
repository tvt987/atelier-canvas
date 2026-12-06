/**
 * Wave 18 Living World & Interactive Actors — Digital Artist Studio Choreography Engine.
 *
 * Pure, deterministic, zero-allocation-per-frame choreography state machine driving:
 *   1. Sketch Pass   (Golden-ratio composition guide arcs + focused graphite/gold stylus trace)
 *   2. Shader Paint  (Vibrant luminous cyan/gold calligraphic ribbons reacting with WebGL2 ripples)
 *   3. Light Sculpt  (Overhead studio softbox azimuth sweep shifting WebGL2 highlights & contrast)
 *   4. Gallery Sign  (Museum-grade gold frame, live cursive artist monogram & edition seal + nod)
 */

export type StudioPhaseId =
  | 'sketch-pass'
  | 'shader-paint'
  | 'light-sculpt'
  | 'gallery-sign';

export type ArtistMood = 'focused' | 'expressive' | 'calibrating' | 'proud';

export interface StudioPhaseMeta {
  id: StudioPhaseId;
  index: 0 | 1 | 2 | 3;
  labelEn: string;
  labelVi: string;
  activityEn: string;
  activityVi: string;
  accentHex: string;
  secondaryHex: string;
  durationSec: number;
  harmonySwatches: readonly [string, string, string, string];
  targetSoftboxDeg: number;
  recommendedWipeX: number;
  artistMood: ArtistMood;
}

export interface StudioDirectorState {
  phase: StudioPhaseId;
  autoCycle: boolean;
  phaseElapsedSec: number;
  totalElapsedSec: number;
  cycleCount: number;
}

export interface StudioFrameSnapshot {
  phase: StudioPhaseId;
  phaseIndex: 0 | 1 | 2 | 3;
  phaseProgress: number;
  stylusX: number;
  stylusY: number;
  stylusVx: number;
  stylusVy: number;
  stylusPressure: number;
  stylusTiltDeg: number;
  brushActive: boolean;
  trailPrimaryHex: string;
  trailSecondaryHex: string;
  lightAngleDeg: number;
  lightIntensity: number;
  lightSweepX: number;
  lightSweepY: number;
  sketchGuideProgress: number;
  galleryFrameOpacity: number;
  signatureProgress: number;
  sealProgress: number;
  artistHeadTiltDeg: number;
  artistNodY: number;
  artistBreathScale: number;
  artistBlink: number;
  artistGazeX: number;
  artistGazeY: number;
  artistArmLift: number;
  artistMood: ArtistMood;
  shaderBrushGlow: number;
  shaderLightBoost: number;
  shaderGallerySheen: number;
}

export const MAX_DIRECTOR_DT_SEC = 0.05;

export const STUDIO_PHASES: readonly StudioPhaseMeta[] = [
  {
    id: 'sketch-pass',
    index: 0,
    labelEn: 'Sketch Pass',
    labelVi: 'Phác Thảo Bố Cục',
    activityEn: 'Tracing golden-ratio layout arcs',
    activityVi: 'Phác thảo cung tỷ lệ vàng',
    accentHex: '#D97706',
    secondaryHex: '#4F46E5',
    durationSec: 8.5,
    harmonySwatches: ['#F59E0B', '#4F46E5', '#0891B2', '#E2E8F0'],
    targetSoftboxDeg: -32,
    recommendedWipeX: 0.5,
    artistMood: 'focused',
  },
  {
    id: 'shader-paint',
    index: 1,
    labelEn: 'Shader Paint',
    labelVi: 'Vẽ Shader Trực Tiếp',
    activityEn: 'Painting live GLSL caustic trails',
    activityVi: 'Vẽ vệt sáng trên shader sống',
    accentHex: '#06B6D4',
    secondaryHex: '#F59E0B',
    durationSec: 9.0,
    harmonySwatches: ['#22D3EE', '#F59E0B', '#6366F1', '#A855F7'],
    targetSoftboxDeg: -14,
    recommendedWipeX: 0.42,
    artistMood: 'expressive',
  },
  {
    id: 'light-sculpt',
    index: 2,
    labelEn: 'Light Sculpt',
    labelVi: 'Điêu Khắc Ánh Sáng',
    activityEn: 'Sweeping softbox key-light rig',
    activityVi: 'Quét góc đèn softbox studio',
    accentHex: '#6366F1',
    secondaryHex: '#38BDF8',
    durationSec: 8.5,
    harmonySwatches: ['#38BDF8', '#818CF8', '#FDE68A', '#1E293B'],
    targetSoftboxDeg: 28,
    recommendedWipeX: 0.42,
    artistMood: 'calibrating',
  },
  {
    id: 'gallery-sign',
    index: 3,
    labelEn: 'Gallery Sign',
    labelVi: 'Ký Tên Tác Phẩm',
    activityEn: 'Signing archival edition 01/01',
    activityVi: 'Ký ấn bản bảo tàng 01/01',
    accentHex: '#CA8A04',
    secondaryHex: '#FDE047',
    durationSec: 8.0,
    harmonySwatches: ['#EAB308', '#FDE68A', '#4F46E5', '#0F172A'],
    targetSoftboxDeg: 6,
    recommendedWipeX: 0.41,
    artistMood: 'proud',
  },
] as const;

const PHASE_ORDER: readonly StudioPhaseId[] = [
  'sketch-pass',
  'shader-paint',
  'light-sculpt',
  'gallery-sign',
];

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function clampDirectorDt(rawDtSec: number): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) return 0;
  return rawDtSec > MAX_DIRECTOR_DT_SEC ? MAX_DIRECTOR_DT_SEC : rawDtSec;
}

export function getStudioPhaseMeta(phase: StudioPhaseId): StudioPhaseMeta {
  switch (phase) {
    case 'shader-paint':
      return STUDIO_PHASES[1];
    case 'light-sculpt':
      return STUDIO_PHASES[2];
    case 'gallery-sign':
      return STUDIO_PHASES[3];
    case 'sketch-pass':
    default:
      return STUDIO_PHASES[0];
  }
}

export function getNextStudioPhase(phase: StudioPhaseId): StudioPhaseId {
  const idx = PHASE_ORDER.indexOf(phase);
  if (idx < 0) return PHASE_ORDER[0];
  return PHASE_ORDER[(idx + 1) % PHASE_ORDER.length];
}

export function createStudioDirectorState(
  initialPhase: StudioPhaseId = 'sketch-pass',
  autoCycle: boolean = true,
): StudioDirectorState {
  return {
    phase: initialPhase,
    autoCycle,
    phaseElapsedSec: 0,
    totalElapsedSec: 0,
    cycleCount: 0,
  };
}

export function selectStudioPhase(
  state: StudioDirectorState,
  phase: StudioPhaseId,
): StudioDirectorState {
  return {
    ...state,
    phase,
    phaseElapsedSec: 0,
  };
}

export function toggleStudioAutoCycle(
  state: StudioDirectorState,
): StudioDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
  };
}

export function stepStudioDirectorState(
  state: StudioDirectorState,
  rawDtSec: number,
): StudioDirectorState {
  const dt = clampDirectorDt(rawDtSec);
  if (dt <= 0) return state;

  const meta = getStudioPhaseMeta(state.phase);
  const nextTotal = state.totalElapsedSec + dt;
  const nextElapsed = state.phaseElapsedSec + dt;

  if (state.autoCycle && nextElapsed >= meta.durationSec) {
    return {
      phase: getNextStudioPhase(state.phase),
      autoCycle: state.autoCycle,
      phaseElapsedSec: nextElapsed - meta.durationSec,
      totalElapsedSec: nextTotal,
      cycleCount: state.cycleCount + 1,
    };
  }

  return {
    ...state,
    phaseElapsedSec: nextElapsed,
    totalElapsedSec: nextTotal,
  };
}

/**
 * Zero-allocation in-place stepper for 60 FPS rAF loops.
 * Returns true strictly when auto-cycle transitions to the next phase.
 */
export function stepStudioDirectorMutable(
  state: StudioDirectorState,
  rawDtSec: number,
): boolean {
  const dt = clampDirectorDt(rawDtSec);
  if (dt <= 0) return false;

  const meta = getStudioPhaseMeta(state.phase);
  state.totalElapsedSec += dt;
  state.phaseElapsedSec += dt;

  if (state.autoCycle && state.phaseElapsedSec >= meta.durationSec) {
    state.phase = getNextStudioPhase(state.phase);
    state.phaseElapsedSec -= meta.durationSec;
    state.cycleCount += 1;
    return true;
  }
  return false;
}

export function createEmptyStudioFrame(): StudioFrameSnapshot {
  return {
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
}

/**
 * Computes periodic natural blink factor [0..1] every ~3.9 seconds (160ms blink pulse).
 */
function computeNaturalBlink(totalSec: number): number {
  const period = 3.9;
  const local = ((totalSec % period) + period) % period;
  if (local < 3.74) return 0;
  const phase = (local - 3.74) / 0.16;
  return Math.sin(clamp01(phase) * Math.PI);
}

/**
 * Evaluates calligraphic cursive signature position in normalized artboard coords
 * inside lower-right museum signature zone [0.60..0.87] x [0.74..0.87].
 */
export function sampleGallerySignaturePoint(u: number): { x: number; y: number } {
  const t = clamp01(u);
  if (t < 0.72) {
    const k = t / 0.72;
    const x = 0.61 + k * 0.21 + Math.sin(k * Math.PI * 5.0) * 0.016;
    const y = 0.805 - Math.sin(k * Math.PI * 3.0) * 0.042 + Math.cos(k * Math.PI * 6.0) * 0.014;
    return { x, y };
  }
  const f = (t - 0.72) / 0.28;
  const x = 0.625 + f * 0.225;
  const y = 0.848 - Math.sin(f * Math.PI) * 0.014;
  return { x, y };
}

/**
 * Writes deterministic 60 FPS studio choreography into a pre-allocated snapshot (0 heap allocs).
 */
export function sampleStudioFrameInto(
  state: StudioDirectorState,
  out: StudioFrameSnapshot,
): StudioFrameSnapshot {
  const meta = getStudioPhaseMeta(state.phase);
  const t = Math.max(0, state.totalElapsedSec);
  const pe = Math.max(0, state.phaseElapsedSec);
  const progress = clamp01(pe / Math.max(0.01, meta.durationSec));

  out.phase = meta.id;
  out.phaseIndex = meta.index;
  out.phaseProgress = progress;
  out.trailPrimaryHex = meta.accentHex;
  out.trailSecondaryHex = meta.secondaryHex;
  out.artistMood = meta.artistMood;

  out.artistBreathScale = 1 + 0.016 * Math.sin(t * 2.1);
  out.artistBlink = computeNaturalBlink(t);

  out.sketchGuideProgress = 0;
  out.galleryFrameOpacity = 0;
  out.signatureProgress = 0;
  out.sealProgress = 0;
  out.shaderGallerySheen = 0;

  if (meta.id === 'sketch-pass') {
    const a = pe * 0.92 + 0.65;
    const radiusX = 0.28 + 0.05 * Math.sin(a * 0.65);
    const radiusY = 0.23 + 0.04 * Math.cos(a * 0.85);
    const sx = 0.49 + Math.cos(a) * radiusX;
    const sy = 0.51 + Math.sin(a * 1.15) * radiusY;
    const vx = -Math.sin(a) * radiusX * 0.92;
    const vy = Math.cos(a * 1.15) * radiusY * 1.05;

    out.stylusX = clamp01(sx);
    out.stylusY = clamp01(sy);
    out.stylusVx = vx;
    out.stylusVy = vy;
    out.stylusPressure = 0.58 + 0.26 * (0.5 + 0.5 * Math.sin(a * 2.1));
    out.stylusTiltDeg = -25 + vx * 16;
    out.brushActive = true;

    out.lightAngleDeg = -32 + Math.sin(t * 0.45) * 6;
    out.lightIntensity = 0.5;
    out.lightSweepX = 0.42 + Math.cos(t * 0.45) * 0.08;
    out.lightSweepY = 0.36;

    out.sketchGuideProgress = clamp01(0.58 + progress * 0.42);
    out.shaderBrushGlow = 0.48;
    out.shaderLightBoost = 0.3;

    out.artistHeadTiltDeg = -4.5 + (out.stylusX - 0.5) * 11;
    out.artistNodY = Math.sin(t * 2.4) * 1.1;
    out.artistArmLift = Math.sin(a * 1.8) * 0.7;
  } else if (meta.id === 'shader-paint') {
    const a = pe * 1.38 + 0.85;
    const sx = 0.59 + Math.sin(a) * 0.24 + Math.cos(a * 0.5) * 0.04;
    const sy = 0.50 + Math.sin(a * 2.0) * 0.21 + Math.cos(a * 0.7) * 0.05;
    const vx = Math.cos(a) * 0.24 * 1.38;
    const vy = Math.cos(a * 2.0) * 0.42 * 1.38;

    out.stylusX = clamp01(sx);
    out.stylusY = clamp01(sy);
    out.stylusVx = vx;
    out.stylusVy = vy;
    out.stylusPressure = 0.68 + 0.31 * (0.5 + 0.5 * Math.sin(a * 2.4 + 0.6));
    out.stylusTiltDeg = -21 + vx * 20;
    out.brushActive = true;

    out.lightAngleDeg = -14 + Math.sin(a * 0.6) * 14;
    out.lightIntensity = 0.76;
    out.lightSweepX = out.stylusX;
    out.lightSweepY = out.stylusY;

    out.shaderBrushGlow = 0.96;
    out.shaderLightBoost = 0.54;

    out.artistHeadTiltDeg = (out.stylusX - 0.52) * 14;
    out.artistNodY = Math.sin(a * 2.0) * 1.6;
    out.artistArmLift = Math.sin(a * 2.2) * 0.95;
  } else if (meta.id === 'light-sculpt') {
    const sweepPhase = pe * 0.88 + 0.45;
    const angleDeg = Math.sin(sweepPhase) * 52;
    const normSweep = Math.sin(sweepPhase);

    const sx = 0.50 + normSweep * 0.28;
    const sy = 0.26 + Math.abs(normSweep) * 0.14;
    const vx = Math.cos(sweepPhase) * 0.28 * 0.88;
    const vy = normSweep * Math.cos(sweepPhase) * 0.12;

    out.stylusX = clamp01(sx);
    out.stylusY = clamp01(sy);
    out.stylusVx = vx;
    out.stylusVy = vy;
    out.stylusPressure = 0.52 + 0.22 * (0.5 + 0.5 * Math.cos(sweepPhase * 2));
    out.stylusTiltDeg = -28 + normSweep * 10;
    out.brushActive = false;

    out.lightAngleDeg = angleDeg;
    out.lightIntensity = 0.94;
    out.lightSweepX = 0.50 + normSweep * 0.34;
    out.lightSweepY = 0.48 - Math.cos(sweepPhase) * 0.1;

    out.shaderBrushGlow = 0.35;
    out.shaderLightBoost = 0.95;

    out.artistHeadTiltDeg = normSweep * 8.5;
    out.artistNodY = Math.cos(sweepPhase * 2) * 1.0;
    out.artistArmLift = normSweep * 0.55;
  } else {
    const sigProg = clamp01(0.28 + progress * 1.15);
    const sigPt = sampleGallerySignaturePoint(sigProg);
    const prevPt = sampleGallerySignaturePoint(Math.max(0, sigProg - 0.02));

    out.stylusX = sigPt.x;
    out.stylusY = sigPt.y;
    out.stylusVx = (sigPt.x - prevPt.x) * 18;
    out.stylusVy = (sigPt.y - prevPt.y) * 18;
    out.stylusPressure = sigProg < 0.96 ? 0.78 + 0.16 * Math.sin(pe * 5.0) : 0.42;
    out.stylusTiltDeg = -22 + Math.sin(pe * 2.5) * 4;
    out.brushActive = sigProg < 0.98;

    out.lightAngleDeg = 6 + Math.sin(pe * 0.7) * 8;
    out.lightIntensity = 0.78;
    out.lightSweepX = 0.52;
    out.lightSweepY = 0.44;

    out.galleryFrameOpacity = clamp01(0.55 + progress * 0.85);
    out.signatureProgress = sigProg;
    out.sealProgress = clamp01((sigProg - 0.45) / 0.55);
    out.shaderBrushGlow = 0.62;
    out.shaderLightBoost = 0.58;
    out.shaderGallerySheen = clamp01(0.5 + progress * 0.5);

    out.artistHeadTiltDeg = 3.5 * Math.sin(pe * 1.6);
    out.artistNodY = Math.sin(pe * 3.8) * 2.8;
    out.artistArmLift = 0.25 + Math.sin(pe * 3.2) * 0.35;
  }

  out.artistGazeX = Math.max(-1, Math.min(1, (out.stylusX - 0.5) * 1.9));
  out.artistGazeY = Math.max(-1, Math.min(1, (out.stylusY - 0.46) * 1.8));

  return out;
}

export function sampleStudioFrame(state: StudioDirectorState): StudioFrameSnapshot {
  return sampleStudioFrameInto(state, createEmptyStudioFrame());
}
