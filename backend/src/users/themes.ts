/** The colour themes a user can choose. Keep in step with the frontend. */
export const THEMES = ['teal', 'navy', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const DEFAULT_THEME: Theme = 'teal';

export function isTheme(value: string): value is Theme {
  return (THEMES as readonly string[]).includes(value);
}
