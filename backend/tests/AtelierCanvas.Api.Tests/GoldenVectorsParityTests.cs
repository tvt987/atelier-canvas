using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AtelierCanvas.Domain.Services;
using Microsoft.AspNetCore.Mvc.Testing;

namespace AtelierCanvas.Api.Tests;

public sealed class GoldenVectorsParityTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly WebApplicationFactory<Program> _factory;
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);
    private static readonly JsonDocument GoldenDoc = LoadGoldenVectors();

    public GoldenVectorsParityTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory;
    }

    private static JsonDocument LoadGoldenVectors()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, "tests", "golden_vectors.json");
            if (File.Exists(candidate))
            {
                return JsonDocument.Parse(File.ReadAllText(candidate));
            }
            dir = dir.Parent;
        }
        throw new FileNotFoundException("Could not locate shared tests/golden_vectors.json from test output directory.");
    }

    private static Vec2 ReadVec2(JsonElement el) =>
        new(el.GetProperty("x").GetDouble(), el.GetProperty("y").GetDouble());

    private static RectBounds ReadRect(JsonElement el) =>
        new(
            el.GetProperty("x").GetDouble(),
            el.GetProperty("y").GetDouble(),
            el.GetProperty("width").GetDouble(),
            el.GetProperty("height").GetDouble()
        );

    [Fact]
    public void GoldenVectors_SchemaVersionIsWave11()
    {
        var root = GoldenDoc.RootElement;
        Assert.Equal("11.0.0", root.GetProperty("schemaVersion").GetString());
        Assert.Equal("atelier-canvas", root.GetProperty("project").GetString());
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    public void GoldenVectors_CubicBezierDeCasteljauAndArcLength_ExactParity(int index)
    {
        var vec = GoldenDoc.RootElement.GetProperty("bezierVectors")[index];
        var seg = new CubicBezierSegment(
            ReadVec2(vec.GetProperty("p0")),
            ReadVec2(vec.GetProperty("p1")),
            ReadVec2(vec.GetProperty("p2")),
            ReadVec2(vec.GetProperty("p3"))
        );

        foreach (var sample in vec.GetProperty("samples").EnumerateArray())
        {
            var t = sample.GetProperty("t").GetDouble();
            var pt = GeometryKernel.EvaluateCubicBezier(seg, t);
            Assert.Equal(sample.GetProperty("x").GetDouble(), pt.X, precision: 9);
            Assert.Equal(sample.GetProperty("y").GetDouble(), pt.Y, precision: 9);
        }

        var len = GeometryKernel.CubicBezierArcLength(seg, 16, 1.0);
        Assert.Equal(vec.GetProperty("arcLength").GetDouble(), len, precision: 8);

        if (vec.TryGetProperty("midpointTangent", out var tanEl))
        {
            var tan = GeometryKernel.CubicBezierUnitTangent(seg, 0.5);
            Assert.Equal(tanEl.GetProperty("x").GetDouble(), tan.X, precision: 8);
            Assert.Equal(tanEl.GetProperty("y").GetDouble(), tan.Y, precision: 8);
        }
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    public void GoldenVectors_CubicBezierSubdivisionSplit_PreservesExactArcLength(int index)
    {
        var vec = GoldenDoc.RootElement.GetProperty("bezierVectors")[index];
        var seg = new CubicBezierSegment(
            ReadVec2(vec.GetProperty("p0")),
            ReadVec2(vec.GetProperty("p1")),
            ReadVec2(vec.GetProperty("p2")),
            ReadVec2(vec.GetProperty("p3"))
        );

        var split = GeometryKernel.SplitCubicBezier(seg, 0.37);
        var total = GeometryKernel.CubicBezierArcLength(seg, 16, 1.0);
        var leftLen = GeometryKernel.CubicBezierArcLength(split.Left, 16, 1.0);
        var rightLen = GeometryKernel.CubicBezierArcLength(split.Right, 16, 1.0);

        Assert.Equal(total, leftLen + rightLen, precision: 8);
        Assert.Equal(split.Point.X, GeometryKernel.EvaluateCubicBezier(split.Left, 1.0).X, precision: 10);
        Assert.Equal(split.Point.Y, GeometryKernel.EvaluateCubicBezier(split.Right, 0.0).Y, precision: 10);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public void GoldenVectors_Affine2DCompositionInversionAndBounds_ExactParity(int index)
    {
        var vec = GoldenDoc.RootElement.GetProperty("affineVectors")[index];
        var m1El = vec.GetProperty("m1");
        var m2El = vec.GetProperty("m2");

        var m1 = GeometryKernel.BuildAffineMatrix(
            m1El.GetProperty("tx").GetDouble(),
            m1El.GetProperty("ty").GetDouble(),
            m1El.GetProperty("rotationDeg").GetDouble(),
            m1El.GetProperty("scaleX").GetDouble(),
            m1El.GetProperty("scaleY").GetDouble()
        );
        var m2 = GeometryKernel.BuildAffineMatrix(
            m2El.GetProperty("tx").GetDouble(),
            m2El.GetProperty("ty").GetDouble(),
            m2El.GetProperty("rotationDeg").GetDouble(),
            m2El.GetProperty("scaleX").GetDouble(),
            m2El.GetProperty("scaleY").GetDouble()
        );

        var composed = GeometryKernel.ComposeAffine(m1, m2);
        var testPt = ReadVec2(vec.GetProperty("testPoint"));
        var expectedPt = ReadVec2(vec.GetProperty("expectedTransformedPoint"));
        var transformed = GeometryKernel.ApplyAffinePoint(composed, testPt);

        Assert.Equal(expectedPt.X, transformed.X, precision: 8);
        Assert.Equal(expectedPt.Y, transformed.Y, precision: 8);

        var inv = GeometryKernel.InvertAffine(composed);
        Assert.NotNull(inv);
        var roundTrip = GeometryKernel.ApplyAffinePoint(inv!.Value, transformed);
        Assert.Equal(testPt.X, roundTrip.X, precision: 8);
        Assert.Equal(testPt.Y, roundTrip.Y, precision: 8);

        if (vec.TryGetProperty("sourceBounds", out var srcEl) &&
            vec.TryGetProperty("expectedBounds", out var expEl))
        {
            var tb = GeometryKernel.TransformBounds(ReadRect(srcEl), composed);
            var eb = ReadRect(expEl);
            Assert.Equal(eb.X, tb.X, precision: 8);
            Assert.Equal(eb.Y, tb.Y, precision: 8);
            Assert.Equal(eb.Width, tb.Width, precision: 8);
            Assert.Equal(eb.Height, tb.Height, precision: 8);
        }
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public void GoldenVectors_BooleanBoundsOperationsAndIoU_ExactParity(int index)
    {
        var vec = GoldenDoc.RootElement.GetProperty("booleanBoundsVectors")[index];
        var a = ReadRect(vec.GetProperty("a"));
        var b = ReadRect(vec.GetProperty("b"));

        var inter = GeometryKernel.IntersectBounds(a, b);
        var expectedInterEl = vec.GetProperty("expectedIntersection");
        if (expectedInterEl.ValueKind == JsonValueKind.Null)
        {
            Assert.Null(inter);
        }
        else
        {
            Assert.NotNull(inter);
            var exp = ReadRect(expectedInterEl);
            Assert.Equal(exp.X, inter!.Value.X, precision: 8);
            Assert.Equal(exp.Y, inter.Value.Y, precision: 8);
            Assert.Equal(exp.Width, inter.Value.Width, precision: 8);
            Assert.Equal(exp.Height, inter.Value.Height, precision: 8);
        }

        Assert.Equal(vec.GetProperty("expectedUnionArea").GetDouble(), GeometryKernel.EvaluateBooleanRectOp(a, b, "union").ResultArea, precision: 8);
        Assert.Equal(vec.GetProperty("expectedSubtractArea").GetDouble(), GeometryKernel.EvaluateBooleanRectOp(a, b, "subtract").ResultArea, precision: 8);
        Assert.Equal(vec.GetProperty("expectedIntersectArea").GetDouble(), GeometryKernel.EvaluateBooleanRectOp(a, b, "intersect").ResultArea, precision: 8);
        Assert.Equal(vec.GetProperty("expectedExcludeArea").GetDouble(), GeometryKernel.EvaluateBooleanRectOp(a, b, "exclude").ResultArea, precision: 8);
        Assert.Equal(vec.GetProperty("expectedIoU").GetDouble(), GeometryKernel.ComputeBoundsIoU(a, b), precision: 8);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    public void GoldenVectors_Wcag22AndApcaPerceptualContrast_ExactParity(int index)
    {
        var vec = GoldenDoc.RootElement.GetProperty("colorContrastVectors")[index];
        var fg = vec.GetProperty("textHex").GetString()!;
        var bg = vec.GetProperty("backgroundHex").GetString()!;

        var res = ColorScienceEngine.EvaluatePerceptualContrast(fg, bg);
        var wcag = WcagContrastAuditor.EvaluatePair("golden", "golden", fg, bg);

        Assert.Equal(vec.GetProperty("expectedWcagRatio").GetDouble(), res.WcagRatio, precision: 2);
        Assert.Equal(vec.GetProperty("expectedWcagGrade").GetString(), res.WcagGrade);
        Assert.Equal(vec.GetProperty("expectedApcaLc").GetDouble(), res.Lc, precision: 2);
        Assert.Equal(vec.GetProperty("expectedPassesAA").GetBoolean(), wcag.PassesAA);
        Assert.Equal(vec.GetProperty("expectedPassesAAA").GetBoolean(), wcag.PassesAAA);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    public void GoldenVectors_OklchToSrgbGamutClipping_ExactParity(int index)
    {
        var vec = GoldenDoc.RootElement.GetProperty("oklchGamutVectors")[index];
        var l = vec.GetProperty("l").GetDouble();
        var c = vec.GetProperty("c").GetDouble();
        var h = vec.GetProperty("h").GetDouble();

        var mapped = ColorScienceEngine.OklchToSrgbGamutClipped(l, c, h);
        Assert.Equal(vec.GetProperty("expectedOutOfGamut").GetBoolean(), mapped.WasOutOfGamut);
        Assert.Equal(vec.GetProperty("expectedClippedC").GetDouble(), mapped.Clipped.C, precision: 5);
        Assert.Equal(vec.GetProperty("expectedHex").GetString(), mapped.Hex);

        var roundTrip = ColorScienceEngine.HexToOklch(mapped.Hex);
        Assert.Equal(l, roundTrip.L, precision: 2);
    }

    [Fact]
    public void GoldenVectors_LamportClockTotalOrdering_ExactParity()
    {
        foreach (var item in GoldenDoc.RootElement.GetProperty("crdtVectors").GetProperty("lamportOrderCases").EnumerateArray())
        {
            var actual = CrdtConvergenceEngine.IsIncomingPatchNewer(
                item.GetProperty("inLamport").GetInt64(),
                item.GetProperty("inActor").GetString()!,
                item.GetProperty("curLamport").GetInt64(),
                item.GetProperty("curActor").GetString()!
            );
            Assert.Equal(item.GetProperty("expectedNewer").GetBoolean(), actual);
        }
    }

    [Fact]
    public void GoldenVectors_LwwElementSetCrdt_ConvergesIdenticallyAcrossPermutations()
    {
        var cfg = GoldenDoc.RootElement.GetProperty("crdtVectors").GetProperty("lwwSetConvergence");
        var bias = cfg.GetProperty("bias").GetString()!;
        var ops = cfg.GetProperty("operations").EnumerateArray().Select(op => new LwwElementOp(
            Kind: op.GetProperty("kind").GetString()!,
            ElementId: op.GetProperty("elementId").GetString()!,
            Value: op.TryGetProperty("value", out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null,
            Lamport: op.GetProperty("lamport").GetInt64(),
            ActorId: op.GetProperty("actorId").GetString()!
        )).ToList();

        var expectedIds = cfg.GetProperty("expectedActiveIds").EnumerateArray().Select(e => e.GetString()!).ToArray();
        var expectedHeroVal = cfg.GetProperty("expectedHeroCardValue").GetString()!;
        var expectedHeroActor = cfg.GetProperty("expectedHeroCardActor").GetString()!;
        var expectedMaxLamport = cfg.GetProperty("expectedMaxLamport").GetInt64();

        var forward = CrdtConvergenceEngine.ConvergeLwwElementSet(ops, bias);
        var reversed = CrdtConvergenceEngine.ConvergeLwwElementSet(ops.AsEnumerable().Reverse(), bias);
        var duplicated = CrdtConvergenceEngine.ConvergeLwwElementSet(ops.Concat(ops), bias);

        foreach (var result in new[] { forward, reversed, duplicated })
        {
            Assert.Equal(expectedIds, result.ActiveElements.Select(e => e.ElementId).ToArray());
            Assert.Equal(expectedMaxLamport, result.MaxLamport);
            var hero = result.ActiveElements.Single(e => e.ElementId == "node-hero-card");
            Assert.Equal(expectedHeroVal, hero.Value);
            Assert.Equal(expectedHeroActor, hero.ActorId);
        }
    }

    [Fact]
    public async Task GeometryEvaluateApi_ReturnsBezierArcLengthAndBooleanUnion()
    {
        using var client = _factory.CreateClient();
        var resp = await client.PostAsJsonAsync("/api/v1/geometry/evaluate", new
        {
            bezier = new
            {
                p0 = new { x = 0.0, y = 0.0 },
                p1 = new { x = 40.0, y = 120.0 },
                p2 = new { x = 160.0, y = 120.0 },
                p3 = new { x = 200.0, y = 0.0 }
            },
            t = 0.5,
            rectA = new { x = 40.0, y = 40.0, width = 160.0, height = 120.0 },
            rectB = new { x = 120.0, y = 80.0, width = 160.0, height = 120.0 },
            booleanOp = "subtract"
        });

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var json = await resp.Content.ReadFromJsonAsync<JsonElement>(JsonOpts);
        Assert.Equal(100.0, json.GetProperty("point").GetProperty("x").GetDouble(), precision: 6);
        Assert.Equal(287.62501009, json.GetProperty("arcLength").GetDouble(), precision: 5);
        Assert.Equal(12800.0, json.GetProperty("booleanResult").GetProperty("resultArea").GetDouble(), precision: 6);
    }

    [Fact]
    public async Task ColorApcaOklchApi_EvaluatesContrastAndClipsOutOfGamutOklch()
    {
        using var client = _factory.CreateClient();
        var resp = await client.PostAsJsonAsync("/api/v1/color/apca-oklch", new
        {
            textHex = "#0F172A",
            backgroundHex = "#F4F6FA",
            oklch = new { l = 0.72, c = 0.38, h = 145.0 }
        });

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var json = await resp.Content.ReadFromJsonAsync<JsonElement>(JsonOpts);
        Assert.Equal(99.12, json.GetProperty("contrast").GetProperty("lc").GetDouble(), precision: 2);
        Assert.True(json.GetProperty("gamut").GetProperty("wasOutOfGamut").GetBoolean());
        Assert.Equal("#00C737", json.GetProperty("gamut").GetProperty("hex").GetString());
    }

    [Fact]
    public async Task CrdtConvergeApi_ResolvesOutOfOrderOperationsDeterministically()
    {
        using var client = _factory.CreateClient();
        var resp = await client.PostAsJsonAsync("/api/v1/crdt/converge", new
        {
            bias = "add",
            operations = new object[]
            {
                new { kind = "remove", elementId = "node-1", lamport = 2, actorId = "peer-b" },
                new { kind = "add", elementId = "node-1", value = "Recovered Layer", lamport = 3, actorId = "peer-a" },
                new { kind = "add", elementId = "node-1", value = "Initial Layer", lamport = 1, actorId = "peer-a" }
            }
        });

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var json = await resp.Content.ReadFromJsonAsync<JsonElement>(JsonOpts);
        Assert.Equal(3, json.GetProperty("maxLamport").GetInt64());
        Assert.Equal(1, json.GetProperty("activeElements").GetArrayLength());
        Assert.Equal("Recovered Layer", json.GetProperty("activeElements")[0].GetProperty("value").GetString());
    }
}
