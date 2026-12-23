import { isIP } from 'node:net';

/**
 * Whether mail servers and readers on the internet can reach this address. Gmail and other
 * clients fetch email images through their own servers, so localhost or a private address can
 * never load, however correct the link is.
 */
export function isPubliclyReachable(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (isIP(host)) return false; // a bare address is a private or test setup, never a brand's public site
  return host.includes('.');
}

/** The logo's path on the product app, which serves it from its public folder. */
export const HOSTED_LOGO_PATH = '/brand/vireo-mark.png';

/**
 * Where the email's logo image comes from:
 *  - when the app is public (https): the app's own copy, the standard, most widely supported way;
 *  - otherwise (local development, staging behind a VPN): a small copy embedded in the email itself,
 *    so the logo still shows in readers that allow embedded images. Gmail does not, so a local test
 *    email opened in Gmail shows the text brand name only. That is expected and goes away once deployed.
 */
export function chooseLogoSource(appUrl: string, embedded: string): { src: string; hosted: boolean } {
  return isPubliclyReachable(appUrl)
    ? { src: `${appUrl.replace(/\/+$/, '')}${HOSTED_LOGO_PATH}`, hosted: true }
    : { src: embedded, hosted: false };
}
