import { describe, expect, it } from 'vitest';
import {
  MAX_FRAME_DT_SEC,
  TELEMETRY_INTERVAL_MS,
  clampFrameDelta,
  computeDampFactor,
  createFpsTelemetryTracker,
  formatFpsTelemetry,
  isEditableKeyboardTarget,
  resolveAtelierStudioShortcut,
  shouldRunRafLoop,
} from '../studioMotion';
import { ASSET_KIT_ITEMS, instantiateAssetKitItem } from '../assets';
import { createDocumentByTemplateId, TEMPLATE_PRESETS } from '../templates';

describe('Wave 9 Studio Motion, rAF Lifecycle & Zero-Dingbat Regression (atelier-canvas)', () => {
  it('clamps frame delta to <= 0.05s and resets cleanly after hidden tab resume', () => {
    expect(clampFrameDelta(1000, 0)).toBe(0);
    expect(clampFrameDelta(1008.33, 1000)).toBeCloseTo(0.00833, 4);
    expect(clampFrameDelta(8000, 1000)).toBe(MAX_FRAME_DT_SEC);
  });

  it('maintains frame-rate-independent damping at 60Hz and 120Hz', () => {
    const step60 = 1 - computeDampFactor(8, 1 / 60);
    const twoSteps120 = Math.pow(1 - computeDampFactor(8, 1 / 120), 2);
    expect(twoSteps120).toBeCloseTo(step60, 8);
  });

  it('pauses WebGL2 shader rAF loop on hidden tab, off-screen IO, or user pause', () => {
    expect(shouldRunRafLoop(false, true, false)).toBe(true);
    expect(shouldRunRafLoop(true, true, false)).toBe(false);
    expect(shouldRunRafLoop(false, false, false)).toBe(false);
    expect(shouldRunRafLoop(false, true, true)).toBe(false);
  });

  it('throttles FPS telemetry to >= 500ms windows without 60Hz React re-renders', () => {
    const tracker = createFpsTelemetryTracker(TELEMETRY_INTERVAL_MS);
    expect(tracker.sample(0)).toBeNull();
    let sample = null;
    for (let i = 1; i <= 29; i += 1) {
      sample = tracker.sample(i * 16.67);
    }
    expect(sample).toBeNull();
    const emitted = tracker.sample(31 * 16.67);
    expect(emitted).not.toBeNull();
    expect(emitted!.label).toMatch(/^\d+ FPS · \d+\.\dms$/);
    expect(formatFpsTelemetry(0, 0, true)).toBe('PAUSED · 0.0ms');
  });

  it('maps 1-4 modes, Shift+Space, Shift+R, Shift+L, ? while preserving R/L/Space tool shortcuts', () => {
    const div = { tagName: 'DIV', isContentEditable: false } as unknown as EventTarget;
    expect(resolveAtelierStudioShortcut({ key: '1', target: div })).toEqual({ type: 'select_mode', index: 0 });
    expect(resolveAtelierStudioShortcut({ key: '4', target: div })).toEqual({ type: 'select_mode', index: 3 });
    expect(resolveAtelierStudioShortcut({ key: ' ', code: 'Space', shiftKey: true, target: div })).toEqual({ type: 'toggle_shader_pause' });
    expect(resolveAtelierStudioShortcut({ key: 'R', shiftKey: true, target: div })).toEqual({ type: 'reset_view' });
    expect(resolveAtelierStudioShortcut({ key: 'L', shiftKey: true, target: div })).toEqual({ type: 'toggle_locale' });
    expect(resolveAtelierStudioShortcut({ key: '?', shiftKey: true, target: div })).toEqual({ type: 'toggle_help' });

    // Preserve plain R (rect tool), plain L (line tool), plain Space (hand pan)
    expect(resolveAtelierStudioShortcut({ key: 'r', target: div })).toBeNull();
    expect(resolveAtelierStudioShortcut({ key: 'l', target: div })).toBeNull();
    expect(resolveAtelierStudioShortcut({ key: ' ', code: 'Space', target: div })).toBeNull();

    const input = { tagName: 'INPUT', isContentEditable: false } as unknown as EventTarget;
    expect(isEditableKeyboardTarget(input)).toBe(true);
    expect(resolveAtelierStudioShortcut({ key: '1', target: input })).toBeNull();
  });

  it('contains zero Unicode dingbats or emojis across all built-in studio assets', () => {
    const dingbatOrEmojiRe = /[\u2600-\u27BF\u{1F000}-\u{1FAFF}]/u;
    const doc = createDocumentByTemplateId(TEMPLATE_PRESETS[0].id);
    for (const item of ASSET_KIT_ITEMS) {
      const nodes = instantiateAssetKitItem(item.id, doc, { x: 400, y: 300 });
      for (const node of nodes) {
        if (node.text) {
          expect(node.text).not.toMatch(dingbatOrEmojiRe);
        }
        expect(node.name).not.toMatch(dingbatOrEmojiRe);
      }
    }
  });
});
