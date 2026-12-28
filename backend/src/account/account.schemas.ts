import { z } from 'zod';
import { savedColorsSchema, styleSchema, toolPrefsSchema } from '../drawings/drawings.schemas.js';
import { watchlistSchema } from '../market-data/watchlist.js';
import { bookmarksSchema } from '../playbooks/bookmarks.js';
import { THEMES } from '../users/themes.js';

export const preferencesSchema = z
  .object({
    theme: z.enum(THEMES).optional(),
    /** Closing the "confirm your email" bar. Only ever set to true: it is not undone here. */
    verifyBannerDismissed: z.literal(true).optional(),
    /** The look of new drawings: colour, thickness, line style. */
    drawingDefaults: styleSchema.optional(),
    /** The colours the user picked themselves, kept as presets. May be empty (to clear them). */
    drawingColors: savedColorsSchema.optional(),
    /** The tools pinned to the chart's tool rail, and the tool each group last showed. */
    toolPrefs: toolPrefsSchema.optional(),
    /** The markets on the dashboard watchlist, in order. May be empty. */
    watchlist: watchlistSchema.optional(),
    /** The playbooks the user saved, as ids. May be empty. */
    playbookBookmarks: bookmarksSchema.optional(),
  })
  .refine((value) => value.theme !== undefined || value.verifyBannerDismissed !== undefined || value.drawingDefaults !== undefined || value.drawingColors !== undefined || value.toolPrefs !== undefined || value.watchlist !== undefined || value.playbookBookmarks !== undefined, {
    message: 'Send at least one setting to change',
  });
export type PreferencesBody = z.infer<typeof preferencesSchema>;

export const profileSchema = z.object({ name: z.string().max(200) });
export type ProfileBody = z.infer<typeof profileSchema>;
