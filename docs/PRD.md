# Vireo Trading: Product Requirements (Phase 1 draft)

Status: DRAFT v2. Derived from the kickoff brief and follow-up decisions. Items under "Open questions" need a decision before the related work starts.

## 0. Decisions made

| Area | Decision |
|---|---|
| Frontend | Next.js |
| Chart engine | TradingView Lightweight Charts (Apache 2.0), with drawing tools built by us on its plugin API. Fallback: KLineChart if a one-to-two day spike shows the plugin API can't handle anchoring, selection, dragging and erasing. |
| Backend | NestJS (already scaffolded in `backend/`) |
| Database | Local PostgreSQL for development, Supabase for production |
| Cache / fan-out | Redis (local or Redis Cloud) |
| Accounts | In Phase 1 |
| Release model | One drawing tool or indicator per release, shipped to existing testers as each is finished |
| Market data (proposed, unconfirmed) | Alpaca for US stocks and crypto, Twelve Data for forex, both behind one provider interface in the backend |
| Launch markets | XAUUSD (gold) and BTC only, from the first tester. Alpaca has no gold or forex, so XAUUSD comes from Twelve Data; BTC/USD can come from Alpaca (streaming) or Twelve Data. Only two symbols keeps credit use tiny. |
| Candle times | Follow the providers' own candles and session open/close times. We do not rebuild candles on a custom day boundary. |
| Not decided | Monthly data budget, and the display-licence confirmation (see section 9) |

Note: Lightweight Charts only renders candles. It supplies no market data, and no open-source tool supplies licensed live prices.


## 0.1 Apps and design decisions (from the design review)

**Three apps in one repo**

| Folder | What | Stack |
|---|---|---|
| `backend/` | API: accounts, sessions, data, drawings | NestJS, PostgreSQL, Redis |
| `frontend/` | The product: sign-up, sign-in, dashboard, charts | Next.js |
| `landing/` | Marketing site, light and animated | Vite |

**Themes.** Four separate colour themes, never mixed: teal and navy (the supplied palettes), plus a light and a dark theme. The selector lives in Settings, switches the whole frontend at once, and the choice is saved to the user's account so it follows them to any device. The supplied screens (sign-in, dashboard, landing page) are inspiration for layout and feel only; the two palettes are the only fixed colour requirement.

| Theme A (teal) | Theme B (navy) |
|---|---|
| `#05161A` `#072E33` `#0C7075` `#0F969C` `#6DA5C0` `#294D61` | `#111522` `#1E263B` `#303D59` `#536684` `#98A9C4` `#DCE3EF` |

Candles are red and green (green up, red down) in both themes, the colours traders expect. Letting users customise candle colours and other chart styling is planned for the dashboard later, not now. Warnings and errors are separate semantic colours that stay readable in both themes.

**Screens**
- Sign-up, sign-in and forgot-password: glass card on a full-screen background, based on the supplied references. Fields are email and password (the backend signs in by email, not username).
- Dashboard: sidebar navigation, top bar with search, theme switch and user menu, and a main content area, based on the supplied dashboard references.
- **No fabricated data anywhere.** The references show balances, P&L, leaderboards and staking tables. We have no such data, so those cards are not built. The dashboard shows only real data; the main area becomes the live chart once market data is connected (releases 2 onward).
- The landing page makes no claims we can't back (no invented user counts, volumes or speeds) and doesn't reuse the reference brand's name or logo.

**Security rules for the frontend**
- Both tokens live only in `httpOnly` cookies set by Next.js server code. Page scripts can never read them. The browser calls Next.js, and Next.js calls the backend with the token.
- Cookies: `httpOnly`, `Secure` and `__Host-` prefixed in production, `SameSite=Lax` (not Strict, so a link from the landing page arrives signed in). Server Actions check the request origin, which blocks cross-site form posts.
- Strict Content-Security-Policy with per-request nonces, and no `dangerouslySetInnerHTML`.
- Refresh tokens are single-use, so concurrent refreshes from one browser must be serialised or a legitimate user is signed out.

**Forgot password.** Emails are sent with Resend. Building it needs a Resend API key and a verified sending domain or address, supplied through the environment (`RESEND_API_KEY`, `EMAIL_FROM`). Without them the reset endpoint fails closed and the screen is not shown; it never pretends to send.

## 1. Vision

A web charting and trading-analysis platform in the category of TradingView, but simpler to use, cheaper, and with AI that automates the manual chart work users currently do by hand.

## 2. Problem

- TradingView is powerful but complex. Users manually draw, configure and manage most analysis.
- It is expensive; useful features sit behind paid tiers.
- Nothing helps the user *do* the analysis, only display it.

## 3. Target user

Retail traders (forex, crypto, stocks) doing technical analysis who want TradingView-level tools without the learning curve or price. (Confirm: see open questions.)

## 4. Principles

1. One thing at a time. Each phase ships a small, complete, working slice.
2. Simpler than TradingView by default; advanced options are secondary.
3. AI removes manual steps; it never hides what it did. Every AI-drawn object is editable and removable like a user-drawn one.
4. No placeholder or fake behaviour in shipped code. Missing dependencies fail visibly.

## 5. Phase 1 scope: the charting core

### 5.1 Chart
- Candlestick chart for a symbol and timeframe, with pan and zoom.
- Zoom in / zoom out controls.
- Timeframes: 1 minute to 1 week. First-tester priority order: 1D, 4H, 30m, 15m. Build and verify these four first, then the rest.
- Candle history depth per timeframe must be checked against each provider before release (especially XAUUSD intraday).

### 5.2 Drawing tools (from the brief)

| Group | Tools |
|---|---|
| Lines | Trend line, Horizontal line, Vertical line, Extended line |
| Fibonacci | Fibonacci retracement, Fibonacci extension |
| Shapes | Rectangle, Curve |
| Smart-money | Fair Value Gap box, Breaker Block |
| Positions | Long (buy) position, Short (sell) position |
| Utility | Eraser, Zoom in / out |

### 5.3 Indicators
- One indicator at a time, starting with a moving average (type and period configurable).
- Further indicators are added one per release, in an order set by tester feedback.

### 5.4 Drawing behaviour (all tools)
- Create by click/drag on the chart; anchor to price and time, so drawings stay correct on pan, zoom and timeframe change.
- Select, move, resize, edit style (colour, width, line style), delete.
- Eraser removes a drawing by clicking it.
- Undo/redo.
- Persist per user, per symbol; drawings reload on return.

### 5.5 Position tools
- Entry, stop-loss and take-profit levels, draggable.
- Show risk:reward ratio, and P&L in price/percent. Position-size from account risk is a later addition.

### 5.6 AI (Phase 1 slice, deliberately small)
Only one capability in Phase 1, to be chosen from the options below, and only after the drawing tools it depends on have shipped. The rest wait for later phases.

- A. Auto-draw support/resistance and trend lines on the visible chart.
- B. Auto-detect and draw Fair Value Gaps and Breaker Blocks.
- C. Natural-language command ("draw fib from last swing low to high").

Recommendation: **B**. These patterns are rule-based and verifiable against the candles, they are tedious to mark by hand, and they exercise the tools already in scope. Needs your confirmation.

## 6. Out of scope for Phase 1

Order execution or broker connections, social features, alerts, backtesting, scripting language, mobile apps, multi-chart layouts, payments and subscriptions.

## 7. Non-functional requirements

- Chart interaction stays smooth (target 60 fps pan/zoom on ~5,000 visible candles).
- Authenticated users only access their own drawings; every action is authorized server-side and all input is validated.
- Market data licence terms respected (see open questions).
- Database connections: the backend uses one shared pool (default 10 connections); users never hold a connection, each request borrows one for a few milliseconds. Measured on a local Postgres: 1,000 users drawing at once (3,000 writes) finished in 0.5 s, and the database saw exactly 10 connections. Drawings are therefore written straight to the database, not queued: a queue would risk losing a drawing already shown as saved, and would complicate reads and ordering. Safeguards: a per-user limit of 120 drawing changes a minute, and a log warning when requests wait for a connection.
- Add a Redis write queue (e.g. BullMQ, with a worker) only if one of these holds: the pool-busy warning appears repeatedly in production; p95 drawing-save time stays above ~300 ms under normal load; database CPU stays high from writes; or connections approach the provider's limit with the pool already tuned. In production connect through the provider's connection pooler (Supabase transaction pooler, port 6543), keep the pool maximum per instance small, and re-check prepared-statement behaviour with it.

## 8. Existing foundation

`backend/` is a NestJS 12 project (TypeScript, pnpm, Vitest, oxlint) with NestJS skills installed under `backend/.claude/skills`. It currently contains only the generated app skeleton. No frontend exists yet.

## 9. Open questions (decisions needed)

1. **Market data source.** Proposed: Alpaca (stocks, crypto) plus Twelve Data (forex). Open items:
   - Which markets do testers trade? Alpaca alone covers stocks and crypto; forex needs Twelve Data.
   - Monthly data budget. Twelve Data Grow ($29) has no production WebSocket (trial only, 8 symbols), so forex updates by polling about once a minute with Redis caching. Streaming starts at Pro, from $99 a month. Pricing figures come from third-party sources and conflict; verify on the vendor pages.
   - **Display licence.** Neither vendor's terms have been confirmed to allow showing data to end users in a public product (Twelve Data's plans are "individual"; Alpaca's redistribution terms were only found for its Broker API). Get written confirmation before opening beyond testers.
   - Do not build on Binance's public API: its own FAQ prohibits commercial services that display or profit from its market data without written consent.
2. **Chart engine spike.** Confirm Lightweight Charts' plugin API supports the horizontal-line tool end to end (anchoring, select, drag, erase). Also apply to TradingView for the Advanced Charting Library in parallel; approval is not assumed and terms may require attribution.
3. **Auth provider.** Supabase Auth, or our own NestJS auth? (Supabase is already planned for production Postgres.)
4. **Indicator order** after the first moving average.
5. **AI approach** for the chosen capability: deterministic algorithm, an LLM, or a mix. An LLM needs an API key and budget.
6. **Target user** and primary market confirmation.
7. **Fibonacci level defaults** and whether users can edit levels.

## 10. Suggested build order (one thing at a time)

Each numbered release ships to testers on its own.

1. Accounts (sign-up/login), Next.js scaffold, Postgres and Redis wired up.
2. Provider interface plus first real data source; candlestick chart with pan/zoom.
3. Drawing engine foundation with the **horizontal line** as the first tool (anchoring, select, move, delete), including the chart-engine spike. Persistence of drawings.
4. Eraser, undo/redo.
5. One tool per release after that, in this order unless testers ask otherwise: trend line, vertical line, extended line, rectangle, Fibonacci retracement, Fibonacci extension, curve, long position, short position.
6. Moving average, then further indicators one at a time.
7. Fair Value Gap box and Breaker Block, then the Phase 1 AI capability.

## 11. Claude skills for this project (proposed)

Backend NestJS skills already exist. Proposed project-specific skills, to be written once the data provider and the chart-engine spike are confirmed, so they describe real decisions rather than guesses:

- `chart-drawing-tool`: how to add a new drawing tool (anchoring, hit-testing, serialization, tests).
- `market-data`: provider integration conventions and data-licence rules.
- `ai-chart-analysis`: how AI-generated drawings are produced, validated and shown.
