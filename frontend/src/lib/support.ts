import { z } from "zod";
import { INDICATOR_NAMES, type IndicatorKind } from "./indicators";
import { TOOL_GROUPS } from "./tool-groups";

export const MAX_MESSAGE_LENGTH = 2000;

export const CATEGORIES = [
  { id: "idea", label: "An idea" },
  { id: "problem", label: "Something is wrong" },
  { id: "question", label: "A question" },
  { id: "other", label: "Something else" },
] as const;

export const feedbackSchema = z.object({
  source: z.enum(["form", "tool"]),
  category: z.enum(["idea", "problem", "question", "other"]).optional(),
  tool: z.string().regex(/^[a-z0-9:-]{2,40}$/).optional(),
  rating: z.enum(["up", "down"]).optional(),
  message: z.string().trim().max(MAX_MESSAGE_LENGTH).optional(),
});
export type Feedback = z.infer<typeof feedbackSchema>;

export const messageSchema = z.object({ body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) });

export const MAX_SUBJECT_LENGTH = 120;
/** A new ticket: a short title and the first message. */
export const createTicketSchema = z.object({ subject: z.string().trim().min(3).max(MAX_SUBJECT_LENGTH), body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH) });
export const idSchema = z.uuid();

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().pipe(z.email().max(254)),
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  website: z.string().max(200).optional(),
});

/** Where people can write to us without using the app. */
export const SUPPORT_EMAIL = "info@vireofinance.app";

const chatMessageSchema = z.object({ id: z.string(), fromTeam: z.boolean(), body: z.string(), createdAt: z.string() });
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export const chatSchema = z.object({ messages: z.array(chatMessageSchema) });

const ticketSummarySchema = z.object({
  id: z.string(),
  number: z.number(),
  subject: z.string(),
  status: z.enum(["open", "resolved"]),
  createdAt: z.string(),
  updatedAt: z.string(),
  resolvedAt: z.string().nullable(),
  lastBody: z.string(),
  teamReplied: z.boolean(),
});
export type TicketSummary = z.infer<typeof ticketSummarySchema>;
export const ticketsSchema = z.object({ tickets: z.array(ticketSummarySchema) });

/** One ticket with everything said in it. */
export const ticketThreadSchema = z.object({
  ticket: z.object({ id: z.string(), number: z.number(), subject: z.string(), status: z.enum(["open", "resolved"]), createdAt: z.string(), resolvedAt: z.string().nullable(), resolvedBy: z.enum(["team", "person"]).nullable() }),
  messages: z.array(chatMessageSchema),
});
export type TicketThread = z.infer<typeof ticketThreadSchema>;

/** What the person has sent as feedback, and the team's answer to it where there is one. */
const myFeedbackItemSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  category: z.string().nullable(),
  tool: z.string().nullable(),
  rating: z.enum(["up", "down"]).nullable(),
  message: z.string().nullable(),
  reply: z.string().nullable(),
  repliedAt: z.string().nullable(),
});
export type MyFeedbackItem = z.infer<typeof myFeedbackItemSchema>;
export const myFeedbackSchema = z.object({ feedback: z.array(myFeedbackItemSchema) });

const AI_TOOLS: Record<string, string> = { "ai-marks": "AI suggestions", "ai-ask": "Ask the AI" };
const WORDS: Record<string, string> = { fib: "Fibonacci", fvg: "Fair value gap" };

/** A tool's id in words: `fib-retracement` is "Fibonacci retracement". */
export function toolLabel(tool: string): string {
  if (AI_TOOLS[tool]) return AI_TOOLS[tool];
  if (tool.startsWith("indicator:")) return INDICATOR_NAMES[tool.slice(10) as IndicatorKind]?.name ?? tool;
  const words = tool.split("-").map((word) => WORDS[word] ?? word).join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Everything feedback can be about, for the list on the form. */
export const ALL_TOOLS: readonly string[] = [...TOOL_GROUPS.flatMap((group) => group.tools), ...Object.keys(INDICATOR_NAMES).map((kind) => `indicator:${kind}`), ...Object.keys(AI_TOOLS)];

/** The WhatsApp chat link for a number written any usual way, with its country code. Null when it is not a number. */
export function whatsappLink(number: string | undefined): string | null {
  if (!number || !/^\+?[\d\s().-]+$/.test(number.trim())) return null;
  const digits = number.replace(/\D/g, "");
  // Country code and number: never a leading 0, which is how a local number is written.
  return /^[1-9]\d{7,14}$/.test(digits) ? `https://wa.me/${digits}` : null;
}

/** Sends to one of this app's own routes. Returns the answer, or throws with words fit to show. */
export async function supportRequest(path: string, body?: unknown, keepalive = false): Promise<unknown> {
  const response = await fetch(`/api/support/${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
  if (response.status === 429) throw new Error("That is a lot at once. Try again in a while.");
  // A refusal with a reason the person can act on (5 open tickets, or a ticket that is already solved).
  if (response.status === 409) throw new Error(((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? "That cannot be done right now.");
  if (!response.ok) throw new Error("Couldn't reach support just now. Try again in a moment.");
  return response.status === 204 ? null : response.json();
}
