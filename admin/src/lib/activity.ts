import type { LiveEvent } from "./types";

const WHAT: Record<string, string> = {
  signed_up: "created an account",
  signed_in: "signed in",
  changed_password: "changed their password",
  reset_password: "reset their password",
  confirmed_email: "confirmed their email",
  deleted_account: "deleted their account",
  opened_ticket: "opened a support ticket",
  sent_chat: "wrote in a support ticket",
  sent_feedback: "sent feedback",
  sent_contact: "sent a message from the contact form",
  took_survey: "took the survey",
};

/** How much attention a line deserves: good news, a change to watch, or just something happening. */
export const TONE: Record<string, "good" | "warn" | "plain"> = {
  signed_up: "good",
  confirmed_email: "good",
  changed_password: "warn",
  reset_password: "warn",
  deleted_account: "warn",
};

/** "Ada Lovelace signed in". Visitors (the contact form, the survey) have no account, and an account that has since been deleted has no name. */
export function describe(event: LiveEvent): { who: string; what: string } {
  const what = WHAT[event.kind] ?? event.kind.replaceAll("_", " ");
  if (event.userId && (event.name || event.email)) return { who: event.name ?? event.email!, what };
  const visitor = event.kind === "sent_contact" || event.kind === "took_survey";
  return { who: visitor ? "A visitor" : "A deleted account", what };
}
