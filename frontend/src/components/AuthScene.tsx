import Image from "next/image";
import styles from "./AuthScene.module.css";

const BARS = Array.from({ length: 9 }, (_, i) => i);

/** A market "opening": candles grow in, a price line draws itself to a live dot, and the mark floats. Decorative, so hidden from assistive technology. */
export function AuthScene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <div className={styles.glow} />
      <div className={styles.grid} />
      <Image className={styles.mark} src="/brand/vireo-mark.png" alt="" width={311} height={275} />
      <div className={styles.chart}>
        <div className={styles.bars}>
          {BARS.map((i) => (
            <div key={i} className={styles.bar}>
              <span className={styles.wick} />
              <span className={styles.body} />
            </div>
          ))}
        </div>
        <svg className={styles.trend} viewBox="0 0 1000 200" preserveAspectRatio="none">
          <path pathLength="1" d="M0 175 C80 165 120 130 190 140 S300 175 380 130 S500 70 580 95 S700 140 780 80 S900 40 1000 18" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className={styles.pulse} />
      </div>
    </div>
  );
}
