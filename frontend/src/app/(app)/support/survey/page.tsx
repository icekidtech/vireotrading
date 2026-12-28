import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Results } from "@/components/survey/Results";
import { requireUser } from "@/lib/dal";
import { isSupportTeam, loadSurvey } from "@/lib/support-server";
import styles from "../../app.module.css";

export const metadata: Metadata = { title: "Survey results" };

export default async function SurveyResultsPage() {
  await requireUser();
  if (!(await isSupportTeam())) notFound();
  const responses = await loadSurvey();

  return (
    <div data-roomy>
      <h1 className={styles.pageTitle}>Survey results</h1>
      <p className={styles.pageIntro}>
        {responses ? `${responses.length === 1 ? "1 response" : `${responses.length} responses`}. ` : ""}
        Share <Link href="/survey">the survey</Link> with traders to get more.
      </p>
      {responses ? <Results responses={responses} /> : <p style={{ marginTop: 24 }}>The results are not available right now.</p>}
    </div>
  );
}
