import { eventDay, eventTime, type CalendarEvent } from "@/lib/news";
import styles from "./news.module.css";

/** Upcoming releases and decisions, grouped by day. Times are UTC, like the chart. */
export function EventList({ events }: { events: CalendarEvent[] }) {
  const rows: React.ReactNode[] = [];
  let day = "";
  for (const event of events) {
    const label = eventDay(event.at);
    if (label !== day) {
      day = label;
      rows.push(
        <li key={`day-${label}`} className={styles.eventDay} aria-hidden="true">
          {label}
        </li>,
      );
    }
    rows.push(
      <li key={event.id} className={styles.event}>
        <span className={styles.eventTime}>{eventTime(event.at).replace(" UTC", "")}</span>
        <span className={styles.eventCurrency}>{event.currency}</span>
        <span className={event.importance === "high" ? styles.high : event.importance === "medium" ? styles.medium : undefined}>
          {event.title}
          <span className="visually-hidden"> ({event.importance} impact)</span>
        </span>
      </li>,
    );
  }
  return <ul className={styles.events}>{rows}</ul>;
}
