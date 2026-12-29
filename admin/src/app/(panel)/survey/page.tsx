import type { Metadata } from "next";
import { Bars } from "@/components/Parts";
import { read, requirePermission } from "@/lib/api";
import { QUESTIONS } from "@/lib/survey";
import type { SurveyResponse } from "@/lib/types";

export const metadata: Metadata = { title: "Survey" };

export default async function SurveyPage() {
  await requirePermission("survey:read");
  const { responses } = await read<{ responses: SurveyResponse[] }>("/admin/survey");
  return (
    <>
      <div className="head">
        <h1>Survey · {responses.length === 1 ? "1 response" : `${responses.length} responses`}</h1>
        {/* A file download, not a page: a plain link. */}
        {responses.length ? <a className="button" href="/survey/export" download>Download CSV</a> : null}
      </div>
      <div className="grid">
        {QUESTIONS.map((q) => {
          const given = responses.map((r) => r.answers[q.id]).filter((a) => a !== undefined);
          return (
            <section key={q.id} className="card">
              <h2>{q.title}</h2>
              <p className="muted">{given.length === 1 ? "1 answer" : `${given.length} answers`}</p>
              {q.options ? (
                <Bars rows={q.options.map(([id, label]) => ({ label, value: given.filter((a) => (Array.isArray(a) ? a.includes(id) : String(a) === id)).length }))} />
              ) : (
                given.map((answer, i) => <p key={i} className="quote">{String(answer)}</p>)
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
