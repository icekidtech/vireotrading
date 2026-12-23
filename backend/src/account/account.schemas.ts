import { z } from 'zod';
import { THEMES } from '../users/themes.js';

export const preferencesSchema = z.object({ theme: z.enum(THEMES) });
export type PreferencesBody = z.infer<typeof preferencesSchema>;
