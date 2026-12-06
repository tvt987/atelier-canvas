import { describe, expect, it } from 'vitest';
import {
  MAX_DIRECTOR_DT_SEC,
  STUDIO_PHASES,
  clampDirectorDt,
  createEmptyStudioFrame,
  createStudioDirectorState,
  getNextStudioPhase,
  getStudioPhaseMeta,
  sampleGallerySignaturePoint,
  sampleStudioFrame,
  sampleStudioFrameInto,
  selectStudioPhase,
  stepStudioDirectorMutable,
  stepStudioDirectorState,
  toggleStudioAutoCycle,
} from '../studioActivityDirector';

describe('Wave 18 Living Atelier Choreography Engine (studioActivityDirector)', () => {
  it('defines all 4 EN/VI bilingual studio phases with zero Unicode emojis or dingbats', () => {
    const emojiOrDingbatRe = /[\u2600-\u27BF\u{1F000}-\u{1FAFF}]/u;
    expect(STUDIO_PHASES).toHaveLength(4);
    expect(STUDIO_PHASES.map((p) => p.labelEn)).toEqual([
      'Sketch Pass',
      'Shader Paint',
      'Light Sculpt',
      'Gallery Sign',
    ]);
    expect(STUDIO_PHASES.map((p) => p.labelVi)).toEqual([
      'Phác Thảo Bố Cục',
      'Vẽ Shader Trực Tiếp',
      'Điêu Khắc Ánh Sáng',
      'Ký Tên Tác Phẩm',
    ]);
    for (const phase of STUDIO_PHASES) {
      expect(phase.labelEn).not.toMatch(emojiOrDingbatRe);
      expect(phase.labelVi).not.toMatch(emojiOrDingbatRe);
      expect(phase.activityEn).not.toMatch(emojiOrDingbatRe);
      expect(phase.activityVi).not.toMatch(emojiOrDingbatRe);
      expect(phase.harmonySwatches).toHaveLength(4);
    }
  });

  it('clamps frame delta strictly to [0, 0.05] seconds', () => {
    expect(clampDirectorDt(-1)).toBe(0);
    expect(clampDirectorDt(Number.NaN)).toBe(0);
    expect(clampDirectorDt(0.016)).toBeCloseTo(0.016, 6);
    expect(clampDirectorDt(4.5)).toBe(MAX_DIRECTOR_DT_SEC);
  });

  it('transitions phases via selectStudioPhase and toggles autoCycle cleanly', () => {
    let state = createStudioDirectorState('sketch-pass', true);
    state = stepStudioDirectorState(state, 0.04);
    expect(state.phaseElapsedSec).toBeCloseTo(0.04, 6);
    expect(state.totalElapsedSec).toBeCloseTo(0.04, 6);

    const switched = selectStudioPhase(state, 'shader-paint');
    expect(switched.phase).toBe('shader-paint');
    expect(switched.phaseElapsedSec).toBe(0);
    expect(switched.totalElapsedSec).toBeCloseTo(0.04, 6);

    const pausedCycle = toggleStudioAutoCycle(switched);
    expect(pausedCycle.autoCycle).toBe(false);
    expect(toggleStudioAutoCycle(pausedCycle).autoCycle).toBe(true);
  });

  it('cycles through all 4 phases automatically only when autoCycle is enabled', () => {
    let autoState = createStudioDirectorState('sketch-pass', true);
    const meta0 = getStudioPhaseMeta('sketch-pass');
    const stepsNeeded = Math.ceil(meta0.durationSec / MAX_DIRECTOR_DT_SEC) + 1;
    for (let i = 0; i < stepsNeeded; i += 1) {
      autoState = stepStudioDirectorState(autoState, MAX_DIRECTOR_DT_SEC);
    }
    expect(autoState.phase).toBe('shader-paint');
    expect(autoState.cycleCount).toBe(1);

    // Verify full cycle wrap-around order
    expect(getNextStudioPhase('sketch-pass')).toBe('shader-paint');
    expect(getNextStudioPhase('shader-paint')).toBe('light-sculpt');
    expect(getNextStudioPhase('light-sculpt')).toBe('gallery-sign');
    expect(getNextStudioPhase('gallery-sign')).toBe('sketch-pass');

    // Verify autoCycle=false holds current phase indefinitely
    let lockedState = createStudioDirectorState('light-sculpt', false);
    for (let i = 0; i < 300; i += 1) {
      lockedState = stepStudioDirectorState(lockedState, MAX_DIRECTOR_DT_SEC);
    }
    expect(lockedState.phase).toBe('light-sculpt');
    expect(lockedState.cycleCount).toBe(0);
  });

  it('steps in-place via stepStudioDirectorMutable and reports transitions accurately', () => {
    const mutable = createStudioDirectorState('gallery-sign', true);
    const duration = getStudioPhaseMeta('gallery-sign').durationSec;
    let transitions = 0;
    const ticks = Math.ceil(duration / 0.05) + 2;
    for (let i = 0; i < ticks; i += 1) {
      if (stepStudioDirectorMutable(mutable, 0.05)) {
        transitions += 1;
      }
    }
    expect(transitions).toBe(1);
    expect(mutable.phase).toBe('sketch-pass');
    expect(mutable.cycleCount).toBe(1);
  });

  it('samples distinct bounded choreography frames into a reused snapshot for all 4 phases', () => {
    const out = createEmptyStudioFrame();

    // 1. Sketch Pass
    const sketchState = {
      ...createStudioDirectorState('sketch-pass', true),
      phaseElapsedSec: 2.0,
      totalElapsedSec: 2.0,
    };
    const sketchRef = sampleStudioFrameInto(sketchState, out);
    expect(sketchRef).toBe(out);
    expect(out.sketchGuideProgress).toBeGreaterThan(0.6);
    expect(out.brushActive).toBe(true);
    expect(out.stylusX).toBeGreaterThanOrEqual(0);
    expect(out.stylusX).toBeLessThanOrEqual(1);
    expect(out.artistMood).toBe('focused');

    // 2. Shader Paint
    const paintFrame = sampleStudioFrame({
      ...createStudioDirectorState('shader-paint', true),
      phaseElapsedSec: 1.8,
      totalElapsedSec: 5.5,
    });
    expect(paintFrame.shaderBrushGlow).toBeGreaterThan(0.9);
    expect(paintFrame.brushActive).toBe(true);
    expect(paintFrame.stylusPressure).toBeGreaterThan(0.5);
    expect(paintFrame.artistMood).toBe('expressive');

    // 3. Light Sculpt
    const sculptA = sampleStudioFrame({
      ...createStudioDirectorState('light-sculpt', true),
      phaseElapsedSec: 0.6,
      totalElapsedSec: 6.0,
    });
    const sculptB = sampleStudioFrame({
      ...createStudioDirectorState('light-sculpt', true),
      phaseElapsedSec: 4.2,
      totalElapsedSec: 9.6,
    });
    expect(sculptA.shaderLightBoost).toBeGreaterThan(0.9);
    expect(sculptA.lightAngleDeg).not.toBeCloseTo(sculptB.lightAngleDeg, 1);
    expect(sculptA.artistMood).toBe('calibrating');

    // 4. Gallery Sign
    const signFrame = sampleStudioFrame({
      ...createStudioDirectorState('gallery-sign', true),
      phaseElapsedSec: 3.5,
      totalElapsedSec: 12.0,
    });
    expect(signFrame.galleryFrameOpacity).toBeGreaterThan(0.8);
    expect(signFrame.signatureProgress).toBeGreaterThan(0.5);
    expect(signFrame.sealProgress).toBeGreaterThan(0.2);
    expect(signFrame.shaderGallerySheen).toBeGreaterThan(0.6);
    expect(signFrame.artistMood).toBe('proud');
  });

  it('keeps gallery signature points neatly inside the lower-right archival zone', () => {
    for (let i = 0; i <= 20; i += 1) {
      const pt = sampleGallerySignaturePoint(i / 20);
      expect(pt.x).toBeGreaterThanOrEqual(0.58);
      expect(pt.x).toBeLessThanOrEqual(0.88);
      expect(pt.y).toBeGreaterThanOrEqual(0.72);
      expect(pt.y).toBeLessThanOrEqual(0.88);
    }
  });
});
