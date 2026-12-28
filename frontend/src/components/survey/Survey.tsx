"use client";

import { useEffect, useRef, useState } from "react";
import { Bot } from "@/components/chart/Bot";
import { isAnswered, questionsFor, SCALE, toggle, toSubmit, type Answers, type Question } from "@/lib/survey";
import styles from "./survey.module.css";

/** Where a half-finished survey waits, in this browser only. */
const DRAFT_KEY = "vireo.survey.draft";
/** Long enough to see what was picked before the next question slides in. */
const ADVANCE_MS = 280;

type Stage = "start" | "asking" | "sending" | "done";

function readDraft(): Answers {
  try {
    return (JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? "null") as Answers | null) ?? {};
  } catch {
    return {};
  }
}

function keepDraft(answers: Answers | null) {
  try {
    if (answers) window.localStorage.setItem(DRAFT_KEY, JSON.stringify(answers));
    else window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage switched off: a reload starts again.
  }
}

export function Survey() {
  const [stage, setStage] = useState<Stage>("start");
  const [answers, setAnswers] = useState<Answers>({});
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [website, setWebsite] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const advance = useRef<number | undefined>(undefined);

  const questions = questionsFor(answers);
  const question = questions[Math.min(index, questions.length - 1)]!;
  const answer = answers[question.id];
  const last = index >= questions.length - 1;

  // Each new question is read out, and keyboard users start at its top.
  useEffect(() => {
    if (stage === "asking") heading.current?.focus();
  }, [stage, index]);
  useEffect(() => () => window.clearTimeout(advance.current), []);

  const set = (value: Answers[string]) => {
    const next = { ...answers, [question.id]: value };
    setAnswers(next);
    keepDraft(next);
  };

  const go = (step: number) => {
    window.clearTimeout(advance.current);
    setError(null);
    setIndex((current) => Math.max(0, current + step));
  };

  async function send() {
    setStage("sending");
    setError(null);
    const response = await fetch("/api/survey", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ answers: toSubmit(answers), website }) }).catch(() => null);
    if (response?.ok) {
      keepDraft(null);
      setStage("done");
    } else {
      setStage("asking");
      setError(response?.status === 429 ? "Lots of answers from your network just now. Try again in a while." : "Couldn't send your answers. They're still here: try again.");
    }
  }

  const next = () => (last ? send() : go(1));

  if (stage === "start") {
    return (
      <div className={styles.panel}>
        <Bot />
        <h1>Help build the chart you wish you had</h1>
        <p>We write code; you trade. About 3 minutes of tapping tells us what to build next. No account needed, and you can stay anonymous.</p>
        <button
          type="button"
          className="button"
          onClick={() => {
            setAnswers(readDraft());
            setStage("asking");
          }}
        >
          Let&apos;s go
        </button>
      </div>
    );
  }

  if (stage === "done") {
    return (
      <div className={styles.panel}>
        <div className={styles.party} aria-hidden="true">🎉</div>
        <Bot />
        <h1 role="status">Thank you, trader!</h1>
        <p>Your answers go straight to the people building Vireo.</p>
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.progress} role="progressbar" aria-label="Survey progress" aria-valuemin={1} aria-valuemax={questions.length} aria-valuenow={index + 1}>
        <span style={{ width: `${((index + 1) / questions.length) * 100}%` }} />
      </div>
      <div className={styles.host}>
        <Bot />
        <p>{question.says}</p>
      </div>

      <form
        key={question.id}
        className={styles.question}
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        <h1 ref={heading} tabIndex={-1} id="question">
          {question.title}
        </h1>
        {question.hint ? <p className={styles.hint}>{question.hint}</p> : null}
        <Choices
          question={question}
          answer={answer}
          onChange={(value) => {
            set(value);
            // One tap is the whole answer, so move on by itself (never past the end: sending is a choice).
            if (question.type === "one" && !last) {
              window.clearTimeout(advance.current);
              advance.current = window.setTimeout(() => go(1), ADVANCE_MS);
            }
          }}
        />
        <input className="visually-hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={website} onChange={(event) => setWebsite(event.target.value)} />
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
        <div className={styles.nav}>
          <button type="button" className="button buttonQuiet" disabled={index === 0} onClick={() => go(-1)}>
            Back
          </button>
          <button type="submit" className="button" disabled={stage === "sending"}>
            {last ? "Send my answers" : isAnswered(answer) ? "Next" : "Skip"}
          </button>
        </div>
      </form>
      <p className={styles.count}>
        {index + 1} of {questions.length}
      </p>
    </div>
  );
}

function Choices({ question, answer, onChange }: { question: Question; answer: Answers[string] | undefined; onChange: (value: Answers[string]) => void }) {
  if (question.type === "text") {
    return (
      <textarea className={styles.text} rows={question.id === "contact" ? 1 : 4} maxLength={question.id === "contact" ? 100 : 1000} aria-labelledby="question" placeholder={question.placeholder} value={typeof answer === "string" ? answer : ""} onChange={(event) => onChange(event.target.value)} />
    );
  }

  if (question.type === "scale") {
    return (
      <div className={styles.scale} role="group" aria-labelledby="question">
        {SCALE.map((point) => (
          <button key={point} type="button" className={styles.point} aria-pressed={answer === point} aria-label={`${point} of ${SCALE.length}`} onClick={() => onChange(point)}>
            {point}
          </button>
        ))}
        <span>{question.low}</span>
        <span>{question.high}</span>
      </div>
    );
  }

  const picked = Array.isArray(answer) ? answer : typeof answer === "string" ? [answer] : [];
  const full = question.type === "many" && question.max !== undefined && picked.length >= question.max;
  return (
    <div className={styles.options} role="group" aria-labelledby="question">
      {question.options.map((item) => {
        const on = picked.includes(item.id);
        return (
          <button key={item.id} type="button" className={styles.option} aria-pressed={on} disabled={full && !on} onClick={() => onChange(question.type === "many" ? toggle(picked, item.id, question.max) : item.id)}>
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
