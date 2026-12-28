import { describe, expect, it } from 'vitest';
import { checkName, NAME_MAX_LENGTH, skeleton } from './names.js';

const problem = (raw: string) => {
  const result = checkName(raw);
  return result.ok ? null : result.problem;
};

describe('names that are fine', () => {
  it.each(['Ada Lovelace', 'Ngozi', 'Jean-Luc Picard', "Shaun O'Brien", 'Zoë Müller', '李雷', 'José María Álvarez', 'Anne Marie van der Berg', 'J. R. R. Tolkien', 'Joe Root', 'Abdul Rahman', 'Chidi Okeke-Nwosu', 'Amélie', 'Мария Иванова', 'محمد علي'])('accepts %s', (name) => {
    const result = checkName(name);
    expect(result.ok, name).toBe(true);
  });

  it('tidies the spaces and keeps the rest as written', () => {
    expect(checkName('  Ada   \u00a0 Lovelace ')).toEqual({ ok: true, name: 'Ada Lovelace' });
    expect(checkName('Zoe\u0308 Mu\u0308ller')).toEqual({ ok: true, name: 'Zoë Müller' }); // the accents are put together
  });
});

describe('names that are too short', () => {
  it.each(['A', 'x', '李', 'Ö', ' B ', '--', "''", '. .'])('says to use at least 2 letters for %j, not that the characters are wrong', (name) => {
    expect(problem(name)).toBe('too-short');
    const result = checkName(name);
    expect(result.ok ? '' : result.message).toBe('Use at least 2 letters.');
  });

  it('counts the letters of the whole name, so two short words or one short word both pass', () => {
    for (const name of ['Al', 'Bo', 'Li', '李雷', 'A B', 'Jo Li']) expect(checkName(name).ok, name).toBe(true);
  });
});

describe('the product name', () => {
  it.each(['Ravi Reo', 'Avi Reo', 'Davi Reo', 'Ravi Reon', "Oliva Vi'Reo".replace('Vi\'Reo', 'Reo')])('is not found where two words only happen to meet: %s', (name) => {
    expect(checkName(name).ok, name).toBe(true);
  });

  it.each(['Vireo', 'VIREO', 'VireoTeam', 'xVireox', 'Anna Vireo', 'My Vireo Account', 'V I R E O', 'V.i.r.e.o', 'Vi Reo', 'Vi-reo', 'Vir Eo Anna', 'Vіreo'])('is found, however it is written: %s', (name) => {
    expect(problem(name), name).toBe('not-available');
  });
});

describe('names that are not allowed', () => {
  it('refuses empty names and names that are too long or have too many words', () => {
    expect(problem('')).toBe('empty');
    expect(problem('   \n ')).toBe('empty');
    expect(problem('a'.repeat(NAME_MAX_LENGTH + 1))).toBe('too-long');
    expect(problem('One Two Three Four Five Six Seven')).toBe('too-many-words');
  });

  it.each(['Ada2', 'Ada_L', 'Ada!', 'ada@example.com', '<script>alert(1)</script>', 'Ada\u200bLovelace', 'Ad\u0000a', 'Ada--Lovelace', 'aaaaaa', 'Ada\u0301\u0302\u0303\u0304 Lovelace'])('refuses the characters in %j', (name) => {
    expect(problem(name), name).toBe('characters');
  });

  it.each(['Admin', 'ADMIN', 'administrator', 'a d m i n', 'A.d.m.i.n', 'ad-min', "ad'min", 'Ádmin', 'Аdmin', 'Ꭺdmin'.replace('Ꭺ', 'А'), 'Root', 'System', 'Support', 'Support Team', 'Vireo', 'VireoTeam', 'Vireo Support', 'Anna Vireo', 'Moderator Joe', 'Joe Administrator', 'Official Account', 'Staff', 'John Staff', 'Test', 'Guest', 'Null', 'undefined', 'No Reply', 'Do Not Reply', 'Help Desk', 'CEO', 'sysadmin', 'Super User'.replace('Super User', 'Superuser')])('does not allow %s', (name) => {
    expect(problem(name), name).toBe('not-available');
  });

  it('does not allow a web address, or letters from two alphabets in one word', () => {
    expect(problem('www.evil.com')).toBe('not-available');
    expect(problem('Free Money.com')).toBe('not-available');
    expect(problem('https://evil')).toBe('characters'); // a colon or slash is not part of a name
    expect(problem('Ad\u043cin')).toBe('not-available'); // Latin letters with one Cyrillic м
  });

  it('says plainly what is wrong, and never which rule a blocked name broke', () => {
    const blocked = checkName('Admin');
    expect(blocked.ok ? '' : blocked.message).toBe("That name isn't available. Please use your own name.");
    expect(JSON.stringify(blocked)).not.toMatch(/reserved|blocklist|admin/i);
  });
});

describe('skeleton', () => {
  it('reduces a name to plain letters, so look-alikes and accents cannot hide a word', () => {
    expect(skeleton('Аdmіn')).toBe('admin');
    expect(skeleton('Ádmín')).toBe('admin');
    expect(skeleton('ΑDΜΙΝ')).toBe('admin'); // Greek capitals Alpha, Mu, Iota, Nu
    expect(skeleton('АDMIN')).toBe('admin'); // a Cyrillic capital А
  });
});
