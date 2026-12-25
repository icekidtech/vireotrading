import { z } from 'zod';
import { PLAYBOOKS } from './playbooks.content.js';
import { playbookIdSchema } from './playbooks.schemas.js';

/** Most playbooks one person can save. */
export const MAX_BOOKMARKS = 50;

const KNOWN = new Set(PLAYBOOKS.map((playbook) => playbook.id));

/** The playbooks a person saved, as ids: no repeats, and any that no longer exist dropped. */
export const bookmarksSchema = z
  .array(playbookIdSchema)
  .max(MAX_BOOKMARKS)
  .transform((ids) => [...new Set(ids)].filter((id) => KNOWN.has(id)));

/** What is stored, as a list; nothing valid stored is an empty list. */
export function cleanBookmarks(raw: unknown): string[] {
  const parsed = bookmarksSchema.safeParse(raw ?? []);
  return parsed.success ? parsed.data : [];
}
