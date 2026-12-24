import Image from "next/image";
import styles from "./Brand.module.css";

export function Brand() {
  return (
    <span className={styles.brand}>
      <Image src="/brand/vireo-mark.png" alt="" width={311} height={275} className={styles.mark} priority />
      <span className={styles.name}>Vireo Trading</span>
    </span>
  );
}
