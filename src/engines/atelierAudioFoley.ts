/**
 * Wave 19H Opt-In Procedural Web Audio Creative Atelier Foley Engine.
 *
 * Strictly zero-autoplay & CSP-safe ($0, zero external audio assets or CDN URLs):
 *  - Muted by default: constructs ZERO AudioContext until the user clicks Sound ON.
 *  - Synthesizes a warm harmonic studio drone modulated smoothly by GPU shader parameters
 *    (preset tuning, warp, scale, optical wipe, daylight/darkroom tone).
 *  - Plays tactile brush / rotary dial detent ticks on preset, palette, boolean & slider changes.
 *  - Plays luminous pentatonic shimmer chords on Living Atelier phase transitions & exports.
 *  - Auto-silences & suspends immediately on `tvt:pause-bg-webgl`, `document.hidden`,
 *    Docs drawer open, or `dispose()`, with safe no-op fallback when Web Audio is unavailable.
 */

import type { ShaderPresetId } from './shaderConfig';
import type { StudioPhaseId } from './studioActivityDirector';

export interface ShaderAudioParams {
  preset: ShaderPresetId;
  warp: number;
  scale: number;
  wipeX: number;
  darkRoom: boolean;
}

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  linearRampToValueAtTime?(value: number, endTime: number): unknown;
}

export interface AudioNodeLike {
  connect(dest: AudioNodeLike): unknown;
  disconnect(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  detune?: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly state: 'suspended' | 'running' | 'closed';
  readonly destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
}

export type AudioContextFactory = () => AudioContextLike | null;

const PRESET_ROOT_HZ: Record<ShaderPresetId, number> = {
  'mesh-warp': 110.0, // A2 warm studio room fundamental
  'liquid-iridescence': 123.47, // B2 pearlescent harmonic lift
  'kinetic-dot-orbit': 130.81, // C3 crisp Swiss geometric center
  'liquid-glass-refract': 146.83, // D3 caustic crystal resonance
};

const PHASE_PENTATONIC_CHORDS: Record<StudioPhaseId, readonly number[]> = {
  'sketch-pass': [293.66, 369.99, 440.0, 587.33], // D major pentatonic draft shimmer
  'shader-paint': [329.63, 392.0, 493.88, 659.25], // E minor9 / luminous cyan wash
  'light-sculpt': [349.23, 440.0, 523.25, 698.46], // F lydian softbox bloom
  'gallery-sign': [392.0, 493.88, 587.33, 783.99, 987.77], // G major archival exhibition chime
};

const EXPORT_SHIMMER_CHORD: readonly number[] = [523.25, 659.25, 783.99, 1046.5];

export function resolveNativeAudioContextCtor(): (new () => AudioContextLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

export function defaultAudioContextFactory(): AudioContextLike | null {
  const Ctor = resolveNativeAudioContextCtor();
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export function computeAtelierDroneProfile(params: ShaderAudioParams): {
  fundamentalHz: number;
  fifthHz: number;
  filterCutoffHz: number;
  droneGain: number;
} {
  const baseHz = PRESET_ROOT_HZ[params.preset] ?? 110.0;
  const warpNorm = Math.max(0, Math.min(2, Number.isFinite(params.warp) ? params.warp : 1.15)) / 2;
  const scaleNorm = Math.max(0.5, Math.min(3, Number.isFinite(params.scale) ? params.scale : 1.2)) / 3;
  const wipeNorm = Math.max(0, Math.min(1, Number.isFinite(params.wipeX) ? params.wipeX : 0.5));

  const daylightAir = params.darkRoom ? -120 : 95;
  const filterCutoffHz = Math.round(
    Math.max(240, Math.min(1180, 380 + warpNorm * 290 + scaleNorm * 170 + wipeNorm * 160 + daylightAir)),
  );
  const droneGain = Math.round((0.024 + warpNorm * 0.012 + (1 - wipeNorm) * 0.005) * 10000) / 10000;

  return {
    fundamentalHz: baseHz,
    fifthHz: Math.round(baseHz * 1.4983 * 100) / 100, // Pure tempered fifth
    filterCutoffHz,
    droneGain,
  };
}

export class AtelierAudioFoleyEngine {
  private readonly factory: AudioContextFactory;
  private readonly nowMs: () => number;
  private ctx: AudioContextLike | null = null;
  private masterGain: GainNodeLike | null = null;
  private droneFilter: BiquadFilterNodeLike | null = null;
  private droneGain: GainNodeLike | null = null;
  private oscFundamental: OscillatorNodeLike | null = null;
  private oscHarmonic: OscillatorNodeLike | null = null;

  private enabled = false;
  private externalPaused = false;
  private bgWebglPaused = false;
  private docHidden = false;
  private disposed = false;
  private lastDetentMs = -1000;
  private currentParams: ShaderAudioParams = {
    preset: 'mesh-warp',
    warp: 1.15,
    scale: 1.2,
    wipeX: 0.5,
    darkRoom: false,
  };

  private readonly onVisibilityChange = () => {
    this.docHidden = typeof document !== 'undefined' ? document.hidden : false;
    this.syncOutputGate();
  };

  private readonly onPauseBgWebgl = (ev: Event) => {
    const detail = (ev as CustomEvent<{ paused?: boolean }>).detail;
    this.bgWebglPaused = Boolean(detail?.paused);
    this.syncOutputGate();
  };

  constructor(
    factory: AudioContextFactory = defaultAudioContextFactory,
    nowMs: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  ) {
    this.factory = factory;
    this.nowMs = nowMs;
    this.docHidden = typeof document !== 'undefined' ? document.hidden : false;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('tvt:pause-bg-webgl', this.onPauseBgWebgl);
    }
  }

  public isEnabled(): boolean {
    return this.enabled && !this.disposed;
  }

  public hasAudioContext(): boolean {
    return this.ctx !== null;
  }

  public isAudible(): boolean {
    return (
      !this.disposed &&
      this.enabled &&
      this.ctx !== null &&
      !this.externalPaused &&
      !this.bgWebglPaused &&
      !this.docHidden
    );
  }

  public enable(): boolean {
    if (this.disposed) return false;
    if (!this.ctx) {
      const created = this.factory();
      if (!created) {
        // Safe no-op fallback when AudioContext is unavailable
        this.enabled = false;
        return false;
      }
      this.ctx = created;
      this.buildStudioGraph(created);
    }
    this.enabled = true;
    this.applyDroneProfile(this.currentParams);
    this.syncOutputGate();
    if (this.isAudible()) {
      this.playDetentTick(1.12);
    }
    return true;
  }

  public disable(): void {
    this.enabled = false;
    this.syncOutputGate();
  }

  public toggle(): boolean {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return this.enable();
  }

  public setExternalPaused(paused: boolean): void {
    this.externalPaused = Boolean(paused);
    this.syncOutputGate();
  }

  public updateShaderModulation(params: ShaderAudioParams): void {
    this.currentParams = { ...params };
    if (!this.ctx || !this.enabled || this.disposed) return;
    this.applyDroneProfile(params);
  }

  /**
   * Tactile machined rotary-dial / brush nib detent tick (throttled >= 55ms for slider smoothness).
   */
  public playDetentTick(pitchRatio = 1.0): boolean {
    if (!this.isAudible() || !this.ctx || !this.masterGain) return false;
    const nowTimeMs = this.nowMs();
    if (nowTimeMs - this.lastDetentMs < 55) return false;
    this.lastDetentMs = nowTimeMs;

    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const safePitch = Math.max(0.65, Math.min(1.65, Number.isFinite(pitchRatio) ? pitchRatio : 1.0));

    // High precision acoustic click ping + warm wood transient
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1480 * safePitch, t0);
    osc.frequency.exponentialRampToValueAtTime(420 * safePitch, t0 + 0.026);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1950 * safePitch, t0);
    filter.Q.setValueAtTime(2.6, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.065, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.032);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(t0);
    osc.stop(t0 + 0.036);
    return true;
  }

  /**
   * Luminous pentatonic shimmer arpeggio for Living Atelier choreography phase transitions.
   */
  public playPhaseShimmer(phase: StudioPhaseId): boolean {
    const notes = PHASE_PENTATONIC_CHORDS[phase] ?? PHASE_PENTATONIC_CHORDS['sketch-pass'];
    return this.playShimmerNotes(notes, 0.038, 0.042, 0.42);
  }

  /**
   * Archival crystal chord on export modal open or file generation.
   */
  public playExportShimmer(): boolean {
    return this.playShimmerNotes(EXPORT_SHIMMER_CHORD, 0.032, 0.045, 0.48);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('tvt:pause-bg-webgl', this.onPauseBgWebgl);
    }

    try {
      this.oscFundamental?.stop();
    } catch {
      // Ignore already-stopped oscillator
    }
    try {
      this.oscHarmonic?.stop();
    } catch {
      // Ignore already-stopped oscillator
    }
    try {
      this.oscFundamental?.disconnect();
      this.oscHarmonic?.disconnect();
      this.droneFilter?.disconnect();
      this.droneGain?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // Safe disconnect
    }

    const activeCtx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.droneFilter = null;
    this.droneGain = null;
    this.oscFundamental = null;
    this.oscHarmonic = null;

    if (activeCtx && activeCtx.state !== 'closed') {
      void activeCtx.close().catch(() => undefined);
    }
  }

  private buildStudioGraph(ctx: AudioContextLike): void {
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.connect(ctx.destination);

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.Q.setValueAtTime(1.15, ctx.currentTime);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.028, ctx.currentTime);

    const oscFundamental = ctx.createOscillator();
    oscFundamental.type = 'sine';

    const oscHarmonic = ctx.createOscillator();
    oscHarmonic.type = 'triangle';
    oscHarmonic.detune?.setValueAtTime(3.5, ctx.currentTime);

    oscFundamental.connect(droneFilter);
    oscHarmonic.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(masterGain);

    this.masterGain = masterGain;
    this.droneFilter = droneFilter;
    this.droneGain = droneGain;
    this.oscFundamental = oscFundamental;
    this.oscHarmonic = oscHarmonic;

    this.applyDroneProfile(this.currentParams);
    oscFundamental.start(ctx.currentTime);
    oscHarmonic.start(ctx.currentTime);
  }

  private applyDroneProfile(params: ShaderAudioParams): void {
    if (!this.ctx || !this.oscFundamental || !this.oscHarmonic || !this.droneFilter || !this.droneGain) {
      return;
    }
    const profile = computeAtelierDroneProfile(params);
    const now = this.ctx.currentTime;
    this.oscFundamental.frequency.setTargetAtTime(profile.fundamentalHz, now, 0.14);
    this.oscHarmonic.frequency.setTargetAtTime(profile.fifthHz, now, 0.14);
    this.droneFilter.frequency.setTargetAtTime(profile.filterCutoffHz, now, 0.12);
    this.droneGain.gain.setTargetAtTime(profile.droneGain, now, 0.14);
  }

  private playShimmerNotes(
    freqs: readonly number[],
    staggerSec: number,
    peakGain: number,
    tailSec: number,
  ): boolean {
    if (!this.isAudible() || !this.ctx || !this.masterGain) return false;
    const ctx = this.ctx;
    const baseT = ctx.currentTime;

    for (let i = 0; i < freqs.length; i += 1) {
      const startAt = baseT + i * staggerSec;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freqs[i], startAt);

      const notePeak = peakGain * (1 - i * 0.08);
      env.gain.setValueAtTime(0.0001, startAt);
      env.gain.exponentialRampToValueAtTime(Math.max(0.005, notePeak), startAt + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, startAt + tailSec);

      osc.connect(env);
      env.connect(this.masterGain);

      osc.start(startAt);
      osc.stop(startAt + tailSec + 0.02);
    }
    return true;
  }

  private syncOutputGate(): void {
    if (!this.ctx || !this.masterGain || this.disposed) return;
    const now = this.ctx.currentTime;
    if (this.isAudible()) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      this.masterGain.gain.setTargetAtTime(0.85, now, 0.08);
    } else {
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.025);
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => undefined);
      }
    }
  }
}
