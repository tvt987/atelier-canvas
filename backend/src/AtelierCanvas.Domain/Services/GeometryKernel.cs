namespace AtelierCanvas.Domain.Services;

public readonly record struct Vec2(double X, double Y);

public readonly record struct CubicBezierSegment(Vec2 P0, Vec2 P1, Vec2 P2, Vec2 P3);

public readonly record struct RectBounds(double X, double Y, double Width, double Height);

public readonly record struct AffineMatrix2D(double A, double B, double C, double D, double Tx, double Ty);

public sealed record BezierSplitResult(CubicBezierSegment Left, CubicBezierSegment Right, Vec2 Point);

public sealed record BooleanRectResult(
    string Operation,
    double AreaA,
    double AreaB,
    double IntersectionArea,
    double ResultArea,
    RectBounds? BoundingBox,
    bool Disjoint
);

/// <summary>
/// Deterministic Vector Geometry & 2D Affine/Boolean Kernel.
/// Exact IEEE-754 parity with src/engines/geometryKernel.ts verified against tests/golden_vectors.json.
/// </summary>
public static class GeometryKernel
{
    private static readonly double[] Gl5Nodes =
    [
        -0.906179845938664,
        -0.5384693101056831,
        0.0,
        0.5384693101056831,
        0.906179845938664,
    ];

    private static readonly double[] Gl5Weights =
    [
        0.23692688505618908,
        0.47862867049936647,
        0.5688888888888889,
        0.47862867049936647,
        0.23692688505618908,
    ];

    private static double Lerp(double a, double b, double t) => a + (b - a) * t;

    private static Vec2 LerpVec2(Vec2 a, Vec2 b, double t) => new(Lerp(a.X, b.X, t), Lerp(a.Y, b.Y, t));

    public static Vec2 EvaluateCubicBezier(CubicBezierSegment seg, double t)
    {
        var q0 = LerpVec2(seg.P0, seg.P1, t);
        var q1 = LerpVec2(seg.P1, seg.P2, t);
        var q2 = LerpVec2(seg.P2, seg.P3, t);

        var r0 = LerpVec2(q0, q1, t);
        var r1 = LerpVec2(q1, q2, t);

        return LerpVec2(r0, r1, t);
    }

    public static BezierSplitResult SplitCubicBezier(CubicBezierSegment seg, double t)
    {
        var q0 = LerpVec2(seg.P0, seg.P1, t);
        var q1 = LerpVec2(seg.P1, seg.P2, t);
        var q2 = LerpVec2(seg.P2, seg.P3, t);

        var r0 = LerpVec2(q0, q1, t);
        var r1 = LerpVec2(q1, q2, t);

        var point = LerpVec2(r0, r1, t);

        return new BezierSplitResult(
            Left: new CubicBezierSegment(seg.P0, q0, r0, point),
            Right: new CubicBezierSegment(point, r1, q2, seg.P3),
            Point: point
        );
    }

    public static Vec2 CubicBezierDerivative(CubicBezierSegment seg, double t)
    {
        var u = 1.0 - t;
        var x = 3.0 * u * u * (seg.P1.X - seg.P0.X)
              + 6.0 * u * t * (seg.P2.X - seg.P1.X)
              + 3.0 * t * t * (seg.P3.X - seg.P2.X);
        var y = 3.0 * u * u * (seg.P1.Y - seg.P0.Y)
              + 6.0 * u * t * (seg.P2.Y - seg.P1.Y)
              + 3.0 * t * t * (seg.P3.Y - seg.P2.Y);
        return new Vec2(x, y);
    }

    public static Vec2 CubicBezierUnitTangent(CubicBezierSegment seg, double t)
    {
        var d = CubicBezierDerivative(seg, t);
        var len = Math.Sqrt(d.X * d.X + d.Y * d.Y);
        if (len <= 1e-12) return new Vec2(1.0, 0.0);
        return new Vec2(d.X / len, d.Y / len);
    }

    public static double CubicBezierArcLength(CubicBezierSegment seg, int subIntervals = 16, double tEnd = 1.0)
    {
        var clampedEnd = Math.Clamp(tEnd, 0.0, 1.0);
        if (clampedEnd <= 0.0) return 0.0;
        var n = Math.Max(1, subIntervals);
        var step = clampedEnd / n;
        var total = 0.0;

        for (var i = 0; i < n; i++)
        {
            var a = i * step;
            var b = a + step;
            var half = 0.5 * (b - a);
            var mid = 0.5 * (a + b);

            var subSum = 0.0;
            for (var k = 0; k < Gl5Nodes.Length; k++)
            {
                var t = mid + half * Gl5Nodes[k];
                var d = CubicBezierDerivative(seg, t);
                subSum += Gl5Weights[k] * Math.Sqrt(d.X * d.X + d.Y * d.Y);
            }
            total += half * subSum;
        }

        return total;
    }

    public static AffineMatrix2D BuildAffineMatrix(
        double tx,
        double ty,
        double rotationDeg,
        double scaleX = 1.0,
        double scaleY = 1.0)
    {
        var rad = rotationDeg * Math.PI / 180.0;
        var cos = Math.Cos(rad);
        var sin = Math.Sin(rad);
        return new AffineMatrix2D(cos * scaleX, sin * scaleX, -sin * scaleY, cos * scaleY, tx, ty);
    }

    public static AffineMatrix2D ComposeAffine(AffineMatrix2D m1, AffineMatrix2D m2) =>
        new(
            A: m1.A * m2.A + m1.C * m2.B,
            B: m1.B * m2.A + m1.D * m2.B,
            C: m1.A * m2.C + m1.C * m2.D,
            D: m1.B * m2.C + m1.D * m2.D,
            Tx: m1.A * m2.Tx + m1.C * m2.Ty + m1.Tx,
            Ty: m1.B * m2.Tx + m1.D * m2.Ty + m1.Ty
        );

    public static AffineMatrix2D? InvertAffine(AffineMatrix2D m)
    {
        var det = m.A * m.D - m.B * m.C;
        if (Math.Abs(det) < 1e-12) return null;
        var invDet = 1.0 / det;
        return new AffineMatrix2D(
            A: m.D * invDet,
            B: -m.B * invDet,
            C: -m.C * invDet,
            D: m.A * invDet,
            Tx: (m.C * m.Ty - m.D * m.Tx) * invDet,
            Ty: (m.B * m.Tx - m.A * m.Ty) * invDet
        );
    }

    public static Vec2 ApplyAffinePoint(AffineMatrix2D m, Vec2 pt) =>
        new(m.A * pt.X + m.C * pt.Y + m.Tx, m.B * pt.X + m.D * pt.Y + m.Ty);

    public static RectBounds TransformBounds(RectBounds bounds, AffineMatrix2D m)
    {
        ReadOnlySpan<Vec2> corners =
        [
            ApplyAffinePoint(m, new Vec2(bounds.X, bounds.Y)),
            ApplyAffinePoint(m, new Vec2(bounds.X + bounds.Width, bounds.Y)),
            ApplyAffinePoint(m, new Vec2(bounds.X, bounds.Y + bounds.Height)),
            ApplyAffinePoint(m, new Vec2(bounds.X + bounds.Width, bounds.Y + bounds.Height)),
        ];

        var minX = double.PositiveInfinity;
        var minY = double.PositiveInfinity;
        var maxX = double.NegativeInfinity;
        var maxY = double.NegativeInfinity;

        foreach (var pt in corners)
        {
            if (pt.X < minX) minX = pt.X;
            if (pt.Y < minY) minY = pt.Y;
            if (pt.X > maxX) maxX = pt.X;
            if (pt.Y > maxY) maxY = pt.Y;
        }

        return new RectBounds(minX, minY, Math.Max(0.0, maxX - minX), Math.Max(0.0, maxY - minY));
    }

    public static RectBounds? IntersectBounds(RectBounds a, RectBounds b)
    {
        var x0 = Math.Max(a.X, b.X);
        var y0 = Math.Max(a.Y, b.Y);
        var x1 = Math.Min(a.X + a.Width, b.X + b.Width);
        var y1 = Math.Min(a.Y + a.Height, b.Y + b.Height);
        if (x1 <= x0 || y1 <= y0) return null;
        return new RectBounds(x0, y0, x1 - x0, y1 - y0);
    }

    public static RectBounds UnionBounds(RectBounds a, RectBounds b)
    {
        var x0 = Math.Min(a.X, b.X);
        var y0 = Math.Min(a.Y, b.Y);
        var x1 = Math.Max(a.X + a.Width, b.X + b.Width);
        var y1 = Math.Max(a.Y + a.Height, b.Y + b.Height);
        return new RectBounds(x0, y0, x1 - x0, y1 - y0);
    }

    public static double ComputeBoundsIoU(RectBounds a, RectBounds b)
    {
        var areaA = Math.Max(0.0, a.Width) * Math.Max(0.0, a.Height);
        var areaB = Math.Max(0.0, b.Width) * Math.Max(0.0, b.Height);
        var inter = IntersectBounds(a, b);
        var interArea = inter.HasValue ? inter.Value.Width * inter.Value.Height : 0.0;
        var unionArea = areaA + areaB - interArea;
        return unionArea <= 0.0 ? 0.0 : interArea / unionArea;
    }

    public static BooleanRectResult EvaluateBooleanRectOp(RectBounds a, RectBounds b, string operation)
    {
        var op = operation.Trim().ToLowerInvariant();
        var areaA = Math.Max(0.0, a.Width) * Math.Max(0.0, a.Height);
        var areaB = Math.Max(0.0, b.Width) * Math.Max(0.0, b.Height);
        var inter = IntersectBounds(a, b);
        var interArea = inter.HasValue ? inter.Value.Width * inter.Value.Height : 0.0;
        var disjoint = !inter.HasValue;

        double resultArea;
        RectBounds? bbox;
        switch (op)
        {
            case "union":
                resultArea = areaA + areaB - interArea;
                bbox = UnionBounds(a, b);
                break;
            case "subtract":
                resultArea = Math.Max(0.0, areaA - interArea);
                bbox = resultArea > 0.0 ? a : null;
                break;
            case "intersect":
                resultArea = interArea;
                bbox = inter;
                break;
            case "exclude":
                resultArea = Math.Max(0.0, areaA + areaB - 2.0 * interArea);
                bbox = resultArea > 0.0 ? UnionBounds(a, b) : null;
                break;
            default:
                throw new ArgumentException($"Unsupported Boolean operation '{operation}'.", nameof(operation));
        }

        return new BooleanRectResult(op, areaA, areaB, interArea, resultArea, bbox, disjoint);
    }
}
