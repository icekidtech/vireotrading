// Where "home" is. The marketing site is a separate app, so its address is a setting (LANDING_URL).

/** The landing page's address, or null when it is not set or is not a web address. */
export function landingUrl(value: string | undefined): string | null {
  const url = value ? URL.parse(value.trim()) : null;
  return url && (url.protocol === "http:" || url.protocol === "https:") ? url.href : null;
}
