// Fixed to UTC and one language, so what the server renders is what the browser shows.
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const timeOnly = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone: "UTC" });
const hourMinute = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
export const hm = (iso: string) => hourMinute.format(new Date(iso));
/** "29 Dec, 10:04": short enough for a list, still says which day. */
export const short = (iso: string) => `${dateOnly.format(new Date(iso))}, ${hm(iso)}`;
export const clock = (iso: string) => timeOnly.format(new Date(iso));

export const when = (iso: string | null) => (iso ? `${dateTime.format(new Date(iso))} UTC` : "Never");
export const day = (iso: string) => dateOnly.format(new Date(iso));

/** `fib-retracement` is "Fib retracement"; `indicator:rsi` is "Indicator: rsi". */
export function toolName(id: string): string {
  const words = id.replace("indicator:", "indicator: ").replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const pageNumber = (value: string | string[] | undefined) => Math.max(1, Math.floor(Number(value)) || 1);
