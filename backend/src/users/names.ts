/**
 * What a person may be called on their account, and what they may not.
 *
 * A name is shown to the team and, later, to other people, so it must not let anyone pass for the product or its staff
 * ("Admin", "Vireo Support"), look like a link or an address, or hide behind look-alike letters. The rules below are
 * constants on purpose: to block another word, add it to a list.
 */

export const NAME_MIN_LETTERS = 2;
export const NAME_MAX_LENGTH = 60;
export const NAME_MAX_WORDS = 6;

/** Names that can never be a person's whole name: roles, system words and placeholders. Compared with spaces and punctuation removed. */
export const RESERVED_NAMES: ReadonlySet<string> = new Set([
  // roles and authority
  'admin', 'admins', 'administrator', 'administrators', 'sysadmin', 'superuser', 'root', 'moderator', 'moderators', 'mod', 'mods',
  'staff', 'team', 'owner', 'official', 'support', 'helpdesk', 'help', 'service', 'services', 'security', 'billing', 'sales', 'finance',
  'manager', 'management', 'president', 'ceo', 'cto', 'cfo', 'founder', 'cofounder',
  // system words
  'system', 'bot', 'robot', 'api', 'null', 'nil', 'none', 'undefined', 'void', 'nan', 'default',
  // mail roles
  'info', 'contact', 'mail', 'email', 'postmaster', 'webmaster', 'hostmaster', 'abuse', 'noreply', 'donotreply',
  // placeholders
  'anonymous', 'anon', 'unknown', 'user', 'username', 'guest', 'test', 'tester', 'demo', 'example', 'sample', 'name', 'fullname',
]);

/** A word that gives a name official-sounding authority wherever it appears in it: "Joe Administrator", "Support Anna". */
export const AUTHORITY_WORDS: ReadonlySet<string> = new Set(['admin', 'administrator', 'sysadmin', 'superuser', 'moderator', 'staff', 'official', 'support', 'helpdesk']);

/**
 * The product's own names. A name with one in a word is refused ("Vireo", "VireoTeam"), and so is one spelled across words
 * that start at a word's beginning ("V i r e o", "Vi Reo"). A name that only runs into one by accident, where one word ends
 * and the next begins ("Ravi Reo"), is fine.
 */
export const BRAND_WORDS: readonly string[] = ['vireo'];

/** Capital letters from other alphabets that look like Latin ones. They are mapped before lower-casing, which would turn them into different letters. */
const CAPITAL_LOOK_ALIKES: Record<string, string> = {
  А: 'a', В: 'b', Е: 'e', К: 'k', М: 'm', Н: 'h', О: 'o', Р: 'p', С: 'c', Т: 't', У: 'y', Х: 'x', І: 'i', Ј: 'j', Ѕ: 's',
  Α: 'a', Β: 'b', Ε: 'e', Ζ: 'z', Η: 'h', Ι: 'i', Κ: 'k', Μ: 'm', Ν: 'n', Ο: 'o', Ρ: 'p', Τ: 't', Υ: 'y', Χ: 'x',
};

/** Small letters from other alphabets that look like Latin ones, so "аdmin" (with a Cyrillic а) is read as "admin". */
const LOOK_ALIKES: Record<string, string> = {
  а: 'a', в: 'b', е: 'e', к: 'k', м: 'm', н: 'h', о: 'o', р: 'p', с: 'c', т: 't', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ɡ: 'g', ո: 'n', ս: 'u',
  α: 'a', β: 'b', ε: 'e', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', γ: 'y', η: 'n',
};

export type NameProblem = 'empty' | 'too-short' | 'too-long' | 'too-many-words' | 'characters' | 'not-available';

export const NAME_MESSAGES: Record<NameProblem, string> = {
  empty: 'Enter your name.',
  'too-short': `Use at least ${NAME_MIN_LETTERS} letters.`,
  'too-long': `Use at most ${NAME_MAX_LENGTH} characters.`,
  'too-many-words': `Use at most ${NAME_MAX_WORDS} words.`,
  characters: 'Use letters, spaces, hyphens and apostrophes only.',
  // Deliberately plain: it does not say which rule it was, so the lists are not a guide to getting round them.
  'not-available': "That name isn't available. Please use your own name.",
};

export type NameCheck = { ok: true; name: string } | { ok: false; problem: NameProblem; message: string };

const fail = (problem: NameProblem): NameCheck => ({ ok: false, problem, message: NAME_MESSAGES[problem] });

/** Letters, marks, spaces, and the few marks names use: hyphen, apostrophe, full stop. */
const ALLOWED = /^[\p{L}\p{M} .'’-]+$/u;

/** The text reduced to plain lower-case letters: accents removed, look-alike letters mapped, everything else dropped. */
export function skeleton(text: string): string {
  const stripped = Array.from(text.normalize('NFKD').replace(/\p{M}/gu, '')).map((char) => CAPITAL_LOOK_ALIKES[char] ?? char).join('');
  return Array.from(stripped.toLowerCase()).map((char) => LOOK_ALIKES[char] ?? char).join('');
}

const wordsOf = (text: string) => text.split(/[ .'’-]+/u).filter(Boolean);

/** Whether the words carry the product's name: inside one word, or spelled out from the start of a word across the next ones. */
function hasBrand(words: string[]): boolean {
  const letters = words.map((word) => word.replace(/[^a-z]/g, ''));
  return letters.some((word, index) => BRAND_WORDS.some((brand) => word.includes(brand) || letters.slice(index).join('').startsWith(brand)));
}

export function checkName(raw: string): NameCheck {
  const name = raw.normalize('NFC').replace(/[\s\u00a0]+/gu, ' ').trim();
  if (name.length === 0) return fail('empty');
  if (name.length > NAME_MAX_LENGTH) return fail('too-long');
  if (!ALLOWED.test(name)) return fail('characters');

  const letters = Array.from(name).filter((char) => /\p{L}/u.test(char));
  if (letters.length < NAME_MIN_LETTERS) return fail('too-short');
  // Spam and tricks: a letter repeated again and again, or a pile of combining marks on one letter.
  if (/(\p{L})\1{4,}/u.test(name) || /\p{M}{3,}/u.test(name) || /[-'’.]{2,}/u.test(name)) return fail('characters');
  if (wordsOf(name).length > NAME_MAX_WORDS) return fail('too-many-words');

  // A word that mixes Latin letters with Cyrillic or Greek ones is a disguise, not a name.
  for (const word of wordsOf(name)) {
    if (/\p{Script=Latin}/u.test(word) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word)) return fail('not-available');
  }
  // Something that looks like a web address.
  if (/www\.|https?:|\.(com|net|org|io|app|co|me|xyz|info)\b/iu.test(name)) return fail('not-available');

  const plain = skeleton(name);
  const compact = plain.replace(/[^a-z]/g, '');
  if (RESERVED_NAMES.has(compact)) return fail('not-available');
  if (hasBrand(wordsOf(plain))) return fail('not-available');
  if (wordsOf(plain).some((word) => AUTHORITY_WORDS.has(word.replace(/[^a-z]/g, '')))) return fail('not-available');
  // The same words with the gaps closed up or spread out: "a d m i n", "ad-min", "A.D.M.I.N".
  if (AUTHORITY_WORDS.has(compact)) return fail('not-available');

  return { ok: true, name };
}
