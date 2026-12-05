/**
 * Wave 11 Perceptual Color Science Engine:
 *   - WCAG 2.2 Relative Luminance & Contrast Ratio
 *   - APCA W3 (0.0.98G-4g) Perceptual Lightness Contrast (Lc)
 *   - OKLCH <-> OKLab <-> Linear sRGB <-> sRGB with Lightness/Hue-Preserving Gamut Clipping
 *
 * Exact mathematical parity with AtelierCanvas.Domain.Services.ColorScienceEngine (.NET 10).
 */

import { computeContrastRatio, parseHexColor, relativeLuminance } from './wcag';

export interface OklchColor {
  l: number; // Lightness [0, 1]
  c: number; // Chroma [0, ~0.4]
  h: number; // Hue in degrees [0, 360)
}

export interface OklchGamutResult {
  requested: OklchColor;
  clipped: OklchColor;
  wasOutOfGamut: boolean;
  srgb: { r: number; g: number; b: number };
  hex: string;
}

export interface ApcaContrastResult {
  lc: number;
  absLc: number;
  polarity: 'dark-on-light' | 'light-on-dark' | 'equal';
  passesBodyText: boolean; // |Lc| >= 60
  passesHeadline: boolean; // |Lc| >= 45
  passesFluentUi: boolean; // |Lc| >= 75
  wcagRatio: number;
  wcagGrade: 'AAA' | 'AA' | 'AA-Large' | 'FAIL';
}

export interface StudioOklchSwatch {
  id: string;
  tokenName: string;
  role: string;
  l: number;
  c: number;
  h: number;
  hex: string;
  apcaOnLight: number;
  apcaOnDark: number;
  inSrgbGamut: boolean;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

function srgbToLinear(u: number): number {
  return u <= 0.04045 ? u / 12.92 : Math.pow((u + 0.055) / 1.055, 2.4);
}

function linearToSrgb(u: number): number {
  const clamped = clamp01(u);
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function oklchToLinearSrgbRaw(l: number, c: number, hDeg: number): [number, number, number] {
  const hRad = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const r = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const bl = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  return [r, g, bl];
}

function isLinearRgbInGamut(rgb: [number, number, number]): boolean {
  const eps = 1e-6;
  return (
    rgb[0] >= -eps &&
    rgb[0] <= 1 + eps &&
    rgb[1] >= -eps &&
    rgb[1] <= 1 + eps &&
    rgb[2] >= -eps &&
    rgb[2] <= 1 + eps
  );
}

export function rgb255ToHex(r: number, g: number, b: number): string {
  const rr = Math.min(255, Math.max(0, Math.round(r)));
  const gg = Math.min(255, Math.max(0, Math.round(g)));
  const bb = Math.min(255, Math.max(0, Math.round(b)));
  return `#${rr.toString(16).padStart(2, '0')}${gg.toString(16).padStart(2, '0')}${bb.toString(16).padStart(2, '0')}`.toUpperCase();
}

/**
 * Converts OKLCH(L, C, H) into sRGB with exact binary-search chroma gamut clipping
 * that strictly preserves perceptual Lightness (L) and Hue (H).
 */
export function oklchToSrgbGamutClipped(l: number, c: number, hDeg: number): OklchGamutResult {
  const safeL = clamp01(l);
  const safeC = Math.max(0, Number.isFinite(c) ? c : 0);
  const safeH = ((Number.isFinite(hDeg) ? hDeg : 0) % 360 + 360) % 360;

  let clippedC = safeC;
  let lin = oklchToLinearSrgbRaw(safeL, safeC, safeH);
  const wasOutOfGamut = !isLinearRgbInGamut(lin);

  if (wasOutOfGamut) {
    if (safeL <= 0 || safeL >= 1) {
      clippedC = 0;
      lin = [safeL, safeL, safeL];
    } else {
      let lo = 0;
      let hi = safeC;
      for (let i = 0; i < 32; i += 1) {
        const mid = 0.5 * (lo + hi);
        const test = oklchToLinearSrgbRaw(safeL, mid, safeH);
        if (isLinearRgbInGamut(test)) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      clippedC = lo;
      lin = oklchToLinearSrgbRaw(safeL, clippedC, safeH);
    }
  }

  const r = Math.round(linearToSrgb(lin[0]) * 255);
  const g = Math.round(linearToSrgb(lin[1]) * 255);
  const b = Math.round(linearToSrgb(lin[2]) * 255);

  return {
    requested: { l: safeL, c: safeC, h: safeH },
    clipped: { l: safeL, c: clippedC, h: safeH },
    wasOutOfGamut,
    srgb: { r, g, b },
    hex: rgb255ToHex(r, g, b),
  };
}

/**
 * Converts a hex sRGB color into OKLCH (L in [0,1], C >= 0, H in [0,360)).
 */
export function hexToOklch(hex: string): OklchColor {
  const rgb = parseHexColor(hex);
  if (!rgb) return { l: 0, c: 0, h: 0 };

  const r = srgbToLinear(rgb.r / 255);
  const g = srgbToLinear(rgb.g / 255);
  const b = srgbToLinear(rgb.b / 255);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const A = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const C = Math.hypot(A, B);
  let H = C < 1e-7 ? 0 : (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;

  return { l: L, c: C, h: H };
}

/**
 * APCA W3 0.0.98G-4g Perceptual Lightness Contrast (Lc in [-108, +106]).
 * Positive Lc = dark text on light background; negative Lc = light text on dark background.
 */
export function computeApcaLc(textHex: string, backgroundHex: string): number {
  const txt = parseHexColor(textHex);
  const bg = parseHexColor(backgroundHex);
  if (!txt || !bg) return 0;

  const sRco = 0.2126729;
  const sGco = 0.7151522;
  const sBco = 0.072175;
  const mainTRC = 2.4;

  let yTxt =
    sRco * Math.pow(txt.r / 255, mainTRC) +
    sGco * Math.pow(txt.g / 255, mainTRC) +
    sBco * Math.pow(txt.b / 255, mainTRC);

  let yBg =
    sRco * Math.pow(bg.r / 255, mainTRC) +
    sGco * Math.pow(bg.g / 255, mainTRC) +
    sBco * Math.pow(bg.b / 255, mainTRC);

  // Soft black clamp
  const blkThrs = 0.022;
  const blkClmp = 1.414;
  if (yTxt < blkThrs) yTxt += Math.pow(blkThrs - yTxt, blkClmp);
  if (yBg < blkThrs) yBg += Math.pow(blkThrs - yBg, blkClmp);

  if (Math.abs(yBg - yTxt) < 0.0005) {
    return 0;
  }

  let sapc = 0;
  let outputContrast = 0;

  if (yBg > yTxt) {
    // Dark text on light background (BoW -> positive Lc)
    sapc = (Math.pow(yBg, 0.56) - Math.pow(yTxt, 0.57)) * 1.14;
    outputContrast = sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
  } else {
    // Light text on dark background (WoB -> negative Lc)
    sapc = (Math.pow(yBg, 0.65) - Math.pow(yTxt, 0.62)) * 1.14;
    outputContrast = sapc > -0.1 ? 0 : (sapc + 0.027) * 100;
  }

  return Math.round(outputContrast * 100) / 100;
}

export function evaluatePerceptualContrast(
  textHex: string,
  backgroundHex: string,
): ApcaContrastResult {
  const lc = computeApcaLc(textHex, backgroundHex);
  const absLc = Math.round(Math.abs(lc) * 100) / 100;
  const wcagRatio = computeContrastRatio(textHex, backgroundHex);
  const wcagGrade: ApcaContrastResult['wcagGrade'] =
    wcagRatio >= 7.0
      ? 'AAA'
      : wcagRatio >= 4.5
        ? 'AA'
        : wcagRatio >= 3.0
          ? 'AA-Large'
          : 'FAIL';

  return {
    lc,
    absLc,
    polarity: lc > 0 ? 'dark-on-light' : lc < 0 ? 'light-on-dark' : 'equal',
    passesBodyText: absLc >= 60,
    passesHeadline: absLc >= 45,
    passesFluentUi: absLc >= 75,
    wcagRatio,
    wcagGrade,
  };
}

export function buildStudioOklchSwatches(): StudioOklchSwatch[] {
  const defs: Array<{ id: string; tokenName: string; role: string; l: number; c: number; h: number }> = [
    { id: 'indigo-core', tokenName: '--accent-indigo', role: 'Primary Action', l: 0.52, c: 0.23, h: 274 },
    { id: 'cyan-signal', tokenName: '--accent-cyan', role: 'GPU Signal', l: 0.64, c: 0.14, h: 208 },
    { id: 'coral-guide', tokenName: '--guide-coral', role: 'Smart Redline', l: 0.60, c: 0.22, h: 16 },
    { id: 'emerald-sync', tokenName: '--crdt-emerald', role: 'CRDT Sync', l: 0.62, c: 0.16, h: 162 },
    { id: 'obsidian-ink', tokenName: '--ink-obsidian', role: 'Primary Ink', l: 0.19, c: 0.03, h: 262 },
    { id: 'porcelain-stage', tokenName: '--stage-daylight', role: 'Daylight Paper', l: 0.96, c: 0.008, h: 255 },
  ];

  return defs.map((d) => {
    const mapped = oklchToSrgbGamutClipped(d.l, d.c, d.h);
    return {
      id: d.id,
      tokenName: d.tokenName,
      role: d.role,
      l: Math.round(mapped.clipped.l * 1000) / 1000,
      c: Math.round(mapped.clipped.c * 1000) / 1000,
      h: Math.round(mapped.clipped.h * 10) / 10,
      hex: mapped.hex,
      apcaOnLight: computeApcaLc(mapped.hex, '#F4F6FA'),
      apcaOnDark: computeApcaLc(mapped.hex, '#0A0B10'),
      inSrgbGamut: !mapped.wasOutOfGamut,
    };
  });
}

export { relativeLuminance, computeContrastRatio };
