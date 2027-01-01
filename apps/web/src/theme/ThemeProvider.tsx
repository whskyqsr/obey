import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { storage } from "../lib/storage";
import { warmLook as isWarm } from "../lib/design";
import { DEFAULT_SEED, accentFor, isHexColor, schemeTokens, themeCss, warmAccentFor, warmThemeCss, warmTokens } from "./tokens";

export type ThemeMode = "system" | "light" | "dark";

interface ThemeState {
  seed: string;
  mode: ThemeMode;
  setSeed(seed: string): void;
  setMode(mode: ThemeMode): void;
}

const ThemeContext = createContext<ThemeState | null>(null);

const SEED_KEY = "obey.theme.seed";
const MODE_KEY = "obey.theme.mode";

function initialSeed(): string {
  const stored = storage.get(SEED_KEY);
  // The Warm look defaults to plum; a choice made in either look carries over by its id.
  if (isWarm) return warmAccentFor(stored && isHexColor(stored) ? stored : null).light;
  return stored && isHexColor(stored) ? accentFor(stored).light : DEFAULT_SEED;
}

function initialMode(): ThemeMode {
  const stored = storage.get(MODE_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [seed, setSeedState] = useState(initialSeed);
  const [mode, setModeState] = useState<ThemeMode>(initialMode);

  useEffect(() => {
    let style = document.getElementById("obey-theme") as HTMLStyleElement | null;
    if (!style) {
      style = document.createElement("style");
      style.id = "obey-theme";
      document.head.appendChild(style);
    }
    style.textContent = isWarm ? warmThemeCss(seed) : themeCss(seed);
  }, [seed]);

  useEffect(() => {
    const root = document.documentElement;
    if (mode === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", mode);

    const meta = document.querySelector('meta[name="theme-color"]');
    const update = () => {
      const dark = mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      meta?.setAttribute("content", (isWarm ? warmTokens(seed, dark) : schemeTokens(seed, dark)).surface);
    };
    update();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [mode, seed]);

  const value = useMemo<ThemeState>(
    () => ({
      seed,
      mode,
      setSeed(next) {
        if (!isHexColor(next)) return;
        const accent = isWarm ? warmAccentFor(next).light : accentFor(next).light;
        storage.set(SEED_KEY, accent);
        setSeedState(accent);
      },
      setMode(next) {
        storage.set(MODE_KEY, next);
        setModeState(next);
      },
    }),
    [seed, mode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme outside ThemeProvider");
  return ctx;
}
