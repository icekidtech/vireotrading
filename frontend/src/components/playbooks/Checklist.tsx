"use client";

import { useId, useState } from "react";
import styles from "./playbooks.module.css";

/** The questions to answer before a trade, to tick off. Ticks are for the person's own use: nothing is saved. */
export function Checklist({ items }: { items: string[] }) {
  const [done, setDone] = useState<boolean[]>(() => items.map(() => false));
  const base = useId();
  const count = done.filter(Boolean).length;

  return (
    <div>
      <ul className={styles.checks}>
        {items.map((item, index) => (
          <li key={item}>
            <input id={`${base}-${index}`} type="checkbox" checked={done[index] ?? false} onChange={() => setDone((current) => current.map((value, i) => (i === index ? !value : value)))} />
            <label htmlFor={`${base}-${index}`}>{item}</label>
          </li>
        ))}
      </ul>
      <p className={styles.checkNote} role="status">
        {count === items.length ? "Every question answered with yes. The trade still carries risk." : `${count} of ${items.length} answered with yes.`}
        {count > 0 ? (
          <button type="button" onClick={() => setDone(items.map(() => false))}>
            Reset
          </button>
        ) : null}
      </p>
    </div>
  );
}
