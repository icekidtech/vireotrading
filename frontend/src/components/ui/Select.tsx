"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import styles from "./select.module.css";

export interface SelectOption {
  value: string;
  label: string;
  /** Options with the same group are listed together under its name. */
  group?: string;
}

/**
 * A dropdown in the product's own look, in place of the browser's menu. It works with the keyboard (arrows, Home, End, Enter,
 * Escape, and typing the first letter), opens upward when there is no room below, and scrolls when the list is long.
 */
export function Select({
  value,
  onChange,
  options,
  label,
  labelledBy,
  compact = false,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  /** The accessible name, when there is no visible label to point `labelledBy` at. */
  label?: string;
  labelledBy?: string;
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const id = useId();

  const selected = options.find((option) => option.value === value) ?? options[0];
  const rows = useMemo(() => {
    const out: ({ kind: "group"; name: string } | { kind: "option"; option: SelectOption; index: number })[] = [];
    let last: string | undefined;
    options.forEach((option, index) => {
      if (option.group && option.group !== last) out.push({ kind: "group", name: option.group });
      last = option.group;
      out.push({ kind: "option", option, index });
    });
    return out;
  }, [options]);

  function show() {
    const rect = trigger.current?.getBoundingClientRect();
    setUp(Boolean(rect && window.innerHeight - rect.bottom < 300 && rect.top > 300));
    setActive(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    setOpen(false);
    if (option && option.value !== value) onChange(option.value);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        show();
      }
      return;
    }
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActive((current) => Math.min(current + 1, options.length - 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActive((current) => Math.max(current - 1, 0));
        break;
      case "Home":
        event.preventDefault();
        setActive(0);
        break;
      case "End":
        event.preventDefault();
        setActive(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(active);
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          // Typing the start of a name jumps to it; letters typed close together build one word.
          const now = event.timeStamp;
          typed.current = { text: now - typed.current.at < 700 ? typed.current.text + event.key.toLowerCase() : event.key.toLowerCase(), at: now };
          const from = typed.current.text.length === 1 ? active + 1 : active;
          const found = [...options.slice(from), ...options.slice(0, from)].find((option) => option.label.toLowerCase().startsWith(typed.current.text));
          if (found) setActive(options.indexOf(found));
        }
    }
  }

  return (
    <div className={`${styles.root} ${className ?? ""}`} ref={root} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        className={`${styles.trigger} ${compact ? styles.compact : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        onClick={() => (open ? setOpen(false) : show())}
      >
        <span className={styles.value}>{selected?.label}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-open={open}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open ? (
        <ul ref={list} id={`${id}-list`} role="listbox" className={`${styles.list} ${up ? styles.up : ""}`} aria-label={label}>
          {rows.map((row) =>
            row.kind === "group" ? (
              <li key={`group-${row.name}`} role="presentation" className={styles.group}>
                {row.name}
              </li>
            ) : (
              <li
                key={row.option.value || "none"}
                id={`${id}-${row.index}`}
                role="option"
                aria-selected={row.option.value === value}
                data-active={row.index === active}
                className={styles.option}
                onPointerEnter={() => setActive(row.index)}
                onClick={() => choose(row.index)}
              >
                <span>{row.option.label}</span>
                {row.option.value === value ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 12 5 5 9-10" />
                  </svg>
                ) : null}
              </li>
            ),
          )}
        </ul>
      ) : null}
    </div>
  );
}
