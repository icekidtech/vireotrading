"use client";

import { createContext, useCallback, useContext, useEffect, useState, useTransition } from "react";
import { setThemeAction } from "@/app/theme-action";
import type { Theme } from "@/lib/schemas";

interface ThemeContextValue {
  theme: Theme;
  /** Switches the theme now and saves it to the account. Puts the old one back if saving fails. */
  setTheme: (next: Theme) => void;
  /** Takes the theme the account already has, without saving anything. */
  adopt: (next: Theme) => void;
  /** The last save failed. */
  saveFailed: boolean;
  saving: boolean;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Holds the current theme for the whole app and applies it to <html>. */
export function ThemeProvider({ initial, children }: { initial: Theme; children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(initial);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saving, startTransition] = useTransition();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const adopt = useCallback((next: Theme) => setThemeState(next), []);

  function setTheme(next: Theme) {
    if (next === theme) return;
    const previous = theme;
    setThemeState(next);
    setSaveFailed(false);
    startTransition(async () => {
      const saved = await setThemeAction(next);
      if (!saved) {
        setThemeState(previous);
        setSaveFailed(true);
      }
    });
  }

  return <ThemeContext value={{ theme, setTheme, adopt, saveFailed, saving }}>{children}</ThemeContext>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}

/** Makes the page show the theme saved on the account, even if this browser remembered another. */
export function ThemeSync({ theme }: { theme: Theme }) {
  const { adopt } = useTheme();
  useEffect(() => adopt(theme), [adopt, theme]);
  return null;
}
