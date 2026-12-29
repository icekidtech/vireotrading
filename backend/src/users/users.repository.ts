import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, eq, isNull } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { legalAcceptances, users } from '../db/schema.js';
import { savedColorsSchema, styleSchema, toolPrefsSchema, type DrawingStyle, type ToolPrefs } from '../drawings/drawings.schemas.js';
import { cleanWatchlist } from '../market-data/watchlist.js';
import { cleanBookmarks } from '../playbooks/bookmarks.js';
import { DEFAULT_THEME, isTheme, type Theme } from './themes.js';

/** What the rest of the app sees of a user. The password hash never leaves this repository. */
export interface User {
  id: string;
  email: string;
  /** Their full name, or null if they have not given one yet. */
  name: string | null;
  createdAt: Date;
  /** True once the owner has proved control of the address. */
  emailVerified: boolean;
  suspended: boolean;
  /** An admin has scheduled the account for deletion: it is closed until then (or until the admin cancels). */
  closing: boolean;
  /** The colour theme the user chose. */
  theme: Theme;
  /** The user closed the "confirm your email" bar for good. */
  verifyBannerDismissed: boolean;
  /** The look the user chose for new drawings, or null for the built-in one. */
  drawingDefaults: DrawingStyle | null;
  /** Colours the user picked themselves for drawings, newest first. */
  drawingColors: string[];
  /** The tools pinned to the chart's tool rail, and the tool each group last showed. */
  toolPrefs: ToolPrefs;
  /** The markets on the dashboard watchlist, in order. */
  watchlist: string[];
  /** The playbooks the user saved. */
  playbookBookmarks: string[];
  /** The last time this account made a request (to the minute), or null if never recorded. */
  lastSeenAt: Date | null;
}

const publicColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  createdAt: users.createdAt,
  emailVerifiedAt: users.emailVerifiedAt,
  suspendedAt: users.suspendedAt,
  deleteAfter: users.deleteAfter,
  theme: users.theme,
  verifyBannerDismissedAt: users.verifyBannerDismissedAt,
  drawingDefaults: users.drawingDefaults,
  drawingColors: users.drawingColors,
  toolPrefs: users.toolPrefs,
  watchlist: users.watchlist,
  playbookBookmarks: users.playbookBookmarks,
  lastSeenAt: users.lastSeenAt,
};

function toUser(row: {
  id: string;
  email: string;
  name: string | null;
  createdAt: Date;
  emailVerifiedAt: Date | null;
  suspendedAt: Date | null;
  deleteAfter: Date | null;
  theme: string;
  verifyBannerDismissedAt: Date | null;
  drawingDefaults: Record<string, unknown> | null;
  drawingColors: string[] | null;
  toolPrefs: Record<string, unknown> | null;
  watchlist: string[] | null;
  playbookBookmarks: string[] | null;
  lastSeenAt: Date | null;
}): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.createdAt,
    emailVerified: row.emailVerifiedAt !== null,
    suspended: row.suspendedAt !== null,
    closing: row.deleteAfter !== null,
    // The column is free text; a value we no longer offer falls back to the default instead of breaking the app.
    theme: isTheme(row.theme) ? row.theme : DEFAULT_THEME,
    verifyBannerDismissed: row.verifyBannerDismissedAt !== null,
    // Stored loosely; anything that is no longer a valid style is ignored rather than breaking the page.
    drawingDefaults: styleSchema.safeParse(row.drawingDefaults).data ?? null,
    drawingColors: savedColorsSchema.safeParse(row.drawingColors ?? []).data ?? [],
    toolPrefs: toolPrefsSchema.safeParse(row.toolPrefs ?? {}).data ?? { pinned: [], last: {} },
    watchlist: cleanWatchlist(row.watchlist),
    playbookBookmarks: cleanBookmarks(row.playbookBookmarks),
    lastSeenAt: row.lastSeenAt,
  };
}

/** Drizzle wraps the driver's error: walk the causes. PostgreSQL's unique violation is 23505. */
function isUniqueViolation(error: unknown): boolean {
  for (let e = error as { code?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === '23505') return true;
  }
  return false;
}

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /** Creates the account and records what was accepted, together: neither exists without the other. */
  async create(email: string, passwordHash: string, accepted: { terms: string; privacy: string }, name: string | null = null): Promise<User> {
    try {
      const row = await this.db.transaction(async (tx) => {
        const [created] = await tx.insert(users).values({ email, passwordHash, name }).returning(publicColumns);
        await tx.insert(legalAcceptances).values([
          { userId: created!.id, document: 'terms', version: accepted.terms },
          { userId: created!.id, document: 'privacy', version: accepted.privacy },
        ]);
        return created!;
      });
      return toUser(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Email already registered');
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    // A malformed id (from a forged or old token) is simply no user, not a database error.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
    const [row] = await this.db.select(publicColumns).from(users).where(eq(users.id, id)).limit(1);
    return row ? toUser(row) : null;
  }

  /** Notes that the account is in use now. Written at most once a minute per person (the caller checks), so reading never means writing every time. */
  async touchLastSeen(id: string): Promise<void> {
    await this.db.update(users).set({ lastSeenAt: new Date() }).where(eq(users.id, id));
  }

  async findCredentials(email: string): Promise<{ user: User; passwordHash: string } | null> {
    const [row] = await this.db
      .select({ ...publicColumns, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (!row) return null;
    const { passwordHash, ...rest } = row;
    return { user: toUser(rest), passwordHash };
  }

  /** The stored email and password hash, for the password reset flow. */
  async findResetAccount(email: string): Promise<{ id: string; email: string; passwordHash: string } | null> {
    const found = await this.findCredentials(email);
    return found ? { id: found.user.id, email: found.user.email, passwordHash: found.passwordHash } : null;
  }

  /**
   * Marks the address as verified, only while the user still has that exact address.
   * False when nothing changed (unknown user, address changed since, or already verified).
   */
  async markEmailVerified(id: string, email: string): Promise<boolean> {
    const rows = await this.db
      .update(users)
      .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(users.id, id), eq(users.email, email), isNull(users.emailVerifiedAt)))
      .returning({ id: users.id });
    return rows.length === 1;
  }

  /** Saves the user's own settings. Only what is given changes. */
  async updatePreferences(
    id: string,
    changes: { theme?: Theme; verifyBannerDismissed?: true; drawingDefaults?: DrawingStyle; drawingColors?: string[]; toolPrefs?: ToolPrefs; watchlist?: string[]; playbookBookmarks?: string[] },
  ): Promise<User | null> {
    const set: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (changes.theme) set.theme = changes.theme;
    if (changes.verifyBannerDismissed) set.verifyBannerDismissedAt = new Date();
    if (changes.drawingDefaults) set.drawingDefaults = changes.drawingDefaults;
    if (changes.drawingColors) set.drawingColors = changes.drawingColors;
    if (changes.toolPrefs) set.toolPrefs = changes.toolPrefs;
    if (changes.watchlist) set.watchlist = changes.watchlist;
    if (changes.playbookBookmarks) set.playbookBookmarks = changes.playbookBookmarks;
    const [row] = await this.db.update(users).set(set).where(eq(users.id, id)).returning(publicColumns);
    return row ? toUser(row) : null;
  }

  async updateName(id: string, name: string): Promise<User | null> {
    const [row] = await this.db.update(users).set({ name, updatedAt: new Date() }).where(eq(users.id, id)).returning(publicColumns);
    return row ? toUser(row) : null;
  }

  /** Deletes the account. Everything that belongs to it (drawings, indicators, messages, sessions...) goes with it. */
  async delete(id: string): Promise<boolean> {
    const rows = await this.db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    return rows.length > 0;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, id));
  }
}
