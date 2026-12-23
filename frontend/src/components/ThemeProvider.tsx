"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import { setThemeAction } from "@/app/theme-action";
import type { Theme } from "@/lib/schemas";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (next: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Holds the current theme for the whole app, applies it to <html>, and remembers it in a cookie. */
export function ThemeProvider({ initial, children }: { initial: Theme; children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(initial);
  const [, startTransition] = useTransition();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function setTheme(next: Theme) {
    if (next === theme) return;
    setThemeState(next);
    startTransition(() => setThemeAction(next));
  }

  return <ThemeContext value={{ theme, setTheme }}>{children}</ThemeContext>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}
