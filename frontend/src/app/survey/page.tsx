import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { Survey } from "@/components/survey/Survey";
import styles from "@/components/survey/survey.module.css";

export const metadata: Metadata = { title: "Trader survey", description: "Three minutes to tell us what your charting tool should do." };

export default function SurveyPage() {
  return (
    <main className={styles.page}>
      <SiteHeader />
      <Survey />
      <p className={styles.note}>
        We use your answers to decide what to build. <Link href="/privacy">Privacy Policy</Link>
      </p>
    </main>
  );
}
