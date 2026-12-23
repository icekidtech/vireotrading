import { createHash } from 'node:crypto';

/**
 * A short, irreversible fingerprint of an email address. Lets the logs show that many attempts hit
 * the same account without ever writing the address itself (personal data) to a log.
 */
export function hashEmail(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 12);
}
