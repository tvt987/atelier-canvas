import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyAffinePoint,
  buildAffineMatrix,
  composeAffine,
  computeBoundsIoU,
  cubicBezierArcLength,
  cubicBezierUnitTangent,
  evaluateBooleanRectOp,
  evaluateCubicBezier,
  intersectBounds,
  invertAffine,
  splitCubicBezier,
  transformBounds,
  type CubicBezierSegment,
  type RectBounds,
} from '../geometryKernel';
import {
  buildStudioOklchSwatches,
  computeApcaLc,
  evaluatePerceptualContrast,
  hexToOklch,
  oklchToSrgbGamutClipped,
} from '../colorScience';
import {
  LwwElementSetCrdt,
  compareLamportClock,
  isClockNewer,
  simulateOptimisticConcurrencyRace,
  type LwwElementOp,
} from '../crdtEngine';
import { isIncomingPatchNewer } from '../collabSyncEngine';
import { evaluateWcag } from '../wcag';

interface GoldenVectorsSchema {
  schemaVersion: string;
  project: string;
  bezierVectors: Array<{
    id: string;
    p0: { x: number; y: number };
    p1: { x: number; y: number };
    p2: { x: number; y: number };
    p3: { x: number; y: number };
    samples: Array<{ t: number; x: number; y: number }>;
    arcLength: number;
    midpointTangent?: { x: number; y: number };
  }>;
  affineVectors: Array<{
    id: string;
    m1: { tx: number; ty: number; rotationDeg: number; scaleX: number; scaleY: number };
    m2: { tx: number; ty: number; rotationDeg: number; scaleX: number; scaleY: number };
    testPoint: { x: number; y: number };
    expectedTransformedPoint: { x: number; y: number };
    sourceBounds?: RectBounds;
    expectedBounds?: RectBounds;
  }>;
  booleanBoundsVectors: Array<{
    id: string;
    a: RectBounds;
    b: RectBounds;
    expectedIntersection: RectBounds | null;
    expectedUnionArea: number;
    expectedSubtractArea: number;
    expectedIntersectArea: number;
    expectedExcludeArea: number;
    expectedIoU: number;
  }>;
  colorContrastVectors: Array<{
    id: string;
    textHex: string;
    backgroundHex: string;
    expectedWcagRatio: number;
    expectedWcagGrade: string;
    expectedApcaLc: number;
    expectedPassesAA: boolean;
    expectedPassesAAA: boolean;
  }>;
  oklchGamutVectors: Array<{
    id: string;
    l: number;
    c: number;
    h: number;
    expectedOutOfGamut: boolean;
    expectedClippedC: number;
    expectedHex: string;
  }>;
  crdtVectors: {
    lamportOrderCases: Array<{
      inLamport: number;
      inActor: string;
      curLamport: number;
      curActor: string;
      expectedNewer: boolean;
    }>;
    lwwSetConvergence: {
      bias: 'add' | 'remove';
      operations: LwwElementOp[];
      expectedActiveIds: string[];
      expectedHeroCardValue: string;
      expectedHeroCardActor: string;
      expectedMaxLamport: number;
    };
    concurrentRace: {
      writerCount: number;
      initialVersion: number;
      expectedOkCount: number;
      expectedConflictCount: number;
      expectedFinalVersion: number;
    };
  };
}

const goldenPath = resolve(process.cwd(), 'tests', 'golden_vectors.json');
const GOLDEN: GoldenVectorsSchema = JSON.parse(readFileSync(goldenPath, 'utf-8'));

describe('Wave 11 Shared tests/golden_vectors.json Parity (FE Vitest <-> .NET 10 xUnit)', () => {
  it('loads locked golden_vectors.json schema v11.0.0 cleanly', () => {
    expect(GOLDEN.schemaVersion).toBe('11.0.0');
    expect(GOLDEN.project).toBe('atelier-canvas');
    expect(GOLDEN.bezierVectors.length).toBeGreaterThanOrEqual(3);
    expect(GOLDEN.colorContrastVectors.length).toBeGreaterThanOrEqual(7);
    expect(GOLDEN.oklchGamutVectors.length).toBeGreaterThanOrEqual(5);
  });

  describe('1. Cubic Bezier de Casteljau Evaluation, Split & Gauss-Legendre Arc-Length', () => {
    for (const vec of GOLDEN.bezierVectors) {
      it(`matches de Casteljau samples & arc-length for ${vec.id}`, () => {
        const seg: CubicBezierSegment = {
          p0: vec.p0,
          p1: vec.p1,
          p2: vec.p2,
          p3: vec.p3,
        };

        for (const s of vec.samples) {
          const pt = evaluateCubicBezier(seg, s.t);
          expect(pt.x).toBeCloseTo(s.x, 9);
          expect(pt.y).toBeCloseTo(s.y, 9);
        }

        const len = cubicBezierArcLength(seg, 16, 1.0);
        expect(len).toBeCloseTo(vec.arcLength, 8);

        if (vec.midpointTangent) {
          const tan = cubicBezierUnitTangent(seg, 0.5);
          expect(tan.x).toBeCloseTo(vec.midpointTangent.x, 8);
          expect(tan.y).toBeCloseTo(vec.midpointTangent.y, 8);
        }
      });

      it(`preserves exact arc-length additivity under de Casteljau split at t=0.37 for ${vec.id}`, () => {
        const seg: CubicBezierSegment = {
          p0: vec.p0,
          p1: vec.p1,
          p2: vec.p2,
          p3: vec.p3,
        };
        const split = splitCubicBezier(seg, 0.37);
        const total = cubicBezierArcLength(seg, 16, 1.0);
        const leftLen = cubicBezierArcLength(split.left, 16, 1.0);
        const rightLen = cubicBezierArcLength(split.right, 16, 1.0);

        expect(leftLen + rightLen).toBeCloseTo(total, 8);
        expect(evaluateCubicBezier(split.left, 1.0).x).toBeCloseTo(split.point.x, 10);
        expect(evaluateCubicBezier(split.right, 0.0).y).toBeCloseTo(split.point.y, 10);
      });
    }
  });

  describe('2. 2D Affine Matrix Composition, Inversion & Boolean AABB Operations', () => {
    for (const vec of GOLDEN.affineVectors) {
      it(`composes and inverts 2D affine transforms accurately for ${vec.id}`, () => {
        const m1 = buildAffineMatrix(
          vec.m1.tx,
          vec.m1.ty,
          vec.m1.rotationDeg,
          vec.m1.scaleX,
          vec.m1.scaleY,
        );
        const m2 = buildAffineMatrix(
          vec.m2.tx,
          vec.m2.ty,
          vec.m2.rotationDeg,
          vec.m2.scaleX,
          vec.m2.scaleY,
        );
        const composed = composeAffine(m1, m2);
        const transformed = applyAffinePoint(composed, vec.testPoint);

        expect(transformed.x).toBeCloseTo(vec.expectedTransformedPoint.x, 8);
        expect(transformed.y).toBeCloseTo(vec.expectedTransformedPoint.y, 8);

        const inv = invertAffine(composed);
        expect(inv).not.toBeNull();
        const roundTrip = applyAffinePoint(inv!, transformed);
        expect(roundTrip.x).toBeCloseTo(vec.testPoint.x, 8);
        expect(roundTrip.y).toBeCloseTo(vec.testPoint.y, 8);

        if (vec.sourceBounds && vec.expectedBounds) {
          const tb = transformBounds(vec.sourceBounds, composed);
          expect(tb.x).toBeCloseTo(vec.expectedBounds.x, 8);
          expect(tb.y).toBeCloseTo(vec.expectedBounds.y, 8);
          expect(tb.width).toBeCloseTo(vec.expectedBounds.width, 8);
          expect(tb.height).toBeCloseTo(vec.expectedBounds.height, 8);
        }
      });
    }

    for (const vec of GOLDEN.booleanBoundsVectors) {
      it(`computes exact Boolean union/subtract/intersect/exclude & IoU for ${vec.id}`, () => {
        const inter = intersectBounds(vec.a, vec.b);
        if (vec.expectedIntersection === null) {
          expect(inter).toBeNull();
        } else {
          expect(inter).not.toBeNull();
          expect(inter!.x).toBeCloseTo(vec.expectedIntersection.x, 8);
          expect(inter!.y).toBeCloseTo(vec.expectedIntersection.y, 8);
          expect(inter!.width).toBeCloseTo(vec.expectedIntersection.width, 8);
          expect(inter!.height).toBeCloseTo(vec.expectedIntersection.height, 8);
        }

        expect(evaluateBooleanRectOp(vec.a, vec.b, 'union').resultArea).toBeCloseTo(vec.expectedUnionArea, 8);
        expect(evaluateBooleanRectOp(vec.a, vec.b, 'subtract').resultArea).toBeCloseTo(vec.expectedSubtractArea, 8);
        expect(evaluateBooleanRectOp(vec.a, vec.b, 'intersect').resultArea).toBeCloseTo(vec.expectedIntersectArea, 8);
        expect(evaluateBooleanRectOp(vec.a, vec.b, 'exclude').resultArea).toBeCloseTo(vec.expectedExcludeArea, 8);
        expect(computeBoundsIoU(vec.a, vec.b)).toBeCloseTo(vec.expectedIoU, 8);
      });
    }
  });

  describe('3. WCAG 2.2 Luminance, APCA Perceptual Lc & OKLCH Gamut Clipping', () => {
    for (const vec of GOLDEN.colorContrastVectors) {
      it(`matches WCAG 2.2 & APCA Lc perceptual contrast for ${vec.id}`, () => {
        const res = evaluatePerceptualContrast(vec.textHex, vec.backgroundHex);
        const wcag = evaluateWcag(vec.textHex, vec.backgroundHex);

        expect(res.wcagRatio).toBeCloseTo(vec.expectedWcagRatio, 2);
        expect(res.wcagGrade).toBe(vec.expectedWcagGrade);
        expect(res.lc).toBeCloseTo(vec.expectedApcaLc, 2);
        expect(computeApcaLc(vec.textHex, vec.backgroundHex)).toBeCloseTo(vec.expectedApcaLc, 2);
        expect(wcag.passesAA).toBe(vec.expectedPassesAA);
        expect(wcag.passesAAA).toBe(vec.expectedPassesAAA);
      });
    }

    for (const vec of GOLDEN.oklchGamutVectors) {
      it(`matches OKLCH->sRGB gamut clipping for ${vec.id}`, () => {
        const mapped = oklchToSrgbGamutClipped(vec.l, vec.c, vec.h);
        expect(mapped.wasOutOfGamut).toBe(vec.expectedOutOfGamut);
        expect(mapped.clipped.c).toBeCloseTo(vec.expectedClippedC, 5);
        expect(mapped.clipped.l).toBeCloseTo(vec.l, 6);
        expect(mapped.clipped.h).toBeCloseTo(vec.h, 6);
        expect(mapped.hex).toBe(vec.expectedHex);

        const back = hexToOklch(mapped.hex);
        expect(back.l).toBeCloseTo(vec.l, 2);
      });
    }

    it('builds 6 crisp studio OKLCH token swatches with valid sRGB hex outputs', () => {
      const swatches = buildStudioOklchSwatches();
      expect(swatches).toHaveLength(6);
      for (const s of swatches) {
        expect(s.hex).toMatch(/^#[0-9A-F]{6}$/);
        expect(s.l).toBeGreaterThanOrEqual(0);
        expect(s.l).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('4. Lamport Logical Clock & LWW-Element-Set CRDT Convergence', () => {
    it('enforces exact Lamport total ordering across all tie-break vectors', () => {
      for (const c of GOLDEN.crdtVectors.lamportOrderCases) {
        expect(
          isClockNewer(
            { lamport: c.inLamport, actorId: c.inActor },
            { lamport: c.curLamport, actorId: c.curActor },
          ),
        ).toBe(c.expectedNewer);
        expect(
          isIncomingPatchNewer(c.inLamport, c.inActor, c.curLamport, c.curActor),
        ).toBe(c.expectedNewer);
      }
      expect(
        compareLamportClock({ lamport: 7, actorId: 'peer-a' }, { lamport: 7, actorId: 'peer-a' }),
      ).toBe(0);
    });

    it('converges identically across forward, reversed, and interleaved network delivery orders', () => {
      const cfg = GOLDEN.crdtVectors.lwwSetConvergence;
      const forward = new LwwElementSetCrdt(cfg.bias);
      const reversed = new LwwElementSetCrdt(cfg.bias);
      const splitA = new LwwElementSetCrdt(cfg.bias);
      const splitB = new LwwElementSetCrdt(cfg.bias);

      forward.applyBatch(cfg.operations);
      reversed.applyBatch([...cfg.operations].reverse());

      cfg.operations.forEach((op, idx) => {
        if (idx % 2 === 0) splitA.applyOperation(op);
        else splitB.applyOperation(op);
      });
      splitA.merge(splitB);
      splitB.merge(splitA);

      // Idempotency check: re-applying all operations twice changes nothing
      forward.applyBatch(cfg.operations);

      for (const replica of [forward, reversed, splitA, splitB]) {
        const snap = replica.snapshot();
        expect(snap.activeElements.map((e) => e.elementId)).toEqual(cfg.expectedActiveIds);
        expect(snap.maxLamport).toBe(cfg.expectedMaxLamport);
        const hero = snap.activeElements.find((e) => e.elementId === 'node-hero-card');
        expect(hero?.value).toBe(cfg.expectedHeroCardValue);
        expect(hero?.actorId).toBe(cfg.expectedHeroCardActor);
      }
    });

    it('matches deterministic 6-writer optimistic concurrency race contract (1x 200 OK, 5x 409 Conflict)', () => {
      const r = GOLDEN.crdtVectors.concurrentRace;
      const writers = Array.from({ length: r.writerCount }, (_, i) => `peer-${i}`);
      const summary = simulateOptimisticConcurrencyRace(r.initialVersion, writers, 2);

      expect(summary.okCount).toBe(r.expectedOkCount);
      expect(summary.conflictCount).toBe(r.expectedConflictCount);
      expect(summary.finalVersion).toBe(r.expectedFinalVersion);
      expect(summary.winnerId).toBe('peer-2');
      expect(summary.outcomes.filter((o) => o.statusCode === 200)).toHaveLength(1);
      expect(summary.outcomes.filter((o) => o.statusCode === 409)).toHaveLength(5);
    });
  });
});
