import type { CSSProperties } from "react";

const HEX = /^#([0-9a-f]{6})$/i;

function parseHex(color?: string): [number, number, number] | null {
  if (!color || !HEX.test(color)) return null;
  const value = color.slice(1);
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function channelLuminance(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb: [number, number, number]) {
  return (
    0.2126 * channelLuminance(rgb[0]) +
    0.7152 * channelLuminance(rgb[1]) +
    0.0722 * channelLuminance(rgb[2])
  );
}

function contrastRatio(a: [number, number, number], b: [number, number, number]) {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const high = Math.max(l1, l2);
  const low = Math.min(l1, l2);
  return (high + 0.05) / (low + 0.05);
}

export function contentOn(background?: string) {
  const bg = parseHex(background);
  if (!bg) return "#171717";
  const dark: [number, number, number] = [23, 23, 23];
  const light: [number, number, number] = [255, 255, 255];
  const lightContrast = contrastRatio(light, bg);
  if (lightContrast >= 3.5) return "#FFFFFF";
  return contrastRatio(dark, bg) >= lightContrast ? "#171717" : "#FFFFFF";
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const rn = r / 255,
    gn = g / 255,
    bn = b / 255;
  const max = Math.max(rn, gn, bn),
    min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb([h, s, l]: [number, number, number]): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0,
    gn = 0,
    bn = 0;
  if (h < 60) [rn, gn, bn] = [c, x, 0];
  else if (h < 120) [rn, gn, bn] = [x, c, 0];
  else if (h < 180) [rn, gn, bn] = [0, c, x];
  else if (h < 240) [rn, gn, bn] = [0, x, c];
  else if (h < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return [
    Math.round((rn + m) * 255),
    Math.round((gn + m) * 255),
    Math.round((bn + m) * 255),
  ];
}

function rgbToHex([r, g, b]: [number, number, number]) {
  return (
    "#" +
    [r, g, b]
      .map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function readableOnWhite(colorHex?: string) {
  const rgb = parseHex(colorHex);
  if (!rgb) return "#5E17EB";
  const white: [number, number, number] = [255, 255, 255];
  if (contrastRatio(rgb, white) >= 4.5) return rgbToHex(rgb);
  const [h, s] = rgbToHsl(rgb);
  for (let l = 0.36; l >= 0.16; l -= 0.04) {
    const candidate = hslToRgb([h, Math.min(0.85, Math.max(0.35, s)), l]);
    if (contrastRatio(candidate, white) >= 4.5) return rgbToHex(candidate);
  }
  return "#1F2937";
}

export function suggestedBrandPalettes(primaryHex: string): {
  light: { accent: string; emphasis: string };
  dark: { accent: string; emphasis: string };
} {
  const primary = parseHex(primaryHex);
  if (!primary) {
    return {
      light: { accent: "#F5F0FF", emphasis: "#5E17EB" },
      dark: { accent: "#171124", emphasis: "#C7A6FF" },
    };
  }
  const [h, s] = rgbToHsl(primary);
  const lightAccentRgb = hslToRgb([h, Math.min(0.36, Math.max(0.18, s * 0.55)), 0.95]);
  let lightEmphasisRgb = primary;
  if (contrastRatio(lightEmphasisRgb, lightAccentRgb) < 4.5) {
    for (let l = 0.34; l >= 0.16; l -= 0.04) {
      const candidate = hslToRgb([h, Math.min(0.85, Math.max(0.45, s)), l]);
      if (contrastRatio(candidate, lightAccentRgb) >= 4.5) {
        lightEmphasisRgb = candidate;
        break;
      }
    }
  }

  const darkAccentRgb = hslToRgb([h, Math.min(0.38, Math.max(0.18, s * 0.5)), 0.13]);
  let darkEmphasisRgb = primary;
  if (contrastRatio(darkEmphasisRgb, darkAccentRgb) < 4.5) {
    for (let l = 0.68; l <= 0.88; l += 0.04) {
      const candidate = hslToRgb([h, Math.min(0.9, Math.max(0.55, s)), l]);
      if (contrastRatio(candidate, darkAccentRgb) >= 4.5) {
        darkEmphasisRgb = candidate;
        break;
      }
    }
  }

  return {
    light: {
      accent: rgbToHex(lightAccentRgb),
      emphasis: rgbToHex(lightEmphasisRgb),
    },
    dark: {
      accent: rgbToHex(darkAccentRgb),
      emphasis: rgbToHex(darkEmphasisRgb),
    },
  };
}

export function storeBrandStyle(colors: {
  primaryColor?: string;
  accentColor?: string;
  emphasisColor?: string;
}): CSSProperties {
  const hasCustom = Boolean(
    parseHex(colors.primaryColor) ||
      parseHex(colors.accentColor) ||
      parseHex(colors.emphasisColor),
  );
  if (!hasCustom) return {};
  const primary = parseHex(colors.primaryColor)
    ? colors.primaryColor!
    : "#5E17EB";
  const accent = parseHex(colors.accentColor) ? colors.accentColor! : "#F5F0FF";
  const emphasis = parseHex(colors.emphasisColor)
    ? colors.emphasisColor!
    : primary;
  const onAccent = contentOn(accent);
  const onPrimary = contentOn(primary);
  const inkAccent = readableOnWhite(primary);
  const onAccentMuted =
    onAccent === "#FFFFFF"
      ? "rgba(255, 255, 255, 0.78)"
      : "rgba(23, 23, 23, 0.72)";
  const onAccentBorder =
    onAccent === "#FFFFFF"
      ? "rgba(255, 255, 255, 0.18)"
      : "rgba(23, 23, 23, 0.14)";

  return {
    "--store-primary": primary,
    "--store-accent": accent,
    "--store-emphasis": emphasis,
    "--store-ink-accent": inkAccent,
    "--store-on-accent": onAccent,
    "--store-on-accent-muted": onAccentMuted,
    "--store-on-accent-border": onAccentBorder,
    "--store-on-primary": onPrimary,
  } as CSSProperties;
}
