/**
 * Wave 11 Deterministic Vector Geometry & 2D Affine / Boolean Kernel
 * Mathematical parity with AtelierCanvas.Domain.Services.GeometryKernel (.NET 10)
 * Verified against tests/golden_vectors.json.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface CubicBezierSegment {
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  p3: Vec2;
}

export interface RectBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * 2D Affine transform matrix in column-vector convention:
 *   [ a  c  tx ] [ x ]   [ a*x + c*y + tx ]
 *   [ b  d  ty ] [ y ] = [ b*x + d*y + ty ]
 *   [ 0  0  1  ] [ 1 ]   [       1        ]
 */
export type AffineMatrix2D = readonly [number, number, number, number, number, number];

export type BooleanOpType = 'union' | 'subtract' | 'intersect' | 'exclude';

export interface BooleanRectResult {
  operation: BooleanOpType;
  areaA: number;
  areaB: number;
  intersectionArea: number;
  resultArea: number;
  boundingBox: RectBounds | null;
  disjoint: boolean;
}

export interface BezierSplitResult {
  left: CubicBezierSegment;
  right: CubicBezierSegment;
  point: Vec2;
}

// 5-point Gauss-Legendre quadrature nodes and weights on [-1, 1]
const GL5_NODES: readonly number[] = [
  -0.906179845938664,
  -0.5384693101056831,
  0.0,
  0.5384693101056831,
  0.906179845938664,
];

const GL5_WEIGHTS: readonly number[] = [
  0.23692688505618908,
  0.47862867049936647,
  0.5688888888888889,
  0.47862867049936647,
  0.23692688505618908,
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec2(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

/**
 * Exact de Casteljau recursive evaluation for a cubic Bezier curve at parameter t in [0, 1].
 */
export function evaluateCubicBezier(seg: CubicBezierSegment, t: number): Vec2 {
  const q0 = lerpVec2(seg.p0, seg.p1, t);
  const q1 = lerpVec2(seg.p1, seg.p2, t);
  const q2 = lerpVec2(seg.p2, seg.p3, t);

  const r0 = lerpVec2(q0, q1, t);
  const r1 = lerpVec2(q1, q2, t);

  return lerpVec2(r0, r1, t);
}

/**
 * Exact de Casteljau subdivision splitting a cubic Bezier into left [0, t] and right [t, 1].
 */
export function splitCubicBezier(seg: CubicBezierSegment, t: number): BezierSplitResult {
  const q0 = lerpVec2(seg.p0, seg.p1, t);
  const q1 = lerpVec2(seg.p1, seg.p2, t);
  const q2 = lerpVec2(seg.p2, seg.p3, t);

  const r0 = lerpVec2(q0, q1, t);
  const r1 = lerpVec2(q1, q2, t);

  const point = lerpVec2(r0, r1, t);

  return {
    left: { p0: seg.p0, p1: q0, p2: r0, p3: point },
    right: { p0: point, p1: r1, p2: q2, p3: seg.p3 },
    point,
  };
}

/**
 * First derivative B'(t) of a cubic Bezier curve.
 */
export function cubicBezierDerivative(seg: CubicBezierSegment, t: number): Vec2 {
  const u = 1 - t;
  const x =
    3 * u * u * (seg.p1.x - seg.p0.x) +
    6 * u * t * (seg.p2.x - seg.p1.x) +
    3 * t * t * (seg.p3.x - seg.p2.x);
  const y =
    3 * u * u * (seg.p1.y - seg.p0.y) +
    6 * u * t * (seg.p2.y - seg.p1.y) +
    3 * t * t * (seg.p3.y - seg.p2.y);
  return { x, y };
}

/**
 * Unit tangent vector T(t) = B'(t) / ||B'(t)||.
 */
export function cubicBezierUnitTangent(seg: CubicBezierSegment, t: number): Vec2 {
  const d = cubicBezierDerivative(seg, t);
  const len = Math.hypot(d.x, d.y);
  if (len <= 1e-12) {
    return { x: 1, y: 0 };
  }
  return { x: d.x / len, y: d.y / len };
}

/**
 * High-precision composite 5-point Gauss-Legendre arc length of a cubic Bezier curve.
 * With subIntervals = 16 (80 quadrature points), achieves < 1e-12 accuracy identically in TS & C#.
 */
export function cubicBezierArcLength(
  seg: CubicBezierSegment,
  subIntervals = 16,
  tEnd = 1.0,
): number {
  const clampedEnd = Math.max(0, Math.min(1, tEnd));
  if (clampedEnd <= 0) return 0;
  const n = Math.max(1, Math.round(subIntervals));
  const step = clampedEnd / n;
  let total = 0;

  for (let i = 0; i < n; i += 1) {
    const a = i * step;
    const b = a + step;
    const half = 0.5 * (b - a);
    const mid = 0.5 * (a + b);

    let subSum = 0;
    for (let k = 0; k < GL5_NODES.length; k += 1) {
      const t = mid + half * GL5_NODES[k];
      const d = cubicBezierDerivative(seg, t);
      subSum += GL5_WEIGHTS[k] * Math.hypot(d.x, d.y);
    }
    total += half * subSum;
  }

  return total;
}

/**
 * Samples N+1 evenly parameterized points along a cubic Bezier segment.
 */
export function sampleCubicBezier(seg: CubicBezierSegment, steps = 32): Vec2[] {
  const count = Math.max(2, Math.round(steps));
  const pts: Vec2[] = [];
  for (let i = 0; i <= count; i += 1) {
    pts.push(evaluateCubicBezier(seg, i / count));
  }
  return pts;
}

/**
 * 2D Affine Matrix utilities: [a, b, c, d, tx, ty]
 */
export const IDENTITY_AFFINE: AffineMatrix2D = [1, 0, 0, 1, 0, 0];

export function composeAffine(m1: AffineMatrix2D, m2: AffineMatrix2D): AffineMatrix2D {
  const [a1, b1, c1, d1, tx1, ty1] = m1;
  const [a2, b2, c2, d2, tx2, ty2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * tx2 + c1 * ty2 + tx1,
    b1 * tx2 + d1 * ty2 + ty1,
  ];
}

export function buildAffineMatrix(
  tx: number,
  ty: number,
  rotationDeg: number,
  scaleX = 1,
  scaleY = 1,
): AffineMatrix2D {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [cos * scaleX, sin * scaleX, -sin * scaleY, cos * scaleY, tx, ty];
}

export function invertAffine(m: AffineMatrix2D): AffineMatrix2D | null {
  const [a, b, c, d, tx, ty] = m;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) return null;
  const invDet = 1 / det;
  return [
    d * invDet,
    -b * invDet,
    -c * invDet,
    a * invDet,
    (c * ty - d * tx) * invDet,
    (b * tx - a * ty) * invDet,
  ];
}

export function applyAffinePoint(m: AffineMatrix2D, pt: Vec2): Vec2 {
  const [a, b, c, d, tx, ty] = m;
  return {
    x: a * pt.x + c * pt.y + tx,
    y: b * pt.x + d * pt.y + ty,
  };
}

export function transformBounds(bounds: RectBounds, m: AffineMatrix2D): RectBounds {
  const corners: Vec2[] = [
    applyAffinePoint(m, { x: bounds.x, y: bounds.y }),
    applyAffinePoint(m, { x: bounds.x + bounds.width, y: bounds.y }),
    applyAffinePoint(m, { x: bounds.x, y: bounds.y + bounds.height }),
    applyAffinePoint(m, { x: bounds.x + bounds.width, y: bounds.y + bounds.height }),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of corners) {
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export function intersectBounds(a: RectBounds, b: RectBounds): RectBounds | null {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function unionBounds(a: RectBounds, b: RectBounds): RectBounds {
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const x1 = Math.max(a.x + a.width, b.x + b.width);
  const y1 = Math.max(a.y + a.height, b.y + b.height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function computeBoundsIoU(a: RectBounds, b: RectBounds): number {
  const areaA = Math.max(0, a.width) * Math.max(0, a.height);
  const areaB = Math.max(0, b.width) * Math.max(0, b.height);
  const inter = intersectBounds(a, b);
  const interArea = inter ? inter.width * inter.height : 0;
  const unionArea = areaA + areaB - interArea;
  if (unionArea <= 0) return 0;
  return interArea / unionArea;
}

/**
 * Exact analytical 2D Boolean evaluation for axis-aligned vector primitives.
 */
export function evaluateBooleanRectOp(
  a: RectBounds,
  b: RectBounds,
  operation: BooleanOpType,
): BooleanRectResult {
  const areaA = Math.max(0, a.width) * Math.max(0, a.height);
  const areaB = Math.max(0, b.width) * Math.max(0, b.height);
  const inter = intersectBounds(a, b);
  const intersectionArea = inter ? inter.width * inter.height : 0;
  const disjoint = inter === null;

  let resultArea = 0;
  let boundingBox: RectBounds | null = null;

  switch (operation) {
    case 'union':
      resultArea = areaA + areaB - intersectionArea;
      boundingBox = unionBounds(a, b);
      break;
    case 'subtract':
      resultArea = Math.max(0, areaA - intersectionArea);
      boundingBox = resultArea > 0 ? { ...a } : null;
      break;
    case 'intersect':
      resultArea = intersectionArea;
      boundingBox = inter;
      break;
    case 'exclude':
      resultArea = Math.max(0, areaA + areaB - 2 * intersectionArea);
      boundingBox = resultArea > 0 ? unionBounds(a, b) : null;
      break;
  }

  return {
    operation,
    areaA,
    areaB,
    intersectionArea,
    resultArea,
    boundingBox,
    disjoint,
  };
}
