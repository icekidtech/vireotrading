// How many decimals the prices of the market on screen have. Gold and Bitcoin move by 0.01; EUR/USD by 0.00001; the yen
// pairs by 0.001. Everything that rounds a price, shows one, or sets the smallest step uses this, so it is right for each.
//
// There is one chart on screen and so one market, which the chart page sets when the market changes. (Everything here
// reads the current value when it runs, so there is nothing to pass down through the drawing code.)

const DEFAULT_DECIMALS = 2;
const MAX_DECIMALS = 8;
let decimals = DEFAULT_DECIMALS;
const formats = new Map<number, Intl.NumberFormat>();

/** Sets the decimals for the market now on screen. Anything that is not a sensible number of decimals is ignored. */
export function setPriceDecimals(value: number): void {
  if (Number.isInteger(value) && value >= 0 && value <= MAX_DECIMALS) decimals = value;
}

export const priceDecimals = (): number => decimals;

/** The smallest step a price can move by, with a hair of margin so a repeating binary fraction can't tip a rounding over. */
export const priceTick = (): number => 10 ** -decimals;

/** A price rounded to the market's decimals. */
export function roundPrice(price: number): number {
  const scale = 10 ** decimals;
  return Math.round(price * scale) / scale;
}

/** A price as text, with the market's decimals and thousands separators ("4,333.79", "1.08523"). */
export function formatPrice(price: number): string {
  let format = formats.get(decimals);
  if (!format) {
    format = new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    formats.set(decimals, format);
  }
  return format.format(price);
}

/** What the chart library needs to draw prices: the decimals, and the smallest step. */
export const chartPriceFormat = () => ({ type: "price" as const, precision: decimals, minMove: priceTick() });
