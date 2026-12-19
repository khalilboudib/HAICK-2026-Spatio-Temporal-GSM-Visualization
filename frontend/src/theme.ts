import type { Color } from "@deck.gl/core"

export type Theme = "light" | "dark"

export const themeStorageKey = "signal-atlas-theme"

export const palettes: Record<Theme, string[]> = {
  dark: ["#484e9c", "#7565e6", "#b16cf5", "#ec6ab1", "#ff8663", "#ffda70"],
  light: ["#8a90e2", "#6754d8", "#9d42ce", "#d23d84", "#e55d2c", "#c77800"],
}

export const deckPalettes: Record<Theme, Color[]> = {
  dark: palettes.dark.map(hexToRgb),
  light: palettes.light.map(hexToRgb),
}

function hexToRgb(hex: string): Color {
  return hex
    .slice(1)
    .match(/../g)!
    .map((v) => parseInt(v, 16)) as unknown as Color
}

export const themeMeta: Record<
  Theme,
  {
    browserBar: string
    map: {
      sea: string
      land: string
      border: string
      road: string
      boundary: string
      cartoStyle: string
      selectedCell: Color
      zeroCell: Color
      highlight: number[]
      selectedBoundary: Color
      cityMajor: Color
      cityMinor: Color
      cityOutline: Color
      locator: Color
      segmentPath: Color
      startMarker: Color
      endMarker: Color
    }
    chart: {
      text: string
      muted: string
      split: string
      tooltipBg: string
      tooltipText: string
      tooltipBorder: string
      accent: string
      accentSoft: string
      bar: string
      barAlert: string
      shadowLine: string
      shadowArea: string
      sliderBorder: string
      compareLine: string
      horizonUp: [string, string]
      horizonDown: [string, string]
      calendarRamp: [string, string, string, string]
      calendarBorder: string
      calendarSelectedBorder: string
      fanBand: string
      fanLine: string
      geoArea: string
      geoBorder: string
      geoPoint: string
      geoAlert: string
      geoPointBorder: string
      geoSelectedBorder: string
      geoLabelText: string
      geoLabelBg: string
    }
    hexEmpty: string
    hexZero: string
    hexStroke: string
  }
> = {
  dark: {
    browserBar: "#0e1018",
    map: {
      sea: "#0c1020",
      land: "#202537",
      border: "#49526a",
      road: "#424759",
      boundary: "#52617a",
      cartoStyle:
        "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
      selectedCell: [255, 255, 255],
      zeroCell: [100, 118, 142],
      highlight: [255, 255, 255, 120],
      selectedBoundary: [240, 238, 255],
      cityMajor: [255, 255, 255],
      cityMinor: [217, 221, 240],
      cityOutline: [10, 21, 34, 250],
      locator: [255, 255, 255],
      segmentPath: [255, 255, 255],
      startMarker: [40, 224, 198],
      endMarker: [255, 120, 64],
    },
    chart: {
      text: "#e6e8f6",
      muted: "#a9b1c9",
      split: "#2b3041",
      tooltipBg: "#191d2d",
      tooltipText: "#f7f8ff",
      tooltipBorder: "#424861",
      accent: "#b6a8ff",
      accentSoft: "#ab95ff40",
      bar: "#9e91fb",
      barAlert: "#ffb36f",
      shadowLine: "#b6bbd4",
      shadowArea: "#657192",
      sliderBorder: "#474d64",
      compareLine: "#5ecad0",
      horizonUp: ["#7260bc", "#bfadff"],
      horizonDown: ["#aa664d", "#ffb36f"],
      calendarRamp: ["#353556", "#7b6be5", "#ed82be", "#ffda70"],
      calendarBorder: "#171a26",
      calendarSelectedBorder: "#f4f5fc",
      fanBand: "#ffbf7055",
      fanLine: "#ffbf70",
      geoArea: "#292e43",
      geoBorder: "#626c89",
      geoPoint: "#b9acff",
      geoAlert: "#ffad5e",
      geoPointBorder: "#092639",
      geoSelectedBorder: "#ffffff",
      geoLabelText: "#ffffff",
      geoLabelBg: "#122237da",
    },
    hexEmpty: "#282c3d",
    hexZero: "#64768e",
    hexStroke: "#141722",
  },
  light: {
    browserBar: "#ffffff",
    map: {
      sea: "#d8e3f0",
      land: "#f7f8fc",
      border: "#8b98b2",
      road: "#cfd7e6",
      boundary: "#9aa6be",
      cartoStyle:
        "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json",
      selectedCell: [26, 20, 64],
      zeroCell: [154, 166, 188],
      highlight: [36, 28, 88, 70],
      selectedBoundary: [66, 44, 184],
      cityMajor: [20, 24, 42],
      cityMinor: [58, 66, 92],
      cityOutline: [247, 248, 252, 245],
      locator: [32, 24, 82],
      segmentPath: [26, 20, 64],
      startMarker: [13, 148, 136],
      endMarker: [217, 83, 30],
    },
    chart: {
      text: "#151828",
      muted: "#4b536b",
      split: "#e1e6f0",
      tooltipBg: "#ffffff",
      tooltipText: "#151828",
      tooltipBorder: "#c5cde0",
      accent: "#5842d4",
      accentSoft: "#5842d429",
      bar: "#6955de",
      barAlert: "#dd6b14",
      shadowLine: "#96a0b8",
      shadowArea: "#cdd4e3",
      sliderBorder: "#c5cde0",
      compareLine: "#0d9488",
      horizonUp: ["#c4b8f8", "#5842d4"],
      horizonDown: ["#f4c39b", "#d96312"],
      calendarRamp: ["#e2e5f5", "#8c7ce8", "#cf5aa3", "#d47908"],
      calendarBorder: "#ffffff",
      calendarSelectedBorder: "#5842d4",
      fanBand: "#dd6b1433",
      fanLine: "#cc5a0c",
      geoArea: "#eef1f8",
      geoBorder: "#96a4bd",
      geoPoint: "#6b56df",
      geoAlert: "#dd6b14",
      geoPointBorder: "#ffffff",
      geoSelectedBorder: "#151828",
      geoLabelText: "#ffffff",
      geoLabelBg: "#151828e6",
    },
    hexEmpty: "#e6eaf3",
    hexZero: "#b5bfd4",
    hexStroke: "#ffffff",
  },
}

export function readTheme(): Theme {
  try {
    const saved = localStorage.getItem(themeStorageKey)
    if (saved === "light" || saved === "dark") return saved
  } catch {
    /* Storage unavailable. */
  }
  return window.matchMedia?.("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark"
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  )
  if (meta) meta.content = themeMeta[theme].browserBar
  try {
    localStorage.setItem(themeStorageKey, theme)
  } catch {
    /* Storage unavailable. */
  }
}
