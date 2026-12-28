// The trader survey's questions, as the product app asks them (frontend/src/lib/survey.ts). survey.test.ts fails when
// the two differ, so change them together.

export interface Question {
  id: string;
  type: "one" | "many" | "scale" | "text";
  title: string;
  /** [stored id, words] */
  options?: [string, string][];
}

export const QUESTIONS: Question[] = [
  { id: "experience", type: "one", title: "How long have you been trading?", options: [["new", "Just starting"], ["under-1", "Less than a year"], ["1-3", "1 to 3 years"], ["over-3", "More than 3 years"]] },
  { id: "style", type: "one", title: "How do you usually trade?", options: [["scalp", "Scalping: minutes"], ["day", "Day trading: closed by night"], ["swing", "Swing: days to weeks"], ["position", "Long term"], ["unsure", "Still finding my style"]] },
  { id: "markets", type: "many", title: "What do you trade?", options: [["gold", "Gold"], ["forex", "Forex pairs"], ["crypto", "Crypto"], ["indices", "Indices"], ["stocks", "Stocks"], ["oil", "Oil"], ["synthetics", "Synthetic indices"]] },
  { id: "brokers", type: "many", title: "Where do you place your trades?", options: [["exness", "Exness"], ["deriv", "Deriv"], ["other-forex", "Another forex broker"], ["binance", "Binance"], ["bybit", "Bybit"], ["prop", "A prop firm"], ["none", "Demo only, or not yet"], ["other", "Somewhere else"]] },
  { id: "platforms", type: "many", title: "Which apps are open while you trade?", options: [["mt5", "MetaTrader 5"], ["mt4", "MetaTrader 4"], ["tradingview", "TradingView"], ["broker-app", "My broker's own app"], ["ctrader", "cTrader"], ["telegram", "Signal groups"], ["unsure", "Not sure"]] },
  { id: "device", type: "one", title: "What do you trade on most?", options: [["phone", "My phone"], ["computer", "A computer"], ["both", "Both about the same"]] },
  { id: "analysis", type: "many", title: "What do you put on your chart?", options: [["levels", "Support, resistance and trend lines"], ["fib", "Fibonacci"], ["zones", "Supply and demand zones"], ["fvg", "Fair value gaps"], ["blocks", "Order or breaker blocks"], ["indicators", "Indicators"], ["price", "Just the candles"]] },
  { id: "pains", type: "many", title: "What annoys you most?", options: [["tabs", "Jumping between apps"], ["marking", "Marking charts takes too long"], ["missing", "Missing a setup"], ["risk", "Working out risk and lot size"], ["journal", "Keeping a journal"], ["complex", "Tools that are too complicated"], ["news", "News catching me out"], ["discipline", "Sticking to my plan"]] },
  { id: "connect", type: "one", title: "If Vireo could link to your trading account, what would you want?", options: [["see", "See my open trades on the chart"], ["trade", "See them, and buy or sell from Vireo"], ["analysis", "Nothing linked: analysis only"], ["unsure", "Not sure yet"]] },
  { id: "trust", type: "one", title: "What would make you comfortable linking it?", options: [["readonly", "A read-only password is fine"], ["regulated", "Only if Vireo is licensed and well known"], ["addon", "An add-on in my own MetaTrader, no password shared"], ["demo", "I'd try it on a demo account first"], ["never", "I wouldn't link a real account"]] },
  { id: "price-gap", type: "scale", title: "Our chart's price may differ slightly from your broker's. How much would that bother you?", options: [["1", "1: Not at all"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5: Deal breaker"]] },
  { id: "ai", type: "many", title: "What should the AI do for you?", options: [["mark", "Mark zones and patterns"], ["explain", "Explain what the chart shows"], ["alerts", "Alert me when a setup forms"], ["check", "Check my plan before I enter"], ["review", "Review my past trades"], ["none", "No AI, thanks"]] },
  { id: "price", type: "one", title: "If it saved you time every day, what would you pay a month?", options: [["free", "I'd only use it free"], ["under-5", "Under $5"], ["5-15", "$5 to $15"], ["15-30", "$15 to $30"], ["over-30", "More than $30"]] },
  { id: "wish", type: "text", title: "One wish: what should Vireo do that nothing else does?" },
  { id: "contact", type: "text", title: "Want to try new features first?" },
];
