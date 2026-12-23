import { Brand } from "@/components/Brand";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import styles from "./auth.module.css";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.page}>
      <div className={styles.switcher}>
        <ThemeSwitcher />
      </div>
      <div className={styles.card}>
        <section className={styles.formSide}>
          <Brand />
          {children}
        </section>
        <aside className={styles.artSide} aria-hidden="true">
          <svg className={styles.art} viewBox="0 0 320 400" preserveAspectRatio="xMidYMid slice">
            <g className={styles.grid}>
              {Array.from({ length: 9 }, (_, i) => (
                <line key={i} x1="0" x2="320" y1={40 + i * 40} y2={40 + i * 40} />
              ))}
            </g>
            {[
              { x: 40, top: 230, bottom: 300, body: [250, 285], up: true },
              { x: 85, top: 200, bottom: 280, body: [215, 265], up: true },
              { x: 130, top: 180, bottom: 250, body: [195, 240], up: false },
              { x: 175, top: 150, bottom: 230, body: [165, 215], up: true },
              { x: 220, top: 110, bottom: 200, body: [125, 190], up: true },
              { x: 265, top: 80, bottom: 160, body: [95, 150], up: true },
            ].map((c) => (
              <g key={c.x} className={c.up ? styles.up : styles.down}>
                <line x1={c.x} x2={c.x} y1={c.top} y2={c.bottom} />
                <rect x={c.x - 10} y={c.body[0]} width="20" height={c.body[1] - c.body[0]} rx="3" />
              </g>
            ))}
          </svg>
          <p className={styles.tagline}>Charting, simplified.</p>
        </aside>
      </div>
    </main>
  );
}
