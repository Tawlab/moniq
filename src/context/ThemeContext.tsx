"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { readStored, useStoredValue, writeStored } from "@/lib/browserState";

export type ThemeMode = "light" | "dark";

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeSystemTheme(onChange: () => void) {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function resolveTheme(saved: string | null, systemDark: boolean): ThemeMode {
  if (saved === "light" || saved === "dark") return saved;
  return systemDark ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const saved = useStoredValue("moniq_theme");
  const systemDark = useSyncExternalStore(
    subscribeSystemTheme,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false
  );
  const theme = resolveTheme(saved, systemDark);

  useEffect(() => {
    // Resolve again from the browser: during hydration `theme` is still the
    // prerendered default, which would undo the inline script in layout.tsx.
    const actual = resolveTheme(
      readStored("moniq_theme"),
      window.matchMedia(DARK_QUERY).matches
    );
    document.documentElement.classList.toggle("dark", actual === "dark");
  }, [theme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    writeStored("moniq_theme", mode);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
