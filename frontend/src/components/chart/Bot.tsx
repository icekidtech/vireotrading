import styles from "./AiHelper.module.css";

/** The helper's face, shared by everything it says. */
export function Bot() {
  return (
    <svg className={styles.bot} width="60" height="60" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M32 6v8" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="6" r="4" fill="var(--accent)" />
      <rect x="9" y="14" width="46" height="38" rx="14" fill="var(--accent)" />
      <rect x="15" y="21" width="34" height="22" rx="10" fill="var(--on-accent)" />
      <circle className={styles.eye} cx="25" cy="31" r="3.5" fill="var(--accent)" />
      <circle className={styles.eye} cx="39" cy="31" r="3.5" fill="var(--accent)" />
      <path d="M26 37.5q6 4 12 0" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="3" y="28" width="6" height="12" rx="3" fill="var(--accent)" />
      <rect x="55" y="28" width="6" height="12" rx="3" fill="var(--accent)" />
      <path d="M22 52h20l-3 8H25z" fill="var(--accent)" />
    </svg>
  );
}
