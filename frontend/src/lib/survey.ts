// The trader survey: what is asked, and of whom. The answers are stored by the ids here, so keep an id's meaning
// stable once people have answered it; change the wording freely, but add a new id for a new question.

export type Answer = string | string[] | number;
export type Answers = Record<string, Answer>;

interface Option {
  id: string;
  label: string;
}

interface Base {
  id: string;
  title: string;
  /** What the helper says beside this question. */
  says: string;
  hint?: string;
  /** Left out for people it does not apply to. */
  showIf?: (answers: Answers) => boolean;
}

export type Question = Base &
  (
    | { type: "one"; options: readonly Option[] }
    | { type: "many"; options: readonly Option[]; max?: number }
    | { type: "scale"; low: string; high: string }
    | { type: "text"; placeholder: string }
  );

const option = (id: string, label: string): Option => ({ id, label });
const wantsToConnect = (answers: Answers) => answers.connect === "see" || answers.connect === "trade";

export const QUESTIONS: readonly Question[] = [
  {
    id: "experience", type: "one", title: "How long have you been trading?", says: "Easy one to start!",
    options: [option("new", "Just starting"), option("under-1", "Less than a year"), option("1-3", "1 to 3 years"), option("over-3", "More than 3 years")],
  },
  {
    id: "style", type: "one", title: "How do you usually trade?", says: "Everyone has a rhythm.",
    options: [option("scalp", "Scalping: minutes"), option("day", "Day trading: closed by night"), option("swing", "Swing: days to weeks"), option("position", "Long term"), option("unsure", "Still finding my style")],
  },
  {
    id: "markets", type: "many", title: "What do you trade?", says: "Pick as many as you like.",
    options: [option("gold", "Gold"), option("forex", "Forex pairs"), option("crypto", "Crypto"), option("indices", "Indices"), option("stocks", "Stocks"), option("oil", "Oil"), option("synthetics", "Synthetic indices")],
  },
  {
    id: "brokers", type: "many", title: "Where do you place your trades?", says: "This tells us what to connect to first.",
    options: [option("exness", "Exness"), option("deriv", "Deriv"), option("other-forex", "Another forex broker"), option("binance", "Binance"), option("bybit", "Bybit"), option("prop", "A prop firm"), option("none", "Demo only, or not yet"), option("other", "Somewhere else")],
  },
  {
    id: "platforms", type: "many", title: "Which apps are open while you trade?", says: "All those tabs… tell me.",
    options: [option("mt5", "MetaTrader 5"), option("mt4", "MetaTrader 4"), option("tradingview", "TradingView"), option("broker-app", "My broker's own app"), option("ctrader", "cTrader"), option("telegram", "Signal groups"), option("unsure", "Not sure")],
  },
  {
    id: "device", type: "one", title: "What do you trade on most?", says: "So we build for the right screen.",
    options: [option("phone", "My phone"), option("computer", "A computer"), option("both", "Both about the same")],
  },
  {
    id: "analysis", type: "many", title: "What do you put on your chart?", says: "Show me your toolbox.",
    options: [option("levels", "Support, resistance and trend lines"), option("fib", "Fibonacci"), option("zones", "Supply and demand zones"), option("fvg", "Fair value gaps"), option("blocks", "Order or breaker blocks"), option("indicators", "Indicators"), option("price", "Just the candles")],
  },
  {
    id: "pains", type: "many", max: 3, title: "What annoys you most?", says: "Vent. I can take it.", hint: "Pick up to three.",
    options: [option("tabs", "Jumping between apps"), option("marking", "Marking charts takes too long"), option("missing", "Missing a setup"), option("risk", "Working out risk and lot size"), option("journal", "Keeping a journal"), option("complex", "Tools that are too complicated"), option("news", "News catching me out"), option("discipline", "Sticking to my plan")],
  },
  {
    id: "connect", type: "one", title: "If Vireo could link to your trading account, what would you want?", says: "The big one. Think about it!",
    options: [option("see", "See my open trades on the chart"), option("trade", "See them, and buy or sell from Vireo"), option("analysis", "Nothing linked: analysis only"), option("unsure", "Not sure yet")],
  },
  {
    id: "trust", type: "one", title: "What would make you comfortable linking it?", says: "Honest answers only. We will never ask for a password here.", showIf: wantsToConnect,
    options: [option("readonly", "A read-only password is fine"), option("regulated", "Only if Vireo is licensed and well known"), option("addon", "An add-on in my own MetaTrader, no password shared"), option("demo", "I'd try it on a demo account first"), option("never", "I wouldn't link a real account")],
  },
  {
    id: "price-gap", type: "scale", title: "Our chart's price may differ slightly from your broker's. How much would that bother you?", says: "One to five.", showIf: wantsToConnect,
    low: "Not at all", high: "Deal breaker",
  },
  {
    id: "ai", type: "many", title: "What should the AI do for you?", says: "Now we're talking about me!",
    options: [option("mark", "Mark zones and patterns"), option("explain", "Explain what the chart shows"), option("alerts", "Alert me when a setup forms"), option("check", "Check my plan before I enter"), option("review", "Review my past trades"), option("none", "No AI, thanks")],
  },
  {
    id: "price", type: "one", title: "If it saved you time every day, what would you pay a month?", says: "No wrong answer. Really.",
    options: [option("free", "I'd only use it free"), option("under-5", "Under $5"), option("5-15", "$5 to $15"), option("15-30", "$15 to $30"), option("over-30", "More than $30")],
  },
  {
    id: "wish", type: "text", title: "One wish: what should Vireo do that nothing else does?", says: "Last big one. Dream a little.", placeholder: "I wish my chart could…",
  },
  {
    id: "contact", type: "text", title: "Want to try new features first?", says: "Only if you'd like to!", hint: "Leave an email or WhatsApp number, or skip to stay anonymous.", placeholder: "Email or WhatsApp number",
  },
];

/** The points of a "scale" question. */
export const SCALE = [1, 2, 3, 4, 5] as const;

export const questionsFor = (answers: Answers): Question[] => QUESTIONS.filter((q) => !q.showIf || q.showIf(answers));

/** Picking or unpicking in a "pick many" question, holding to its limit. */
export function toggle(picked: string[], id: string, max = Infinity): string[] {
  if (picked.includes(id)) return picked.filter((p) => p !== id);
  return picked.length < max ? [...picked, id] : picked;
}

export const isAnswered = (answer: Answer | undefined): boolean => answer !== undefined && (typeof answer === "number" || answer.length > 0);

/** What is sent: only answers to questions this person was actually shown, so a changed mind leaves no strays. */
export function toSubmit(answers: Answers): Answers {
  return Object.fromEntries(
    questionsFor(answers).flatMap((q) => {
      const answer = answers[q.id];
      const clean = typeof answer === "string" ? answer.trim() : answer;
      return isAnswered(clean) ? [[q.id, clean as Answer]] : [];
    }),
  );
}
