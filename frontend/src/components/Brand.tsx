import Image from "next/image";
import Link from "next/link";
import styles from "./Brand.module.css";

/** The logo, which always leads home: see app/page.tsx for where that is. */
export function Brand() {
  return (
    // Never prefetched: where it leads depends on the session at the moment of the click.
    <Link href="/" prefetch={false} className={styles.brand} aria-label="Vireo Trading, home">
      <Image src="/brand/vireo-mark.png" alt="" width={311} height={275} className={styles.mark} priority />
      <span className={styles.name}>Vireo Trading</span>
    </Link>
  );
}
