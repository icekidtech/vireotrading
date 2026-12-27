import { z } from "zod";
import { boxLook, DEFAULT_FIB_LEVELS, DEFAULT_STYLE, drawingSchema, roundPrice, type Drawing } from "./drawings";
import { timeframeSchema } from "./market";

// The AI assistant: a typed instruction goes to the server, which sends it to a model with its own candles. What comes
// back is shown as suggestions, like the patterns found by rules.

export const MAX_INSTRUCTION_LENGTH = 500;
export const askSchema = z.object({
  symbol: z.string().regex(/^[A-Za-z0-9]{3,20}$/),
  timeframe: timeframeSchema,
  instruction: z.string().trim().min(1).max(MAX_INSTRUCTION_LENGTH),
});

export const markSchema = z.object({
  kind: z.enum(["fvg", "breaker-block", "rectangle", "trend-line", "horizontal-line", "fib-retracement"]),
  startTime: z.number(),
  startPrice: z.number(),
  endTime: z.number(),
  endPrice: z.number(),
  bias: z.enum(["bullish", "bearish", "none"]),
  reason: z.string(),
});
export type Mark = z.infer<typeof markSchema>;
export const PROVIDER_NAMES = { groq: "Groq", openai: "OpenAI", anthropic: "Claude" } as const;
export const answerSchema = z.object({ reply: z.string(), marks: z.array(markSchema), provider: z.enum(["groq", "openai", "anthropic"]).optional() });

/** A mark as an ordinary drawing, or null if it cannot be one. */
export function markDrawing(mark: Mark, { id, symbol }: { id: string; symbol: string }): Drawing | null {
  const start = { time: mark.startTime, price: roundPrice(mark.startPrice) };
  const end = { time: mark.endTime, price: roundPrice(mark.endPrice) };
  const bias = mark.bias === "bearish" ? "bearish" : "bullish";
  const draft = (() => {
    switch (mark.kind) {
      case "horizontal-line":
        return { data: { price: start.price }, style: DEFAULT_STYLE };
      case "fvg":
      case "breaker-block":
        return { data: { start, end, bias, extendRight: true }, style: boxLook(mark.kind, bias) };
      case "rectangle":
        return { data: { start, end }, style: { ...DEFAULT_STYLE, fill: DEFAULT_STYLE.color } };
      case "fib-retracement":
        return { data: { start, end, levels: [...DEFAULT_FIB_LEVELS] }, style: DEFAULT_STYLE };
      case "trend-line":
        return { data: { start, end }, style: DEFAULT_STYLE };
    }
  })();
  const parsed = drawingSchema.safeParse({ id, symbol, kind: mark.kind, ...draft });
  return parsed.success ? parsed.data : null;
}
