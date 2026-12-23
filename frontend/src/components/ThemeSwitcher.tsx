"use client";

import type { Theme } from "@/lib/schemas";
import { useTheme } from "./ThemeProvider";
import styles from "./ThemeSwitcher.module.css";

const OPTIONS: { value: Theme; label: string; swatches: string[] }[] = [
  { value: "teal", label: "Teal", swatches: ["#05161a", "#0c7075", "#0f969c"] },
  { value: "navy", label: "Navy", swatches: ["#111522", "#536684", "#98a9c4"] },
];

/** Switches the whole app between the two themes. */
export function ThemeSwitcher({ variant = "compact" }: { variant?: "compact" | "cards" }) {
  const { theme, setTheme } = useTheme();

  return (
    <div className={variant === "cards" ? styles.cards : styles.compact} role="radiogroup" aria-label="Colour theme">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={theme === option.value}
          className={styles.option}
          onClick={() => setTheme(option.value)}
        >
          <span className={styles.swatches} aria-hidden="true">
            {option.swatches.map((colour) => (
              <svg key={colour} width="14" height="14" viewBox="0 0 14 14">
                <circle cx="7" cy="7" r="7" fill={colour} />
              </svg>
            ))}
          </span>
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}
