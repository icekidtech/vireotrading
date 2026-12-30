// What the backend's /admin routes answer. Dates arrive as ISO strings.

export interface Admin {
  id: string;
  email: string;
  name: string;
  isSuper: boolean;
  roleName: string | null;
  permissions: string[];
  /** What is waiting for the team, for the menu badges (only the kinds this admin may read are counted). */
  waiting: { chats: number; feedback: number; contacts: number };
}

export interface TeamAdmin {
  id: string;
  email: string;
  name: string;
  isSuper: boolean;
  status: "active" | "invited" | "suspended";
  roleId: string | null;
  roleName: string | null;
  extraPermissions: string[];
  permissions: string[];
  lastSignInAt: string | null;
  createdAt: string;
}

export interface RoleInfo {
  id: string;
  name: string;
  permissions: string[];
  members: number;
}

export interface PermissionInfo {
  id: string;
  description: string;
}

export interface Page {
  total: number;
  pageSize: number;
}

export interface Account {
  id: string;
  email: string;
  name: string | null;
  emailVerifiedAt: string | null;
  suspendedAt: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  /** Made a request in the last five minutes. Only the users list says; the detail page does not. */
  online?: boolean;
  /** When an account scheduled for deletion will go, or null. */
  deleteAfter?: string | null;
}

export interface UserStats {
  total: number;
  confirmed: number;
  unconfirmed: number;
  suspended: number;
  online: number;
  newThisWeek: number;
}

export interface AccountDetail {
  user: Account;
  lastSeenAt: string | null;
  drawings: { symbol: string; n: number }[];
  tools: { kind: string; n: number }[];
  indicators: number;
  tickets: { id: string; number: number; subject: string; status: "open" | "resolved"; updatedAt: string }[];
  feedbackSent: number;
  sessions: number;
  watchlist: number;
  playbooks: number;
  theme: string | null;
  deletesInDays: number | null;
  accepted: { document: string; version: string; acceptedAt: string }[];
  feedback: { id: string; tool: string | null; rating: "up" | "down" | null; category: string | null; message: string | null; createdAt: string }[];
  activity: { id: string; kind: string; createdAt: string }[];
}

export interface Overview {
  accounts: { total: number; confirmed: number; suspended: number; onlineNow: number; activeThisWeek: number };
  drawings: { total: number; people: number };
  indicators: number;
  waiting: { chats: number; feedback: number; contacts: number };
  surveys: number;
  signups: { day: string; n: number }[];
  tools: { kind: string; n: number }[];
}

export type TicketStatus = "waiting" | "answered" | "resolved";

export interface Ticket {
  id: string;
  number: number;
  subject: string;
  status: TicketStatus;
  userId: string;
  email: string;
  name: string | null;
  fromTeam: boolean;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface TicketDetail {
  ticket: { id: string; number: number; subject: string; status: TicketStatus; open: boolean; createdAt: string; resolvedAt: string | null; resolvedBy: "team" | "person" | null };
  person: {
    id: string;
    email: string;
    name: string | null;
    createdAt: string;
    emailVerifiedAt: string | null;
    suspendedAt: string | null;
    lastSeenAt: string | null;
    online: boolean;
  };
  messages: ChatMessage[];
  messageCount: number;
  notes: { id: string; adminEmail: string; body: string; createdAt: string }[];
  otherTickets: { id: string; number: number; subject: string; status: "open" | "resolved" }[];
}

export interface ChatMessage {
  id: string;
  fromTeam: boolean;
  body: string;
  createdAt: string;
}

export interface FeedbackItem {
  id: string;
  userId: string;
  email: string;
  name: string | null;
  source: "form" | "tool";
  category: string | null;
  tool: string | null;
  rating: "up" | "down" | null;
  message: string | null;
  handledAt: string | null;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface Contact {
  id: string;
  name: string;
  email: string;
  message: string;
  handledAt: string | null;
  createdAt: string;
}

export interface SurveyResponse {
  id: string;
  answers: Record<string, string | string[] | number>;
  createdAt: string;
}

export interface SystemStatus {
  uptimeSeconds: number;
  environment: string;
  database: boolean;
  cache: boolean;
  email: boolean;
  ai: Record<string, boolean>;
  marketData: Record<string, boolean>;
  teamEmails: number;
  news: { items: number; lastFetchedAt: string | null };
}

export interface ActivityEntry {
  id: string;
  adminEmail: string;
  action: string;
  target: string | null;
  createdAt: string;
}

export interface ActivityList extends Page {
  actions: ActivityEntry[];
  stats: { today: number; week: number; activeAdmins: number };
  admins: string[];
}

export interface LiveEvent {
  id: string;
  kind: string;
  createdAt: string;
  userId: string | null;
  email: string | null;
  name: string | null;
}

export interface FeedbackList extends Page {
  feedback: FeedbackItem[];
  ratings: { tool: string; rating: "up" | "down"; n: number }[];
  stats: { total: number; open: number; handled: number; up: number; down: number };
}
