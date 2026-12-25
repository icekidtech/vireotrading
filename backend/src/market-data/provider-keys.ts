import type { KeySlot } from './providers/twelvedata.provider.js';

/** How many Twelve Data keys the app can take: TWELVE_DATA_API_KEY, TWELVE_DATA_API_KEY_2 and TWELVE_DATA_API_KEY_3. */
export const TWELVE_DATA_KEY_SLOTS = 3;

export interface TwelveDataKeyEnv {
  TWELVE_DATA_API_KEY?: string;
  TWELVE_DATA_API_KEY_2?: string;
  TWELVE_DATA_API_KEY_3?: string;
}

/** The keys that are set, each with the slot it was set in (a missing slot 2 does not move key 3 into its place). */
export function twelveDataKeys(env: TwelveDataKeyEnv): KeySlot[] {
  const values = [env.TWELVE_DATA_API_KEY, env.TWELVE_DATA_API_KEY_2, env.TWELVE_DATA_API_KEY_3];
  return values.flatMap((key, index) => (key ? [{ slot: index + 1, key }] : []));
}

export interface KeyReportLine {
  level: 'ok' | 'warn' | 'error';
  text: string;
}

/** What to tell whoever starts the server about the keys: green for each key set, yellow for each missing, red for none. Never the keys. */
export function twelveDataKeyReport(keys: readonly KeySlot[], perMinute: number, perDay: number): KeyReportLine[] {
  const lines: KeyReportLine[] = [];
  const set = new Set(keys.map((entry) => entry.slot));
  if (set.size === 0) {
    return [{ level: 'error', text: '🔴 Twelve Data: no key is set, so gold and the currency pairs are unavailable. Set TWELVE_DATA_API_KEY (and up to two more, _2 and _3).' }];
  }
  for (let slot = 1; slot <= TWELVE_DATA_KEY_SLOTS; slot++) {
    const name = slot === 1 ? 'TWELVE_DATA_API_KEY' : `TWELVE_DATA_API_KEY_${slot}`;
    lines.push(
      set.has(slot)
        ? { level: 'ok', text: `🟢 Twelve Data key ${slot} of ${TWELVE_DATA_KEY_SLOTS}: set` }
        : { level: 'warn', text: `🟡 Twelve Data key ${slot} of ${TWELVE_DATA_KEY_SLOTS}: not set (${name}); it would add ${perMinute} calls a minute and ${perDay} a day` },
    );
  }
  lines.push({ level: 'ok', text: `Twelve Data capacity: ${set.size} ${set.size === 1 ? 'key' : 'keys'}, ${perMinute * set.size} calls a minute and ${(perDay * set.size).toLocaleString('en-US')} a day` });
  return lines;
}
