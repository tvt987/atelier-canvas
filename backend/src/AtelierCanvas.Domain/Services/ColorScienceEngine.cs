namespace AtelierCanvas.Domain.Services;

public readonly record struct OklchColor(double L, double C, double H);

public sealed record OklchGamutResult(
    OklchColor Requested,
    OklchColor Clipped,
    bool WasOutOfGamut,
    int R,
    int G,
    int B,
    string Hex
);

public sealed record ApcaContrastResult(
    double Lc,
    double AbsLc,
    string Polarity,
    bool PassesBodyText,
    bool PassesHeadline,
    bool PassesFluentUi,
    double WcagRatio,
    string WcagGrade
);

/// <summary>
/// Perceptual Color Science Engine: APCA W3 (0.0.98G-4g) + OKLCH sRGB gamut clipping.
/// Exact mathematical parity with src/engines/colorScience.ts.
/// </summary>
public static class ColorScienceEngine
{
    private static double Clamp01(double v) => double.IsFinite(v) ? Math.Clamp(v, 0.0, 1.0) : 0.0;

    private static double SrgbToLinear(double u) =>
        u <= 0.04045 ? u / 12.92 : Math.Pow((u + 0.055) / 1.055, 2.4);

    private static double LinearToSrgb(double u)
    {
        var clamped = Clamp01(u);
        return clamped <= 0.0031308
            ? 12.92 * clamped
            : 1.055 * Math.Pow(clamped, 1.0 / 2.4) - 0.055;
    }

    private static (double R, double G, double B) OklchToLinearSrgbRaw(double l, double c, double hDeg)
    {
        var hRad = hDeg * Math.PI / 180.0;
        var a = c * Math.Cos(hRad);
        var b = c * Math.Sin(hRad);

        var l_ = l + 0.3963377774 * a + 0.2158037573 * b;
        var m_ = l - 0.1055613458 * a - 0.0638541728 * b;
        var s_ = l - 0.0894841775 * a - 1.291485548 * b;

        var l3 = l_ * l_ * l_;
        var m3 = m_ * m_ * m_;
        var s3 = s_ * s_ * s_;

        var r = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
        var g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
        var bl = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

        return (r, g, bl);
    }

    private static bool IsLinearRgbInGamut((double R, double G, double B) rgb)
    {
        const double eps = 1e-6;
        return rgb.R >= -eps && rgb.R <= 1.0 + eps
            && rgb.G >= -eps && rgb.G <= 1.0 + eps
            && rgb.B >= -eps && rgb.B <= 1.0 + eps;
    }

    public static OklchGamutResult OklchToSrgbGamutClipped(double l, double c, double hDeg)
    {
        var safeL = Clamp01(l);
        var safeC = double.IsFinite(c) ? Math.Max(0.0, c) : 0.0;
        var safeH = double.IsFinite(hDeg) ? ((hDeg % 360.0) + 360.0) % 360.0 : 0.0;

        var clippedC = safeC;
        var lin = OklchToLinearSrgbRaw(safeL, safeC, safeH);
        var wasOutOfGamut = !IsLinearRgbInGamut(lin);

        if (wasOutOfGamut)
        {
            if (safeL <= 0.0 || safeL >= 1.0)
            {
                clippedC = 0.0;
                lin = (safeL, safeL, safeL);
            }
            else
            {
                var lo = 0.0;
                var hi = safeC;
                for (var i = 0; i < 32; i++)
                {
                    var mid = 0.5 * (lo + hi);
                    var test = OklchToLinearSrgbRaw(safeL, mid, safeH);
                    if (IsLinearRgbInGamut(test))
                    {
                        lo = mid;
                    }
                    else
                    {
                        hi = mid;
                    }
                }
                clippedC = lo;
                lin = OklchToLinearSrgbRaw(safeL, clippedC, safeH);
            }
        }

        var r = (int)Math.Round(LinearToSrgb(lin.R) * 255.0, MidpointRounding.AwayFromZero);
        var g = (int)Math.Round(LinearToSrgb(lin.G) * 255.0, MidpointRounding.AwayFromZero);
        var b = (int)Math.Round(LinearToSrgb(lin.B) * 255.0, MidpointRounding.AwayFromZero);
        r = Math.Clamp(r, 0, 255);
        g = Math.Clamp(g, 0, 255);
        b = Math.Clamp(b, 0, 255);

        return new OklchGamutResult(
            Requested: new OklchColor(safeL, safeC, safeH),
            Clipped: new OklchColor(safeL, clippedC, safeH),
            WasOutOfGamut: wasOutOfGamut,
            R: r,
            G: g,
            B: b,
            Hex: $"#{r:X2}{g:X2}{b:X2}"
        );
    }

    public static OklchColor HexToOklch(string hex)
    {
        if (!WcagContrastAuditor.TryParseHexRgb(hex, out var rgb))
        {
            return new OklchColor(0.0, 0.0, 0.0);
        }

        var r = SrgbToLinear(rgb.R / 255.0);
        var g = SrgbToLinear(rgb.G / 255.0);
        var b = SrgbToLinear(rgb.B / 255.0);

        var l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
        var m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
        var s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

        var l_ = Math.Cbrt(l);
        var m_ = Math.Cbrt(m);
        var s_ = Math.Cbrt(s);

        var L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
        var A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
        var B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

        var C = Math.Sqrt(A * A + B * B);
        var H = C < 1e-7 ? 0.0 : Math.Atan2(B, A) * 180.0 / Math.PI;
        if (H < 0.0) H += 360.0;

        return new OklchColor(L, C, H);
    }

    public static double ComputeApcaLc(string textHex, string backgroundHex)
    {
        if (!WcagContrastAuditor.TryParseHexRgb(textHex, out var txt) ||
            !WcagContrastAuditor.TryParseHexRgb(backgroundHex, out var bg))
        {
            return 0.0;
        }

        const double sRco = 0.2126729;
        const double sGco = 0.7151522;
        const double sBco = 0.072175;
        const double mainTrc = 2.4;

        var yTxt = sRco * Math.Pow(txt.R / 255.0, mainTrc)
                 + sGco * Math.Pow(txt.G / 255.0, mainTrc)
                 + sBco * Math.Pow(txt.B / 255.0, mainTrc);

        var yBg = sRco * Math.Pow(bg.R / 255.0, mainTrc)
                + sGco * Math.Pow(bg.G / 255.0, mainTrc)
                + sBco * Math.Pow(bg.B / 255.0, mainTrc);

        const double blkThrs = 0.022;
        const double blkClmp = 1.414;
        if (yTxt < blkThrs) yTxt += Math.Pow(blkThrs - yTxt, blkClmp);
        if (yBg < blkThrs) yBg += Math.Pow(blkThrs - yBg, blkClmp);

        if (Math.Abs(yBg - yTxt) < 0.0005) return 0.0;

        double outputContrast;
        if (yBg > yTxt)
        {
            var sapc = (Math.Pow(yBg, 0.56) - Math.Pow(yTxt, 0.57)) * 1.14;
            outputContrast = sapc < 0.1 ? 0.0 : (sapc - 0.027) * 100.0;
        }
        else
        {
            var sapc = (Math.Pow(yBg, 0.65) - Math.Pow(yTxt, 0.62)) * 1.14;
            outputContrast = sapc > -0.1 ? 0.0 : (sapc + 0.027) * 100.0;
        }

        return Math.Round(outputContrast, 2, MidpointRounding.AwayFromZero);
    }

    public static ApcaContrastResult EvaluatePerceptualContrast(string textHex, string backgroundHex)
    {
        var lc = ComputeApcaLc(textHex, backgroundHex);
        var absLc = Math.Round(Math.Abs(lc), 2, MidpointRounding.AwayFromZero);
        var wcagRatio = WcagContrastAuditor.ComputeContrastRatio(textHex, backgroundHex);
        var grade = wcagRatio >= 7.0 ? "AAA"
            : wcagRatio >= 4.5 ? "AA"
            : wcagRatio >= 3.0 ? "AA-Large"
            : "FAIL";
        var polarity = lc > 0 ? "dark-on-light" : lc < 0 ? "light-on-dark" : "equal";

        return new ApcaContrastResult(
            Lc: lc,
            AbsLc: absLc,
            Polarity: polarity,
            PassesBodyText: absLc >= 60.0,
            PassesHeadline: absLc >= 45.0,
            PassesFluentUi: absLc >= 75.0,
            WcagRatio: wcagRatio,
            WcagGrade: grade
        );
    }
}
