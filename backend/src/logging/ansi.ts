// Terminal colours, with no dependency. When colours are off every helper returns the text unchanged,
// so the same code writes clean text to a file, a pipe or a log collector.

const CODES = {
  bold: [1, 22],
  dim: [2, 22],
  red: [31, 39],
  green: [32, 39],
  yellow: [33, 39],
  blue: [34, 39],
  magenta: [35, 39],
  cyan: [36, 39],
  gray: [90, 39],
  white: [97, 39],
  bgRed: [41, 49],
} as const;

export type Style = keyof typeof CODES;
export type Painter = Record<Style, (text: string) => string>;

export function createPainter(enabled: boolean): Painter {
  const painter = {} as Painter;
  for (const [name, [open, close]] of Object.entries(CODES) as [Style, readonly [number, number]][]) {
    painter[name] = enabled ? (text) => `\u001B[${open}m${text}\u001B[${close}m` : (text) => text;
  }
  return painter;
}
