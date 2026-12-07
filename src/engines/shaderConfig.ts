/**
 * Lightweight Shader Studio Config, Presets & Palette Metadata.
 * Split from shaderStudioEngine.ts so the T=0 WebGL2 stage never eagerly bundles
 * legacy GLSL fragment strings, WCAG contrast repairers, or shader codegen exporters.
 */

export type ShaderPresetId =
  | 'mesh-warp'
  | 'liquid-iridescence'
  | 'kinetic-dot-orbit'
  | 'liquid-glass-refract';

export type ShaderPaletteId =
  | 'obsidian-electric'
  | 'swiss-vermilion'
  | 'kyoto-jade'
  | 'iridescent-pearl';

export interface ShaderPalettePreset {
  id: ShaderPaletteId;
  name: string;
  shortName: string;
  colors: [string, string, string, string];
  accentHex: string;
}

export interface ShaderPresetMeta {
  id: ShaderPresetId;
  name: string;
  shortName: string;
  tagline: string;
  defaultWarp: number;
  defaultSpeed: number;
  defaultGrain: number;
  defaultScale: number;
}

export interface ShaderStudioConfig {
  enabled: boolean;
  preset: ShaderPresetId;
  paletteId: ShaderPaletteId;
  colors: [string, string, string, string];
  speed: number;
  warp: number;
  grain: number;
  scale: number;
  intensity: number;
}

export const SHADER_PRESETS: ShaderPresetMeta[] = [
  {
    id: 'mesh-warp',
    name: 'Mesh Gradient Warp',
    shortName: 'Mesh Warp',
    tagline: 'Organic 4-color domain-warped simplex fluid field',
    defaultWarp: 1.15,
    defaultSpeed: 1.0,
    defaultGrain: 0.05,
    defaultScale: 1.2,
  },
  {
    id: 'liquid-iridescence',
    name: 'Liquid Thin-Film Iridescence',
    shortName: 'Iridescence',
    tagline: 'Pearlescent chrome interference waves reacting to pointer velocity',
    defaultWarp: 1.35,
    defaultSpeed: 1.1,
    defaultGrain: 0.04,
    defaultScale: 1.45,
  },
  {
    id: 'kinetic-dot-orbit',
    name: 'Kinetic Dot-Orbit',
    shortName: 'Dot-Orbit',
    tagline: 'Swiss geometric rotating halftone orbital interference matrix',
    defaultWarp: 0.95,
    defaultSpeed: 1.05,
    defaultGrain: 0.03,
    defaultScale: 1.35,
  },
  {
    id: 'liquid-glass-refract',
    name: 'Liquid Glass Refract',
    shortName: 'Liquid Glass',
    tagline: 'Caustic frosted glass RGB dispersion & specular Fresnel lens',
    defaultWarp: 1.25,
    defaultSpeed: 0.9,
    defaultGrain: 0.05,
    defaultScale: 1.25,
  },
];

export const SHADER_PALETTES: ShaderPalettePreset[] = [
  {
    id: 'obsidian-electric',
    name: 'Obsidian Electric',
    shortName: 'Obsidian',
    colors: ['#0A0D1E', '#4F46E5', '#06B6D4', '#A855F7'],
    accentHex: '#06B6D4',
  },
  {
    id: 'swiss-vermilion',
    name: 'Swiss Vermilion',
    shortName: 'Vermilion',
    colors: ['#16090D', '#E11D48', '#F97316', '#FDE047'],
    accentHex: '#F43F5E',
  },
  {
    id: 'kyoto-jade',
    name: 'Kyoto Jade',
    shortName: 'Kyoto Jade',
    colors: ['#061517', '#0D9488', '#34D399', '#38BDF8'],
    accentHex: '#34D399',
  },
  {
    id: 'iridescent-pearl',
    name: 'Iridescent Pearl',
    shortName: 'Pearl',
    colors: ['#17132B', '#EC4899', '#38BDF8', '#E0F2FE'],
    accentHex: '#EC4899',
  },
];

export const DEFAULT_SHADER_CONFIG: ShaderStudioConfig = {
  enabled: true,
  preset: 'mesh-warp',
  paletteId: 'obsidian-electric',
  colors: ['#0A0D1E', '#4F46E5', '#06B6D4', '#A855F7'],
  speed: 1.0,
  warp: 1.15,
  grain: 0.05,
  scale: 1.2,
  intensity: 0.92,
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function normalizeHexColor(hex: string, fallback: string): string {
  const trimmed = hex.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function hexToVec3(hex: string): [number, number, number] {
  const safe = normalizeHexColor(hex, '#6366F1');
  const r = parseInt(safe.slice(1, 3), 16) / 255;
  const g = parseInt(safe.slice(3, 5), 16) / 255;
  const b = parseInt(safe.slice(5, 7), 16) / 255;
  return [
    Math.round(r * 10000) / 10000,
    Math.round(g * 10000) / 10000,
    Math.round(b * 10000) / 10000,
  ];
}

export function getShaderPaletteById(id: ShaderPaletteId): ShaderPalettePreset {
  return SHADER_PALETTES.find((p) => p.id === id) ?? SHADER_PALETTES[0];
}

export function getShaderPresetById(id: ShaderPresetId): ShaderPresetMeta {
  return SHADER_PRESETS.find((p) => p.id === id) ?? SHADER_PRESETS[0];
}

export function sanitizeShaderConfig(
  partial: Partial<ShaderStudioConfig>,
): ShaderStudioConfig {
  const palette = getShaderPaletteById(
    partial.paletteId ?? DEFAULT_SHADER_CONFIG.paletteId,
  );
  const presetMeta = getShaderPresetById(
    partial.preset ?? DEFAULT_SHADER_CONFIG.preset,
  );
  const rawColors = partial.colors ?? palette.colors;
  const colors: [string, string, string, string] = [
    normalizeHexColor(rawColors[0] ?? palette.colors[0], palette.colors[0]),
    normalizeHexColor(rawColors[1] ?? palette.colors[1], palette.colors[1]),
    normalizeHexColor(rawColors[2] ?? palette.colors[2], palette.colors[2]),
    normalizeHexColor(rawColors[3] ?? palette.colors[3], palette.colors[3]),
  ];

  return {
    enabled: partial.enabled ?? DEFAULT_SHADER_CONFIG.enabled,
    preset: presetMeta.id,
    paletteId: palette.id,
    colors,
    speed: Math.round(clampNumber(partial.speed ?? DEFAULT_SHADER_CONFIG.speed, 0.1, 3.0) * 100) / 100,
    warp: Math.round(clampNumber(partial.warp ?? DEFAULT_SHADER_CONFIG.warp, 0.0, 2.0) * 100) / 100,
    grain: Math.round(clampNumber(partial.grain ?? DEFAULT_SHADER_CONFIG.grain, 0.0, 0.35) * 1000) / 1000,
    scale: Math.round(clampNumber(partial.scale ?? DEFAULT_SHADER_CONFIG.scale, 0.5, 3.0) * 100) / 100,
    intensity: Math.round(clampNumber(partial.intensity ?? DEFAULT_SHADER_CONFIG.intensity, 0.15, 1.0) * 100) / 100,
  };
}
