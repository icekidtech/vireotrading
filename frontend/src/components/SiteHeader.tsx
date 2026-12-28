import { cookies } from "next/headers";
import Link from "next/link";
import { landingUrl } from "@/lib/home";
import { ACCESS_COOKIE } from "@/lib/session-cookies";
import { Brand } from "./Brand";
import styles from "./Brand.module.css";

/** The top of the pages outside the app: the logo, and the way back spelled out for those who don't try the logo. */
export async function SiteHeader() {
  const signedIn = (await cookies()).has(ACCESS_COOKIE);
  const label = signedIn ? "Dashboard" : landingUrl(process.env.LANDING_URL) ? "Home" : null;

  return (
    <header className={styles.header}>
      <Brand />
      {label ? (
        <Link href="/" prefetch={false} className={styles.back}>
          <span aria-hidden="true">← </span>
          {label}
        </Link>
      ) : null}
    </header>
  );
}
