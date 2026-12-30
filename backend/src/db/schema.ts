import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  /** Stored lower-cased; the unique index is the final guard against duplicates. */
  email: text().notNull().unique(),
  /** The person's full name, as they gave it (checked by users/names.ts). Null for accounts made before names were asked for. */
  name: text(),
  passwordHash: text('password_hash').notNull(),
  /** Set while an admin has suspended the account: it cannot sign in or use anything. */
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  /** Set when the user closed the "confirm your email" bar. They can still confirm from Settings. */
  verifyBannerDismissedAt: timestamp('verify_banner_dismissed_at', { withTimezone: true }),
  /** How new drawings look (colour, thickness, line style), if the user has chosen their own. Null: the built-in look. */
  drawingDefaults: jsonb('drawing_defaults').$type<Record<string, unknown>>(),
  /** Colours the user picked themselves for drawings, newest first, kept as extra presets. Null: none yet. */
  drawingColors: jsonb('drawing_colors').$type<string[]>(),
  /** The tools pinned to the top of the chart's tool rail, and the tool each group last showed. Null: none yet. */
  toolPrefs: jsonb('tool_prefs').$type<Record<string, unknown>>(),
  /** The markets on the user's dashboard watchlist, in order. Null: never changed, so the default list is shown. */
  watchlist: jsonb('watchlist').$type<string[]>(),
  /** The playbooks the user saved, as ids. Null: none yet. */
  playbookBookmarks: jsonb('playbook_bookmarks').$type<string[]>(),
  /** The colour theme the user chose; follows them to every device. */
  theme: text().notNull().default('teal'),
  /** Set when an admin has scheduled the account for deletion: from then it cannot be used, and when this moment passes it is deleted for good. Cleared by cancelling. */
  deleteAfter: timestamp('delete_after', { withTimezone: true }),
  /** The last time this account made a request, kept to the minute: who is online now. */
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
  /** Set when the owner proves control of the address (verification link, or a password reset link). */
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What each person agreed to, and when. Rows are only added, so the history survives new versions: this is the
 * evidence of which text somebody accepted.
 */
export const legalAcceptances = pgTable(
  'legal_acceptances',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    document: text().$type<'terms' | 'privacy'>().notNull(),
    version: text().notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('legal_acceptances_user_id_idx').on(t.userId)],
);

/** One row per refresh token. `id` is the SHA-256 of the token: the token itself is never stored. */
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: text().primaryKey(),
    familyId: text('family_id').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    familyExpiresAt: timestamp('family_expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    claims: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [
    index('refresh_tokens_user_id_idx').on(t.userId),
    index('refresh_tokens_family_id_idx').on(t.familyId),
    index('refresh_tokens_family_expires_at_idx').on(t.familyExpiresAt),
  ],
);

/**
 * Browser sessions for the auth package. The product signs in with tokens and does not create sessions
 * today; the store exists so the package runs in production without an in-memory fallback, and so
 * "sign out everywhere" covers sessions too if they are ever used.
 */
export const authSessions = pgTable(
  'auth_sessions',
  {
    id: text().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull(),
    mfa: jsonb().$type<unknown>(),
    metadata: jsonb().$type<Record<string, unknown>>(),
    extra: jsonb().$type<unknown>(),
  },
  (t) => [index('auth_sessions_user_id_idx').on(t.userId)],
);

/**
 * Things a user has drawn on a chart: lines, boxes, levels. One row each, belonging to one user and one market (all
 * timeframes share them). `kind` says what it is; `data` holds its shape (for a horizontal line, the price) and
 * `style` its look. The same rows will hold what the AI draws, so a drawing is always the user's to move or delete.
 */
export const drawings = pgTable(
  'drawings',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    symbol: text().notNull(),
    kind: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>().notNull(),
    style: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('drawings_user_symbol_idx').on(t.userId, t.symbol, t.createdAt)],
);

/**
 * Indicators a user has switched on for their charts (a moving average, and later others). They belong to the user, not
 * to a market: the same ones show on every chart. `kind` says which indicator it is, `params` holds its settings (a
 * moving average's type, period and price used) and `style` its look. The line itself is worked out from the candles
 * in the browser, so nothing about prices is stored here.
 */
export const indicators = pgTable(
  'indicators',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    params: jsonb().$type<Record<string, unknown>>().notNull(),
    style: jsonb().$type<Record<string, unknown>>().notNull(),
    /** Switched off, but kept: the settings are still there to switch back on. */
    visible: boolean().notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('indicators_user_idx').on(t.userId, t.createdAt)],
);

/**
 * Revoked refresh-token families. Kept apart from the tokens so a revocation also
 * covers a token saved after it, which the token library requires.
 */
export const revokedRefreshFamilies = pgTable('revoked_refresh_families', {
  familyId: text('family_id').primaryKey(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Single-use links mailed to a user: email verification and password reset. `id` is the SHA-256 of the
 * token, so a database leak does not leak working links.
 */
export const emailTokens = pgTable(
  'email_tokens',
  {
    id: text().primaryKey(),
    purpose: text().$type<'password-reset' | 'email-verification'>().notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The address the link was sent to; the link only works for it. */
    email: text().notNull(),
    /** Password resets: a hash of the password hash at send time, so changing the password kills older links. */
    fingerprint: text(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('email_tokens_user_purpose_idx').on(t.userId, t.purpose),
    index('email_tokens_expires_at_idx').on(t.expiresAt),
  ],
);

/**
 * One row per email a user asked us to send (for example a confirmation link). Counting recent rows is
 * how we limit requests per hour and per day. It lives in the database, so a restart cannot reset it.
 */
export const emailRequests = pgTable(
  'email_requests',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('email_requests_user_kind_created_idx').on(t.userId, t.kind, t.createdAt)],
);

export type UserRow = typeof users.$inferSelect;

/**
 * Every headline the news feeds have brought in: the permanent record that the Redis copy the pages read is built from,
 * and what "older news" and, later, the AI read. A source whose terms allow only temporary copies gets an `expiresAt`.
 */
export const newsItems = pgTable(
  'news_items',
  {
    /** A short hash of the source and the story's address, the same every time the story is seen again. */
    id: text().primaryKey(),
    source: text().notNull(),
    publisher: text().notNull(),
    title: text().notNull(),
    summary: text(),
    url: text().notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull(),
    /** Currencies and assets it is about (USD, EUR, XAU...). */
    currencies: text().array().notNull().default([]),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
    /** When the row must be deleted. Null: kept. */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (t) => [index('news_items_published_at_idx').on(t.publishedAt), index('news_items_source_published_at_idx').on(t.source, t.publishedAt)],
);

/** Scheduled economic releases and decisions, kept so past ones can be looked back on. */
export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: text().primaryKey(),
    title: text().notNull(),
    country: text().notNull(),
    currency: text().notNull(),
    at: timestamp({ withTimezone: true }).notNull(),
    importance: text().$type<'low' | 'medium' | 'high'>().notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('calendar_events_at_idx').on(t.at)],
);

/** What traders tell us: from the support page, or when the chart's helper asks how a tool went. */
export const feedback = pgTable(
  'feedback',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    source: text().$type<'form' | 'tool'>().notNull(),
    category: text(),
    tool: text(),
    rating: text().$type<'up' | 'down'>(),
    message: text(),
    /** When someone on the team marked it dealt with. */
    handledAt: timestamp('handled_at', { withTimezone: true }),
    /** The team's answer to this feedback, shown to the person under it on their Support page. It is not part of any support chat. */
    reply: text(),
    /** When the team last answered this feedback. */
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('feedback_created_at_idx').on(t.createdAt)],
);

/** One conversation per person with the team, a row per message. */
/**
 * A support ticket: one problem a person needs help with, from the first message to the answer. It is open while it is being worked on and
 * resolved when it is solved (by the team, or by the person); a resolved ticket is closed (no more messages) but stays in the person's past
 * tickets, where they can still open and read it. A new problem is a new ticket.
 */
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** The short number people and the team use to talk about a ticket: #1042. */
    number: integer().generatedAlwaysAsIdentity().notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subject: text().notNull(),
    status: text().$type<'open' | 'resolved'>().notNull().default('open'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    /** Who closed it. */
    resolvedBy: text('resolved_by').$type<'team' | 'person'>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** The last message, or the last change of status. */
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('support_tickets_user_id_created_at_idx').on(t.userId, t.createdAt), index('support_tickets_status_updated_at_idx').on(t.status, t.updatedAt)],
);

export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The ticket this message is part of. */
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    fromTeam: boolean('from_team').notNull().default(false),
    body: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('support_messages_user_id_created_at_idx').on(t.userId, t.createdAt), index('support_messages_ticket_id_created_at_idx').on(t.ticketId, t.createdAt)],
);

/** Notes the team writes to itself about a ticket. The person never sees them. */
export const supportNotes = pgTable(
  'support_notes',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'cascade' }),
    /** Who wrote it, as an email: it stays meaningful if that admin is deleted. */
    adminEmail: text('admin_email').notNull(),
    body: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('support_notes_ticket_id_created_at_idx').on(t.ticketId, t.createdAt)],
);

/** Messages from the public contact page: from people who may have no account, so they are answered by email. */
export const contactMessages = pgTable(
  'contact_messages',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    email: text().notNull(),
    message: text().notNull(),
    handledAt: timestamp('handled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('contact_messages_created_at_idx').on(t.createdAt)],
);

/** One filled-in trader survey. No account is needed; `answers` is keyed by the question ids the app asks. */
export const surveyResponses = pgTable(
  'survey_responses',
  {
    id: uuid().primaryKey().defaultRandom(),
    answers: jsonb().$type<Record<string, string | string[] | number>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('survey_responses_created_at_idx').on(t.createdAt)],
);

/** What admins did, and to whom. Rows are only added, and outlive both the admin's account and the thing acted on. */
export const adminActions = pgTable(
  'admin_actions',
  {
    id: uuid().primaryKey().defaultRandom(),
    adminEmail: text('admin_email').notNull(),
    action: text().notNull(),
    /** Who or what it was done to, in words that still mean something after it is deleted (an email address). */
    target: text(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('admin_actions_created_at_idx').on(t.createdAt)],
);

/**
 * Named sets of permissions that the super admin makes once and gives to several admins (for example "Support": read and reply
 * in the chat). An admin's permissions are their role's plus any extra ones ticked for them alone.
 */
export const adminRoles = pgTable(
  'admin_roles',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Stored as typed; the unique index on lower(name) stops two roles that differ only by capital letters. */
    name: text().notNull(),
    permissions: text().array().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex('admin_roles_name_idx').on(sql`lower(${t.name})`)],
);

/**
 * The people who run the product. A different kind of account from `users`, in a different table with its own sessions: an admin's
 * email and password open nothing in the product, and a trader's open nothing here. Only the super admin, made by a script run on a
 * trusted computer (scripts/super-admin.mjs), can create the others.
 */
export const admins = pgTable('admins', {
  id: uuid().primaryKey().defaultRandom(),
  /** Stored lower-cased. */
  email: text().notNull().unique(),
  name: text().notNull(),
  /** Null until the person accepts their invitation and chooses a password. */
  passwordHash: text('password_hash'),
  /** The super admin can do everything, including managing the other admins. There is no way to become one except the script. */
  isSuper: boolean('is_super').notNull().default(false),
  roleId: uuid('role_id').references(() => adminRoles.id, {
    onDelete: 'restrict',
  }),
  /** Permissions ticked for this person alone, on top of their role's. */
  extraPermissions: text('extra_permissions').array().notNull().default([]),
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  /** Wrong passwords in a row; reset by a correct one. */
  failedSignIns: integer('failed_sign_ins').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  lastSignInAt: timestamp('last_sign_in_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** One signed-in admin browser. Only a hash of the token is kept, so a copy of this table cannot be used to sign in. */
export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /** The most the session can last, however busy. */
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('admin_sessions_admin_id_idx').on(t.adminId)],
);

/** The emailed link that lets a new admin (or one who lost access) choose a password. Single use, and only its hash is kept. */
export const adminInvites = pgTable(
  'admin_invites',
  {
    id: uuid().primaryKey().defaultRandom(),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('admin_invites_admin_id_idx').on(t.adminId)],
);

/**
 * What accounts did, one short line each, for the admin dashboard's live feed ("Ada signed in"). Only the kind of thing and who: never
 * a message, a password, an address or anything typed. Old rows are removed after 30 days. The person is cleared if the account goes.
 */
export const activityEvents = pgTable(
  'activity_events',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    kind: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('activity_events_created_at_idx').on(t.createdAt)],
);
