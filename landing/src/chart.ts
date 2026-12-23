// A decorative chart for the hero. The candles come from a seeded random walk, so the picture is
// the same on every visit. It is artwork, not market data: it has no prices, labels or symbols.

const NS = "http://www.w3.org/2000/svg";

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, ...children: SVGElement[]) {
  const element = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, String(value));
  for (const child of children) element.append(child);
  return element;
}

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

export function buildHeroChart(root: SVGSVGElement) {
  const width = 640;
  const height = 400;
  const left = 28;
  const right = 612;
  const top = 36;
  const bottom = 364;
  const count = 30;
  const random = seededRandom(7);

  // A gentle uptrend with pullbacks.
  const candles: { open: number; close: number; high: number; low: number }[] = [];
  let price = 0.25;
  for (let i = 0; i < count; i++) {
    const drift = 0.014 + (random() - 0.5) * 0.09;
    const open = price;
    const close = Math.min(Math.max(open + drift, 0.05), 0.95);
    candles.push({
      open,
      close,
      high: Math.min(Math.max(open, close) + random() * 0.04, 0.98),
      low: Math.max(Math.min(open, close) - random() * 0.04, 0.02),
    });
    price = close;
  }

  // Stretch the walk to fill the frame, so the candles are large enough to read.
  const lowest = Math.min(...candles.map((c) => c.low));
  const highest = Math.max(...candles.map((c) => c.high));
  const fit = (value: number) => 0.08 + ((value - lowest) / (highest - lowest)) * 0.84;
  for (const candle of candles) {
    candle.open = fit(candle.open);
    candle.close = fit(candle.close);
    candle.high = fit(candle.high);
    candle.low = fit(candle.low);
  }

  const y = (value: number) => bottom - value * (bottom - top);
  const step = (right - left) / count;
  const x = (index: number) => left + step * index + step / 2;

  root.append(svg("rect", { class: "frame", x: 4, y: 4, width: width - 8, height: height - 8, rx: 22 }));
  for (let i = 1; i < 6; i++) {
    const line = top + ((bottom - top) / 6) * i;
    root.append(svg("line", { class: "gridline", x1: left, x2: right, y1: line, y2: line }));
  }

  candles.forEach((candle, index) => {
    const up = candle.close >= candle.open;
    const bodyTop = y(Math.max(candle.open, candle.close));
    const bodyHeight = Math.max(Math.abs(y(candle.open) - y(candle.close)), 3);
    const group = svg(
      "g",
      { class: `candle ${up ? "up" : "down"}` },
      svg("line", { class: "wick", x1: x(index), x2: x(index), y1: y(candle.high), y2: y(candle.low) }),
      svg("rect", { class: "body", x: x(index) - step * 0.3, y: bodyTop, width: step * 0.6, height: bodyHeight, rx: 2 }),
    );
    group.style.setProperty("--i", String(index));
    root.append(group);
  });

  // What the product draws for you: a support zone, fibonacci levels and a trend line.
  const zoneTop = y(0.34);
  root.append(svg("rect", { class: "zone", x: x(2), y: zoneTop, width: x(13) - x(2), height: y(0.22) - zoneTop, rx: 4 }));

  [0.6, 0.72, 0.84].forEach((level, i) => {
    const line = svg("line", { class: "fib", x1: x(15), x2: right, y1: y(level), y2: y(level) });
    line.style.setProperty("--i", String(i));
    root.append(line);
  });

  root.append(
    svg("path", {
      class: "overlay-line",
      d: `M ${x(1)} ${y(0.2)} L ${x(13)} ${y(0.42)} L ${x(28)} ${y(0.74)}`,
    }),
  );
}
