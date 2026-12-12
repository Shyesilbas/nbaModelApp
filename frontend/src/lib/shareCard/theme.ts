import type { ShareTheme } from "./types";

export interface CardPalette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  success: string;
  successBg: string;
  error: string;
  errorBg: string;
  warning: string;
  warningBg: string;
}

export const CARD_PALETTE: Record<ShareTheme, CardPalette> = {
  light: {
    bg: "#f8fafc",
    surface: "#ffffff",
    surfaceAlt: "#f1f5f9",
    border: "#e2e8f0",
    borderStrong: "#cbd5e1",
    textPrimary: "#0f172a",
    textSecondary: "#475569",
    textMuted: "#64748b",
    accent: "#2563eb",
    accentSoft: "rgba(37, 99, 235, 0.10)",
    success: "#15803d",
    successBg: "rgba(21, 128, 61, 0.10)",
    error: "#b91c1c",
    errorBg: "rgba(185, 28, 28, 0.10)",
    warning: "#b45309",
    warningBg: "rgba(180, 83, 9, 0.10)",
  },
  dark: {
    bg: "#09090b",
    surface: "#121216",
    surfaceAlt: "#1c1c22",
    border: "#27272a",
    borderStrong: "#3f3f46",
    textPrimary: "#fafafa",
    textSecondary: "#a1a1aa",
    textMuted: "#71717a",
    accent: "#60a5fa",
    accentSoft: "rgba(96, 165, 250, 0.14)",
    success: "#4ade80",
    successBg: "rgba(74, 222, 128, 0.14)",
    error: "#f87171",
    errorBg: "rgba(248, 113, 113, 0.14)",
    warning: "#fbbf24",
    warningBg: "rgba(251, 191, 36, 0.14)",
  },
};

export const FONT_SANS = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
