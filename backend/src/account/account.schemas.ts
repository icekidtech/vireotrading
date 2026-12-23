import { z } from 'zod';
import { THEMES } from '../users/themes.js';

export const preferencesSchema = z
  .object({
    theme: z.enum(THEMES).optional(),
    /** Closing the "confirm your email" bar. Only ever set to true: it is not undone here. */
    verifyBannerDismissed: z.literal(true).optional(),
  })
  .refine((value) => value.theme !== undefined || value.verifyBannerDismissed !== undefined, {
    message: 'Send at least one setting to change',
  });
export type PreferencesBody = z.infer<typeof preferencesSchema>;
