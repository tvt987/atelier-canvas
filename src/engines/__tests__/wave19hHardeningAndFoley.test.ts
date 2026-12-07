import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  AtelierAudioFoleyEngine,
  computeAtelierDroneProfile,
  type AudioContextLike,
  type AudioNodeLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
} from '../atelierAudioFoley';
import { clampAtelier25DOrbit } from '../../components/AtelierWorkbenchCanvas';

const ROOT_DIR = resolve(process.cwd());
const SRC_DIR = join(ROOT_DIR, 'src');

const FORBIDDEN_EMOJI_RE = /[\u2600-\u27BF\u{1F000}-\u{1FAFF}]/u;
const FORBIDDEN_BACKDROP_CSS_RE = /backdrop-filter\s*:(?!\s*none)/i;
const FORBIDDEN_BACKDROP_JSX_RE = /\b(?:Webkit)?backdropFilter\s*:/;
const EXTERNAL_AUDIO_URL_RE = /https?:\/\/[^\s"'`]+\.(?:mp3|wav|ogg|m4a|flac|aac)/i;

function collectFiles(dir: string, exts: readonly string[]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === '__tests__' || entry === 'node_modules' || entry === 'dist') continue;
      out.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function createMockAudioParam(initial = 0): AudioParamLike & {
  targetCalls: Array<{ target: number; startTime: number; tc: number }>;
  rampCalls: Array<{ value: number; endTime: number }>;
} {
  const targetCalls: Array<{ target: number; startTime: number; tc: number }> = [];
  const rampCalls: Array<{ value: number; endTime: number }> = [];
  return {
    value: initial,
    targetCalls,
    rampCalls,
    setValueAtTime(value: number) {
      this.value = value;
      return this;
    },
    setTargetAtTime(target: number, startTime: number, tc: number) {
      this.value = target;
      targetCalls.push({ target, startTime, tc });
      return this;
    },
    exponentialRampToValueAtTime(value: number, endTime: number) {
      this.value = value;
      rampCalls.push({ value, endTime });
      return this;
    },
  };
}

function createMockAudioContext() {
  let state: 'suspended' | 'running' | 'closed' = 'running';
  const oscillators: Array<OscillatorNodeLike & { started: boolean; stopped: boolean }> = [];
  const gains: Array<GainNodeLike & { gainParam: ReturnType<typeof createMockAudioParam> }> = [];
  const filters: Array<BiquadFilterNodeLike & { freqParam: ReturnType<typeof createMockAudioParam> }> = [];
  let suspendCount = 0;
  let resumeCount = 0;
  let closeCount = 0;

  const destination: AudioNodeLike = {
    connect: () => destination,
    disconnect: () => undefined,
  };

  const ctx: AudioContextLike = {
    currentTime: 1.25,
    get state() {
      return state;
    },
    destination,
    createGain() {
      const gainParam = createMockAudioParam(1);
      const node: GainNodeLike & { gainParam: ReturnType<typeof createMockAudioParam> } = {
        gain: gainParam,
        gainParam,
        connect: () => node,
        disconnect: () => undefined,
      };
      gains.push(node);
      return node;
    },
    createOscillator() {
      const freq = createMockAudioParam(440);
      const detune = createMockAudioParam(0);
      const node: OscillatorNodeLike & { started: boolean; stopped: boolean } = {
        type: 'sine',
        frequency: freq,
        detune,
        started: false,
        stopped: false,
        connect: () => node,
        disconnect: () => undefined,
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
      };
      oscillators.push(node);
      return node;
    },
    createBiquadFilter() {
      const freqParam = createMockAudioParam(600);
      const qParam = createMockAudioParam(1);
      const node: BiquadFilterNodeLike & { freqParam: ReturnType<typeof createMockAudioParam> } = {
        type: 'lowpass',
        frequency: freqParam,
        freqParam,
        Q: qParam,
        connect: () => node,
        disconnect: () => undefined,
      };
      filters.push(node);
      return node;
    },
    async suspend() {
      suspendCount += 1;
      if (state === 'running') state = 'suspended';
    },
    async resume() {
      resumeCount += 1;
      if (state === 'suspended') state = 'running';
    },
    async close() {
      closeCount += 1;
      state = 'closed';
    },
  };

  return {
    ctx,
    oscillators,
    gains,
    filters,
    getStats: () => ({ state, suspendCount, resumeCount, closeCount }),
  };
}

describe('Wave 19H Zero-Lag Interaction Hardening & Lean T=0 Bundle Audit', () => {
  it('configures build.modulePreload.resolveDependencies and keeps vite/preload-helper in lightweight react chunk', () => {
    const viteCfg = readFileSync(join(ROOT_DIR, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toContain('modulePreload');
    expect(viteCfg).toContain('resolveDependencies');
    expect(viteCfg).toContain('ProjectDocsDrawer');
    expect(viteCfg).toContain('workbench-deep');
    expect(viteCfg).toContain('vite/preload-helper');
  });

  it('keeps App.tsx lean at T=0 without eagerly importing full templates, legacy shaderStudioEngine, or i18n/labels', () => {
    const appSrc = readFileSync(join(SRC_DIR, 'App.tsx'), 'utf8');
    expect(appSrc).toContain("from './engines/fintechSpatialTemplate'");
    expect(appSrc).toContain("from './engines/shaderConfig'");
    expect(appSrc).not.toContain("from './engines/templates'");
    expect(appSrc).not.toContain("from './engines/shaderStudioEngine'");
    expect(appSrc).not.toContain("from './i18n/labels'");
  });

  it('uses React startTransition and useDeferredValue for non-urgent interaction updates (<16ms INP)', () => {
    const appSrc = readFileSync(join(SRC_DIR, 'App.tsx'), 'utf8');
    const workbenchSrc = readFileSync(join(SRC_DIR, 'components', 'AtelierWorkbenchCanvas.tsx'), 'utf8');
    const deckSrc = readFileSync(join(SRC_DIR, 'components', 'DeepWorkbenchDeck.tsx'), 'utf8');
    const railsSrc = readFileSync(join(SRC_DIR, 'components', 'StudioSideRails.tsx'), 'utf8');
    const exportSrc = readFileSync(join(SRC_DIR, 'components', 'ExportModal.tsx'), 'utf8');

    expect(appSrc).toContain('startTransition');
    expect(appSrc).toContain('useDeferredValue');
    expect(workbenchSrc).toContain('startTransition');
    expect(workbenchSrc).toContain('useDeferredValue');
    expect(deckSrc).toContain('startTransition');
    expect(deckSrc).toContain('useDeferredValue');
    expect(railsSrc).toContain('useDeferredValue');
    expect(exportSrc).toContain('useDeferredValue');
  });

  it('pauses all WebGL2 & Canvas2D rAF loops on tvt:pause-bg-webgl & document.hidden and clamps DPR <= 2', () => {
    const gpuFiles = [
      join(SRC_DIR, 'components', 'ProceduralShaderCanvas.tsx'),
      join(SRC_DIR, 'graphics', 'AtelierGpuStage.tsx'),
      join(SRC_DIR, 'components', 'LivingArtistOverlay.tsx'),
    ];
    for (const file of gpuFiles) {
      const content = readFileSync(file, 'utf8');
      expect(content).toContain('tvt:pause-bg-webgl');
      expect(content).toContain('visibilitychange');
      expect(content).toContain('document.hidden');
      expect(content).toMatch(/Math\.min\(window\.devicePixelRatio \|\| 1,\s*1\.5\)/);
      expect(content).toContain('cancelAnimationFrame');
    }
  });

  it('enforces zero backdrop-filter, zero Unicode emojis, and zero external audio URLs across all UI/CSS sources', () => {
    const uiFiles = [
      ...collectFiles(SRC_DIR, ['.tsx', '.css']),
      join(ROOT_DIR, 'index.html'),
    ];
    expect(uiFiles.length).toBeGreaterThan(10);

    for (const file of uiFiles) {
      const raw = readFileSync(file, 'utf8');
      const clean = stripComments(raw);
      expect(clean, `Emoji found in ${file}`).not.toMatch(FORBIDDEN_EMOJI_RE);
      expect(clean, `External audio URL found in ${file}`).not.toMatch(EXTERNAL_AUDIO_URL_RE);
      if (file.endsWith('.css')) {
        expect(clean, `backdrop-filter found in ${file}`).not.toMatch(FORBIDDEN_BACKDROP_CSS_RE);
      }
      if (file.endsWith('.tsx')) {
        expect(clean, `backdropFilter found in ${file}`).not.toMatch(FORBIDDEN_BACKDROP_JSX_RE);
      }
    }
  });

  it('wires a compact bilingual EN/VI Sound: OFF / ON toggle pill inside AtelierWorkbenchCanvas', () => {
    const workbenchSrc = readFileSync(join(SRC_DIR, 'components', 'AtelierWorkbenchCanvas.tsx'), 'utf8');
    expect(workbenchSrc).toContain('data-testid="btn-atelier-sound"');
    expect(workbenchSrc).toContain('Sound: OFF');
    expect(workbenchSrc).toContain('Sound: ON');
    expect(workbenchSrc).toContain('Âm Thanh: TẮT');
    expect(workbenchSrc).toContain('Âm Thanh: BẬT');
  });
});

describe('Wave 19H Opt-In Procedural Web Audio Creative Atelier Foley Engine', () => {
  it('stays strictly muted by default and creates ZERO AudioContext until explicitly enabled', () => {
    const factory = vi.fn(() => createMockAudioContext().ctx);
    const engine = new AtelierAudioFoleyEngine(factory);

    expect(engine.isEnabled()).toBe(false);
    expect(engine.hasAudioContext()).toBe(false);
    expect(engine.isAudible()).toBe(false);
    expect(factory).not.toHaveBeenCalled();

    // Calling foley triggers while muted must be clean no-ops and never create AudioContext
    expect(engine.playDetentTick()).toBe(false);
    expect(engine.playPhaseShimmer('shader-paint')).toBe(false);
    expect(engine.playExportShimmer()).toBe(false);
    expect(factory).not.toHaveBeenCalled();

    engine.dispose();
  });

  it('provides a safe no-op fallback when AudioContext is unavailable', () => {
    const engine = new AtelierAudioFoleyEngine(() => null);
    expect(engine.enable()).toBe(false);
    expect(engine.isEnabled()).toBe(false);
    expect(engine.hasAudioContext()).toBe(false);
    expect(engine.playDetentTick()).toBe(false);
    expect(engine.playPhaseShimmer('gallery-sign')).toBe(false);
    expect(engine.playExportShimmer()).toBe(false);
    expect(() =>
      engine.updateShaderModulation({
        preset: 'liquid-iridescence',
        warp: 1.4,
        scale: 1.5,
        wipeX: 0.65,
        darkRoom: true,
      }),
    ).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
  });

  it('synthesizes warm modulated studio drone, throttled detent ticks, and pentatonic shimmer chords when opted in', () => {
    let clockMs = 1000;
    const mock = createMockAudioContext();
    const engine = new AtelierAudioFoleyEngine(() => mock.ctx, () => clockMs);

    expect(engine.toggle()).toBe(true);
    expect(engine.isEnabled()).toBe(true);
    expect(engine.hasAudioContext()).toBe(true);
    expect(engine.isAudible()).toBe(true);

    // 2 persistent drone oscillators + 1 initial enable detent oscillator
    expect(mock.oscillators.length).toBe(3);
    expect(mock.oscillators[0].started).toBe(true);
    expect(mock.oscillators[1].started).toBe(true);

    // Modulating shader parameters shifts drone frequency & lowpass cutoff smoothly
    const daylightProfile = computeAtelierDroneProfile({
      preset: 'mesh-warp',
      warp: 1.15,
      scale: 1.2,
      wipeX: 0.5,
      darkRoom: false,
    });
    const darkIridescentProfile = computeAtelierDroneProfile({
      preset: 'liquid-glass-refract',
      warp: 1.8,
      scale: 2.0,
      wipeX: 0.8,
      darkRoom: true,
    });
    expect(darkIridescentProfile.fundamentalHz).toBeGreaterThan(daylightProfile.fundamentalHz);

    engine.updateShaderModulation({
      preset: 'liquid-glass-refract',
      warp: 1.8,
      scale: 2.0,
      wipeX: 0.8,
      darkRoom: true,
    });
    expect(mock.filters[0].freqParam.targetCalls.at(-1)?.target).toBe(
      darkIridescentProfile.filterCutoffHz,
    );

    // Detent tick throttling prevents slider spam (<55ms ignored, >=55ms plays)
    clockMs += 20;
    expect(engine.playDetentTick(1.05)).toBe(false);
    clockMs += 60;
    expect(engine.playDetentTick(1.18)).toBe(true);

    // Pentatonic shimmer chord on phase transitions & export spawns multi-note arpeggio
    const beforeChord = mock.oscillators.length;
    expect(engine.playPhaseShimmer('gallery-sign')).toBe(true);
    expect(mock.oscillators.length).toBe(beforeChord + 5);

    const beforeExport = mock.oscillators.length;
    expect(engine.playExportShimmer()).toBe(true);
    expect(mock.oscillators.length).toBe(beforeExport + 4);

    engine.dispose();
  });

  it('auto-silences immediately on external pause (Docs drawer) and closes AudioContext on dispose()', () => {
    const mock = createMockAudioContext();
    const engine = new AtelierAudioFoleyEngine(() => mock.ctx);

    expect(engine.enable()).toBe(true);
    expect(engine.isAudible()).toBe(true);

    // Simulate Docs drawer opening -> setExternalPaused(true)
    engine.setExternalPaused(true);
    expect(engine.isAudible()).toBe(false);
    expect(mock.getStats().suspendCount).toBe(1);
    expect(engine.playDetentTick()).toBe(false);
    expect(engine.playPhaseShimmer('light-sculpt')).toBe(false);

    // Simulate Docs drawer closing -> resumes smoothly
    engine.setExternalPaused(false);
    expect(engine.isAudible()).toBe(true);
    expect(mock.getStats().resumeCount).toBe(1);

    // Toggle OFF mutes and suspends
    expect(engine.toggle()).toBe(false);
    expect(engine.isEnabled()).toBe(false);
    expect(engine.isAudible()).toBe(false);
    expect(mock.getStats().suspendCount).toBe(2);

    // Dispose stops oscillators and closes context cleanly
    engine.dispose();
    expect(mock.oscillators[0].stopped).toBe(true);
    expect(mock.oscillators[1].stopped).toBe(true);
    expect(mock.getStats().closeCount).toBe(1);
    expect(engine.enable()).toBe(false);
  });

  it('auto-silences immediately on tvt:pause-bg-webgl and document.hidden visibilitychange events', () => {
    const winListeners = new Map<string, Set<(ev: Event) => void>>();
    const docListeners = new Map<string, Set<(ev: Event) => void>>();
    let hiddenFlag = false;

    const fakeWin = {
      addEventListener: (type: string, fn: (ev: Event) => void) => {
        if (!winListeners.has(type)) winListeners.set(type, new Set());
        winListeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (ev: Event) => void) => {
        winListeners.get(type)?.delete(fn);
      },
    };
    const fakeDoc = {
      get hidden() {
        return hiddenFlag;
      },
      addEventListener: (type: string, fn: (ev: Event) => void) => {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: (ev: Event) => void) => {
        docListeners.get(type)?.delete(fn);
      },
    };

    vi.stubGlobal('window', fakeWin);
    vi.stubGlobal('document', fakeDoc);

    try {
      const mock = createMockAudioContext();
      const engine = new AtelierAudioFoleyEngine(() => mock.ctx);
      expect(engine.enable()).toBe(true);
      expect(engine.isAudible()).toBe(true);

      // Dispatch tvt:pause-bg-webgl { paused: true }
      const pauseEv = { detail: { paused: true } } as unknown as Event;
      for (const fn of winListeners.get('tvt:pause-bg-webgl') ?? []) fn(pauseEv);
      expect(engine.isAudible()).toBe(false);
      expect(mock.getStats().suspendCount).toBe(1);

      // Unpause tvt:pause-bg-webgl { paused: false }
      const resumeEv = { detail: { paused: false } } as unknown as Event;
      for (const fn of winListeners.get('tvt:pause-bg-webgl') ?? []) fn(resumeEv);
      expect(engine.isAudible()).toBe(true);
      expect(mock.getStats().resumeCount).toBe(1);

      // Tab hides -> document.hidden = true
      hiddenFlag = true;
      for (const fn of docListeners.get('visibilitychange') ?? []) fn({} as Event);
      expect(engine.isAudible()).toBe(false);
      expect(mock.getStats().suspendCount).toBe(2);

      // Tab visible again
      hiddenFlag = false;
      for (const fn of docListeners.get('visibilitychange') ?? []) fn({} as Event);
      expect(engine.isAudible()).toBe(true);
      expect(mock.getStats().resumeCount).toBe(2);

      // Dispose removes both listeners cleanly
      engine.dispose();
      expect(winListeners.get('tvt:pause-bg-webgl')?.size ?? 0).toBe(0);
      expect(docListeners.get('visibilitychange')?.size ?? 0).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('clamps Wave 22 expanded 2.5D orbit angles and wires right-drag pan, pinch-zoom & touch-none', () => {
    expect(clampAtelier25DOrbit(120, 95)).toEqual({ yawDeg: 78, pitchDeg: 72 });
    expect(clampAtelier25DOrbit(-120, -10)).toEqual({ yawDeg: -78, pitchDeg: 4 });
    expect(clampAtelier25DOrbit(32, 40)).toEqual({ yawDeg: 32, pitchDeg: 40 });

    const wbSrc = readFileSync(join(SRC_DIR, 'components', 'AtelierWorkbenchCanvas.tsx'), 'utf8');
    expect(wbSrc).toContain('touch-none');
    expect(wbSrc).toContain('setPointerCapture');
    expect(wbSrc).toContain('onContextMenu');
    expect(wbSrc).toContain('activeTouchesRef');
  });
});
