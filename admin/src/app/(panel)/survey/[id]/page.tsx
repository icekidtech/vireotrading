import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { read, requirePermission } from "@/lib/api";
import { when } from "@/lib/format";
import { QUESTIONS } from "@/lib/survey";
import { answeredCount, compare, labelOf, numbered, picked, scaleAverage, sharedWithMajority, tally } from "@/lib/survey-stats";
import type { SurveyResponse } from "@/lib/types";

export const metadata: Metadata = { title: "Survey response" };

const q = (id: string) => QUESTIONS.find((x) => x.id === id)!;

export default async function SurveyResponsePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("survey:read");
  const { id } = await params;
  const { responses } = await read<{ responses: SurveyResponse[] }>("/admin/survey");
  const all = numbered(responses);
  const r = all.find((x) => x.id === id);
  if (!r) notFound();

  const comparisons = compare(r, all);
  const { shared, of } = sharedWithMajority(r, all);
  const done = answeredCount(r);
  const words = (qid: string) => picked(r, q(qid)).map((v) => labelOf(q(qid), v).split(":")[0].toLowerCase());
  const profile = [
    words("experience")[0] && `trades ${words("experience")[0] === "just starting" ? "and is just starting" : `for ${words("experience")[0]}`}`,
    words("style")[0] && `${words("style")[0]}`,
    words("markets").length ? `in ${words("markets").join(", ")}` : "",
    words("device")[0] ? `mostly on ${words("device")[0].replace("my ", "").replace("a ", "")}` : "",
    words("price")[0] ? `would pay: ${words("price")[0]}` : "",
  ].filter(Boolean);
  const average = scaleAverage(all, q("price-gap"));
  const gap = Number(picked(r, q("price-gap"))[0]);
  // The rarest of their choices, among questions with enough answers to mean something.
  const rare = comparisons
    .flatMap((c) => c.given.map((g) => ({ ...g, title: c.question.title, answered: c.answered })))
    .filter((g) => g.answered >= 5 && g.percent <= 15)
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 3);

  return (
    <>
      <div className="head">
        <div>
          <Link className="muted" href="/survey">← All responses</Link>
          <h1>Response #{r.number}</h1>
          <p className="muted">{when(r.createdAt)} · answered {done} of {QUESTIONS.length} questions · anonymous</p>
        </div>
      </div>

      <section className="card conclusion">
        <h2>What the numbers say</h2>
        {done === 0 ? <p className="muted">This response is empty.</p> : (
          <ul className="notes">
            {profile.length ? <li>This trader {profile.join(" · ")}.</li> : null}
            {of ? <li>Gave the most common answer on <b>{shared} of {of}</b> choice questions ({Math.round((shared / of) * 100)}%), so {shared / of >= 0.6 ? "they are close to the typical respondent" : shared / of >= 0.35 ? "they are partly typical" : "they stand out from the typical respondent"}.</li> : null}
            {average !== null && Number.isFinite(gap) && gap > 0 ? <li>Price difference to their broker bothers them <b>{gap} / 5</b>; the average is {average.toFixed(1)} ({gap > average ? "more" : gap < average ? "less" : "just as much"} than most).</li> : null}
            {rare.map((g) => <li key={g.title + g.id}>Unusual: only <b>{g.percent}%</b> chose “{g.label}” for “{g.title}”.</li>)}
            <li className="muted">Based on {all.length === 1 ? "this one response" : `${all.length} responses`}; percentages are of the people who answered each question.</li>
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Their answers</h2>
        <div className="answers">
          {QUESTIONS.map((question) => {
            const given = picked(r, question);
            const c = comparisons.find((x) => x.question.id === question.id);
            const t = question.type === "text" ? null : tally(all, question);
            return (
              <div key={question.id} className="answer">
                <h3>{question.title}</h3>
                {given.length === 0 ? <p className="muted">Skipped</p> : question.type === "text" ? <p className="quote">{given.join(" ")}</p> : (
                  <ul className="picks">
                    {given.map((v) => {
                      const percent = c?.given.find((g) => g.id === v)?.percent ?? 0;
                      return (
                        <li key={v}>
                          <span>{labelOf(question, v)}</span>
                          <b>{percent}%</b>
                          <div className="track" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {t && given.length ? <p className="muted">{given.length > 1 ? "Share of" : "Same answer as"} {t.answered} {t.answered === 1 ? "person who answered" : "people who answered"} shown beside each choice.</p> : null}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}
