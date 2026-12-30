import type { Metadata } from "next";
import Link from "next/link";
import { ListFooter } from "@/components/ListFooter";
import { read, requirePermission } from "@/lib/api";
import { pageNumber, short } from "@/lib/format";
import { QUESTIONS } from "@/lib/survey";
import { answeredCount, inLastWeek, labelOf, numbered, picked, scaleAverage, tally, topChoice, wouldPay } from "@/lib/survey-stats";
import type { SurveyResponse } from "@/lib/types";

export const metadata: Metadata = { title: "Survey" };

const SIZES = ["25", "50", "100"];
const n = (value: number) => value.toLocaleString("en-GB");
const question = (id: string) => QUESTIONS.find((q) => q.id === id)!;
/** The answers shown in each row of the list. */
const HEADLINE = ["experience", "style", "markets", "price"];

export default async function SurveyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("survey:read");
  const params = await searchParams;
  const { responses } = await read<{ responses: SurveyResponse[] }>("/admin/survey");
  const all = numbered(responses);
  const pageSize = Number(SIZES.includes(String(params.pageSize)) ? params.pageSize : "25");
  const pages = Math.max(1, Math.ceil(all.length / pageSize));
  const page = Math.min(pageNumber(params.page), pages);
  // Newest first.
  const rows = [...all].reverse().slice((page - 1) * pageSize, page * pageSize);

  const lastWeek = inLastWeek(all);
  const average = all.length ? all.reduce((sum, r) => sum + answeredCount(r), 0) / all.length : 0;
  const market = topChoice(all, "markets");
  const style = topChoice(all, "style");
  const pay = wouldPay(all);
  const gap = scaleAverage(all, question("price-gap"));
  const pain = topChoice(all, "pains");

  return (
    <>
      <div className="head">
        <h1>Survey</h1>
        {/* A file download, not a page: a plain link. */}
        {all.length ? <a className="button" href="/survey/export" download>Download CSV</a> : null}
      </div>

      <section className="stats even" aria-label="Survey figures">
        <div className="stat"><h2>Responses</h2><p className="figure">{n(all.length)}</p><p className="muted">{n(lastWeek)} in the last 7 days</p></div>
        <div className="stat"><h2>Questions answered</h2><p className="figure">{all.length ? average.toFixed(1) : "–"}</p><p className="muted">on average, out of {QUESTIONS.length}</p></div>
        <div className="stat"><h2>Would pay</h2><p className="figure">{pay ? `${pay.percent}%` : "–"}</p><p className="muted">{pay ? `of ${n(pay.of)} who answered` : "no answers yet"}</p></div>
        <div className="stat"><h2>Top market</h2><p className="figure small">{market ? labelOf(question("markets"), market.id) : "–"}</p><p className="muted">{market ? `${market.percent}% trade it` : "no answers yet"}</p></div>
        <div className="stat"><h2>Top style</h2><p className="figure small">{style ? labelOf(question("style"), style.id).split(":")[0] : "–"}</p><p className="muted">{style ? `${style.percent}% of answers` : "no answers yet"}</p></div>
        <div className="stat"><h2>Biggest annoyance</h2><p className="figure small">{pain ? labelOf(question("pains"), pain.id) : "–"}</p><p className="muted">{gap !== null ? `Price gap bothers ${gap.toFixed(1)} / 5` : pain ? `${pain.percent}% named it` : "no answers yet"}</p></div>
      </section>

      {all.length ? (
        <>
          <section className="card">
            <h2>Results by question</h2>
            <div className="qgrid">
              {QUESTIONS.filter((q) => q.type !== "text").map((q) => {
                const t = tally(all, q);
                return (
                  <div key={q.id} className="qblock">
                    <h3>{q.title}</h3>
                    <p className="muted">{t.answered === 1 ? "1 answer" : `${n(t.answered)} answers`}</p>
                    <ul className="bars">
                      {t.rows.map((row) => (
                        <li key={row.id}>
                          <span>{row.label}</span>
                          <b>{row.percent}% <small className="muted">({row.count})</small></b>
                          <div className="track" aria-hidden="true"><span style={{ width: `${row.percent}%` }} /></div>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="card">
            <h2>In their own words</h2>
            {QUESTIONS.filter((q) => q.type === "text").map((q) => {
              const said = all.map((r) => ({ r, text: picked(r, q).join(" ") })).filter((x) => x.text).reverse();
              return (
                <div key={q.id} className="qblock">
                  <h3>{q.title}</h3>
                  {said.length ? said.slice(0, 20).map(({ r, text }) => <p key={r.id} className="quote"><Link href={`/survey/${r.id}`}>#{r.number}</Link> {text}</p>) : <p className="muted">Nothing yet.</p>}
                  {said.length > 20 ? <p className="muted">Showing the 20 newest of {n(said.length)}. The CSV has them all.</p> : null}
                </div>
              );
            })}
          </section>

          <section className="card tablecard">
            <h2>Responses</h2>
            <p className="muted">The survey is anonymous: each response is named by its number. Open one to see its answers.</p>
            <div className="scroll">
              <table className="users survey-rows">
                <thead>
                  <tr><th>Response</th><th>Received</th>{HEADLINE.map((id) => <th key={id}>{id === "price" ? "Would pay" : id.charAt(0).toUpperCase() + id.slice(1)}</th>)}<th>Answered</th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="clickrow">
                      <td><Link className="rowlink" href={`/survey/${r.id}`}>#{r.number}</Link></td>
                      <td>{short(r.createdAt)}</td>
                      {HEADLINE.map((id) => {
                        const q = question(id);
                        const ids = picked(r, q);
                        return <td key={id}>{ids.length ? ids.slice(0, 3).map((v) => <span key={v} className="tag">{labelOf(q, v).split(":")[0]}</span>) : <span className="muted">–</span>}{ids.length > 3 ? <span className="muted"> +{ids.length - 3}</span> : null}</td>;
                      })}
                      <td>{answeredCount(r)} of {QUESTIONS.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ListFooter page={page} total={all.length} pageSize={pageSize} />
          </section>
        </>
      ) : (
        <section className="card"><p className="muted">No one has filled in the survey yet.</p></section>
      )}
    </>
  );
}
