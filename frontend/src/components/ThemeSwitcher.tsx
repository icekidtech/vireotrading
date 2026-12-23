"use client";

import type { Theme } from "@/lib/schemas";
import { useTheme } from "./ThemeProvider";
import styles from "./ThemeSwitcher.module.css";

const OPTIONS: { value: Theme; label: string; hint: string; swatches: string[] }[] = [
  { value: "teal", label: "Teal", hint: "Deep teal, the Vireo look", swatches: ["#05161a", "#0c7075", "#0f969c"] },
  { value: "navy", label: "Navy", hint: "Dark blue-grey", swatches: ["#111522", "#536684", "#98a9c4"] },
  { value: "dark", label: "Dark", hint: "Neutral near-black", swatches: ["#0b0d10", "#2a3138", "#0f969c"] },
  { value: "light", label: "Light", hint: "Bright and clean", swatches: ["#f4f7f9", "#d3dde3", "#0c7075"] },
];

/** Picks one of the four themes. The choice is saved to the account. */
export function ThemeSwitcher() {
  const { theme, setTheme, saveFailed, saving } = useTheme();

  return (
    <div>
      <div className={styles.cards} role="radiogroup" aria-label="Colour theme" aria-busy={saving}>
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
                <svg key={colour} width="18" height="18" viewBox="0 0 18 18">
                  <circle cx="9" cy="9" r="8" fill={colour} stroke="rgba(128,128,128,0.45)" />
                </svg>
              ))}
            </span>
            <span className={styles.text}>
              <span className={styles.label}>{option.label}</span>
              <span className={styles.hint}>{option.hint}</span>
            </span>
          </button>
        ))}
      </div>
      {saveFailed ? (
        <p className={styles.error} role="alert">
          We couldn&apos;t save that theme. Check your connection and try again.
        </p>
      ) : null}
    </div>
  );
}
