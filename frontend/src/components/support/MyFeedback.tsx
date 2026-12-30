import { toolLabel, type MyFeedbackItem } from "@/lib/support";
import styles from "./support.module.css";

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/** What the person has sent as feedback, and the team's answer where there is one. Feedback is not a ticket: this is its own list. */
export function MyFeedback({ items }: { items: MyFeedbackItem[] }) {
  if (items.length === 0) return null;
  return (
    <section className={styles.card} aria-labelledby="my-feedback-title">
      <h2 id="my-feedback-title">Your feedback</h2>
      <p className={styles.quiet}>What you have told us, and what the team said back.</p>
      <div>
        {items.map((item) => (
          <article key={item.id} className={styles.feedbackItem}>
            <span className={styles.ticketMeta}>
              {date(item.createdAt)}
              {item.tool ? ` · ${toolLabel(item.tool)}` : ""}
              {item.rating ? ` · ${item.rating === "up" ? "Good" : "Not good"}` : ""}
            </span>
            <p>{item.message ?? "You rated this tool."}</p>
            {item.reply ? (
              <div className={styles.answer}>
                <strong>Answer from the Vireo team{item.repliedAt ? `, ${date(item.repliedAt)}` : ""}</strong>
                <p>{item.reply}</p>
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
