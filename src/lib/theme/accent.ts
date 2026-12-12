import type { AccentName } from "@/lib/db-types";

/**
 * §11 accent engine (§2, Layer 2). One base color produces the accent token set
 * using HSL math, so the accent setting reaches the whole app at runtime.
 *
 * v5: every preset is one solid tone. There is no second hue and no glow, so an
 * accent is a colour a lifter picked, not a gradient. The tones are muted on
 * purpose: they mark the set in front of you and a PR, and they never compete
 * with the numbers.
 */

/** Base hex per accent preset. The default "orange" is the oxide plate. */
export const ACCENT_BASES: Record<AccentName, string> = {
  indigo: "#3f6690",
  violet: "#6a5b93",
  emerald: "#2f7d5c",
  teal: "#2b757a",
  amber: "#a8792c",
  orange: "#b4462a",
  rose: "#a5434f",
  sky: "#3a7591",
};

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function hexToRgb(hex: string): Rgb {
  const raw = hex.replace("#", "");
  const value =
    raw.length === 3
      ? raw
          .split("")
          .map((c) => c + c)
          .join("")
      : raw;
  const n = Number.parseInt(value, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex({ r, g, b }: Rgb): string {
  const to = (v: number) => Math.round(v).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: l * 100 };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

function hslToRgb({ h, s, l }: Hsl): Rgb {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

function relativeLuminance({ r, g, b }: Rgb): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: number, b: number): number {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface AccentTokens {
  accent: string;
  accentStrong: string;
  accentSoft: string;
  onAccent: string;
}

/**
 * Derive the accent set from one base color. `--accent-strong` darkens ~12% and
 * is the accent as ink on a light surface; `--on-accent` picks white or
 * near-black for WCAG AA contrast on a filled accent.
 */
export function deriveAccentTokens(baseHex: string): AccentTokens {
  const rgb = hexToRgb(baseHex);
  const hsl = rgbToHsl(rgb);

  const accentStrong = hslToRgb({
    h: hsl.h,
    s: hsl.s,
    l: clamp(hsl.l - 12, 0, 100),
  });

  const lum = relativeLuminance(rgb);
  const onAccent = contrastRatio(1, lum) >= contrastRatio(lum, 0) ? "#ffffff" : "#0b1220";

  const soft = (alpha: number) =>
    `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${alpha})`;

  return {
    accent: rgbToHex(rgb),
    accentStrong: rgbToHex(accentStrong),
    accentSoft: soft(0.14),
    onAccent,
  };
}

/** The derived tokens as CSS custom-property values, ready to set on `<html>`. */
export function accentCssVariables(accent: AccentName): Record<string, string> {
  const tokens = deriveAccentTokens(ACCENT_BASES[accent]);
  return {
    "--accent": tokens.accent,
    "--accent-strong": tokens.accentStrong,
    "--accent-soft": tokens.accentSoft,
    "--on-accent": tokens.onAccent,
  };
}

/** The WCAG-correct foreground for a given accent (for swatch previews). */
export function onAccentFor(accent: AccentName): string {
  return deriveAccentTokens(ACCENT_BASES[accent]).onAccent;
}

/** Apply an accent's derived tokens to the document root (pre-paint). */
export function applyAccent(accent: AccentName): void {
  if (typeof document === "undefined") return;
  const style = document.documentElement.style;
  for (const [property, value] of Object.entries(accentCssVariables(accent))) {
    style.setProperty(property, value);
  }
}
