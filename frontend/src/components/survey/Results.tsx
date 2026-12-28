import { QUESTIONS, SCALE, type Answers } from "@/lib/survey";
import styles from "../support/support.module.css";

export interface SurveyResponse {
  id: string;
  answers: Answers;
  createdAt: string;
}

/** Each question with how often each answer was picked, or what people wrote. */
export function Results({ responses }: { responses: SurveyResponse[] }) {
  return (
    <div className={styles.inbox}>
      {QUESTIONS.map((question) => {
        const given = responses.map((r) => r.answers[question.id]).filter((a) => a !== undefined);
        return (
          <section key={question.id} className={styles.card} aria-label={question.title}>
            <h2>{question.title}</h2>
            <p className={styles.quiet}>{given.length === 1 ? "1 answer" : `${given.length} answers`}</p>
            {question.type === "text" ? (
              <ul className={styles.feedback}>
                {given.map((answer, i) => (
                  <li key={i}>
                    <p>{String(answer)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <ul className={styles.bars}>
                {(question.type === "scale" ? SCALE.map((point) => ({ id: point, label: point === 1 ? `1: ${question.low}` : point === SCALE.length ? `${point}: ${question.high}` : String(point) })) : question.options).map((choice) => {
                  const count = given.filter((a) => (Array.isArray(a) ? a.includes(String(choice.id)) : a === choice.id)).length;
                  return (
                    <li key={choice.id}>
                      <span>{choice.label}</span>
                      <b>{count}</b>
                      <meter min={0} max={given.length || 1} value={count} aria-hidden="true" />
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
