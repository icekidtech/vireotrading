import "./style.css";
import { buildHeroChart } from "./chart";

type Theme = "teal" | "navy";

function isTheme(value: string | undefined): value is Theme {
  return value === "teal" || value === "navy";
}

// ---- theme switch ----
const switcher = document.getElementById("theme-switch");
const choices = Array.from(switcher?.querySelectorAll<HTMLButtonElement>("[data-theme-choice]") ?? []);

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  for (const button of choices) {
    button.setAttribute("aria-checked", String(button.dataset.themeChoice === theme));
  }
}

const initial = document.documentElement.dataset.theme;
applyTheme(isTheme(initial) ? initial : "teal");

for (const button of choices) {
  button.addEventListener("click", () => {
    const next = button.dataset.themeChoice;
    if (!isTheme(next)) return;
    applyTheme(next);
    try {
      localStorage.setItem("vt_theme", next);
    } catch {
      // Private mode: the theme just won't be remembered.
    }
  });
}

// ---- hero chart ----
const chart = document.getElementById("hero-chart");
if (chart instanceof SVGSVGElement) buildHeroChart(chart);

// ---- reveal on scroll ----
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const items = Array.from(document.querySelectorAll<HTMLElement>(".reveal"));

if (reduceMotion || !("IntersectionObserver" in window)) {
  for (const item of items) item.classList.add("in");
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("in");
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
  );
  // Siblings arrive one after another.
  const seen = new Map<Element, number>();
  for (const item of items) {
    const parent = item.parentElement;
    const index = parent ? (seen.get(parent) ?? 0) : 0;
    if (parent) seen.set(parent, index + 1);
    item.style.setProperty("--delay", `${Math.min(index, 8) * 70}ms`);
    observer.observe(item);
  }
}

// ---- soft light that follows the pointer in the closing card ----
const finalCard = document.querySelector<HTMLElement>(".final-card");
if (finalCard && !reduceMotion) {
  finalCard.addEventListener("pointermove", (event) => {
    const box = finalCard.getBoundingClientRect();
    finalCard.style.setProperty("--mx", `${((event.clientX - box.left) / box.width) * 100}%`);
  });
}
