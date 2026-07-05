import { useEffect, useState } from "react";

export type AccentPreset = "jade" | "ocean" | "forest" | "sunset" | "lavender" | "slate";
export type HeatmapPreset = "emerald" | "sky" | "amber" | "rose" | "violet" | "coral";

export const ACCENT_PRESETS: Record<AccentPreset, { label: string; hsl: string; hex: string }> = {
  jade: { label: "Jade", hsl: "165 75% 45%", hex: "#1DBE94" },
  ocean: { label: "Ocean", hsl: "220 70% 50%", hex: "#2563EB" },
  forest: { label: "Forest", hsl: "152 60% 42%", hex: "#16A34A" },
  sunset: { label: "Sunset", hsl: "25 95% 53%", hex: "#EA580C" },
  lavender: { label: "Lavender", hsl: "248 80% 71%", hex: "#8B7BF0" },
  slate: { label: "Slate", hsl: "215 16% 47%", hex: "#64748B" },
};

export const HEATMAP_PRESETS: Record<HeatmapPreset, { label: string; hex: string }> = {
  emerald: { label: "Emerald", hex: "#3FE6A1" },
  sky: { label: "Sky", hex: "#38BDF8" },
  amber: { label: "Amber", hex: "#FBBF24" },
  rose: { label: "Rose", hex: "#FB7185" },
  violet: { label: "Violet", hex: "#A78BFA" },
  coral: { label: "Coral", hex: "#FB923C" },
};

export function useAccentColor() {
  const [accent, setAccentState] = useState<AccentPreset>(
    () => (localStorage.getItem("accent_color") as AccentPreset) || "jade",
  );
  const [heatmap, setHeatmapState] = useState<HeatmapPreset>(
    () => (localStorage.getItem("heatmap_color") as HeatmapPreset) || "emerald",
  );

  useEffect(() => {
    const root = document.documentElement;
    const preset = ACCENT_PRESETS[accent] ?? ACCENT_PRESETS.jade;
    const hsl = preset.hsl;
    root.style.setProperty("--accent-color", hsl);
    root.style.setProperty("--primary", hsl);
    root.style.setProperty("--ring", hsl);
    root.style.setProperty("--sidebar-primary", hsl);
    root.style.setProperty("--sidebar-ring", hsl);
    localStorage.setItem("accent_color", accent);
  }, [accent]);

  useEffect(() => {
    const root = document.documentElement;
    const preset = HEATMAP_PRESETS[heatmap] ?? HEATMAP_PRESETS.emerald;
    root.style.setProperty("--heatmap-color", preset.hex);
    localStorage.setItem("heatmap_color", heatmap);
  }, [heatmap]);

  return {
    accent,
    setAccent: setAccentState,
    heatmap,
    setHeatmap: setHeatmapState,
  };
}
