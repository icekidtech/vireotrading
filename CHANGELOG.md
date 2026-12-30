# Changelog

All notable changes to Vireo Trading are recorded here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each release ships one thing to testers.
See [CONTRIBUTING.md](CONTRIBUTING.md) for how entries and commit messages are written.

## [Unreleased]

### Changed
- **Admin Activity page redesigned, with filters.** Figures on top (last 24 hours, last 7 days, active admins), then the log as
  a list with who did what, to whom and when. Filter by kind (support, accounts, team, own account), by admin, by time, or search
  the words; 25/50/100 per page. Clicking an admin's name shows only their actions.

### Changed
- **Admin survey page rebuilt.** Statistics come first (responses, last 7 days, questions answered on average, how many would
  pay, top market, top style, biggest annoyance), then the results by question, the free-text answers, and a list of
  responses (newest first, 25/50/100 per page). Clicking a row opens that response: every question with the answer given and
  how common it is among all respondents, and a short conclusion worked out from the real numbers (how typical they are,
  how their price-gap answer compares, unusual choices). The survey is anonymous, so responses are named by number.

### Fixed
- **Signing out did not sign you out in production.** The session cookies are named with a `__Host-` prefix there, and a
  browser ignores any change to such a cookie that is not also marked Secure, deletions included. Signing out (and ending an
  expired session, and deleting an account) used a plain delete, so the browser kept the cookies: you stayed signed in, and
  /login and /register sent you straight back to the dashboard. They now clear the cookies with the same attributes they were
  set with, in the product app and the admin dashboard.

### Added
- **Admin overview redesigned.** The figures sit in a tidy grid (three across, then the chart and the tools beside each other),
  "Accounts" shows how many are **online now**, and the chart's table moved to its own page (`/new-accounts`). A **live
  activity** panel at the bottom shows what accounts do as it happens (signed up, signed in, changed or reset a password,
  confirmed their email, wrote in the chat, sent feedback or a contact message, took the survey, deleted their account). It only
  carries the kind of thing and who, never what anyone typed, keeps 30 days, and asks for news every 10 seconds while the tab is
  open. The feed starts with the last 30 days of what is already on record (sign-ups, confirmed emails, chat messages, feedback, contact messages, survey answers), never clears, and new events slide in at the top one at a time while the older ones are pushed down. New permission `activity:read` for it. "Online" means a request in the last 5 minutes (new `last_seen_at`,
  written at most once a minute). Run `pnpm migrate`.
- **Admin menu on a computer** redesigned: an icon on every link, the links grouped under small headings (People, Inbox, Insights, Admin),
  the open page highlighted, and a card at the bottom with who is signed in and a Sign out button. **Settings** (under Admin, for every admin) holds your own
  account: change your name, change your password, and sign out your other browsers.
- **Admin Users page** redesigned: six figure cards (total, verified, unconfirmed, suspended, online now, new this week; Suspended and
  New this week open a page listing those accounts in full, the others are figures only), filter tabs and a search, avatars, a Last active column, and a footer with Previous and Next and a choice of 25, 50 or
  100 rows per page. The backend takes `pageSize` of 25, 50 or 100 and the filters `confirmed`, `unconfirmed`, `suspended`, `online`
  and `new`, and sends the card figures with the list.
- **Admin account page** redesigned: a header with who the person is, a bar of what can be done (Back to users, Confirm email, Sign
  out everywhere, Suspend), six usage figures, a profile, recent activity, drawings by market and by tool, and the latest feedback.
  **Confirm email** is a small menu: send the person a confirmation email, or confirm it now. **Deleting an account no longer deletes
  it at once**: it starts a 30-day countdown (the account is closed straight away, cannot sign in, and an admin can cancel), and when the
  30 days are up it is deleted for good, by an hourly timer on a server that stays running or by `GET /maintenance/run` (guarded by
  `CRON_SECRET`; it also refreshes the news) on Vercel. Run `pnpm migrate`.
- **Admin support inbox** redesigned as three panes: the conversations (with a filter and a Refresh button) on the left, the open
  conversation in the middle with message bubbles and a reply box (Enter sends), and on the right who it is with (name, email, whether
  the email is verified, joined, last active, link to the account), the conversation's details, and **internal notes** only the team
  sees. Each conversation is **Waiting**, **Answered** or **Resolved**; there is a Resolve and Reopen button, and a new message from the
  person reopens a resolved conversation by itself. The "chats waiting" figure no longer counts resolved ones. Run `pnpm migrate`.
- **Admin pages use the full width** on a large screen (they were capped at 1280 px and centred, leaving empty bands at the sides), and the
  six figures sit in one row on a very wide one.
- **"Is typing" in the support chat.** While a trader types in the chat, the open conversation in the admin shows "Name is typing…"
  under the last message (the chat page tells the backend at most every 3 seconds, and only while there is text; it lasts 6 seconds,
  ends when they send, and is held in the cache, never stored). The conversation also asks every 3 seconds whether the message count
  changed, so a new message from the person appears by itself instead of after the slower refresh.
- **Admin feedback page** redesigned: four figures (open, handled, good ratings, not good), tabs for Open, Handled and All with counts,
  each message as a card (who it is from, with a link to their account, what it is about, the rating, the text and a Mark handled
  button), ratings by tool as bars beside the list, and a footer with 25, 50 or 100 per page. The backend takes `show=open|handled|all`
  and `pageSize` for feedback and the contact form.
- **Support is now tickets, and feedback is separate.** A trader opens a **ticket** (a short title and what is wrong) and follows it on
  their Support page until it is solved; a solved ticket is closed (no more messages, from either side) but stays in their **Past
  tickets**, where they can still open and read it, and a new problem is a new ticket. They can mark a ticket solved themselves, and can
  have 5 open at a time. Before, the whole Support page was one endless conversation. In the admin the inbox lists tickets (number,
  title, who, status), a ticket page shows the person's details and their other tickets, and the team can resolve, reopen and add notes.
  Everyone's existing conversation became ticket #1 ("Earlier conversation") for them, nothing lost. The reply email (not when the person
  is online, at most once an hour) now links straight to the ticket.
- **Feedback answers are not tickets.** Each feedback card has a Reply button; the answer is kept on the feedback and the person sees it
  under **Your feedback** on their Support page, with an email to say there is one (the email never says what was written; the same rules).
  It only needs the feedback-write permission. Run `pnpm migrate` (it moves the existing conversations into tickets).
- **The numbers on the admin menu now keep up.** They used to be read once when the page loaded, so a new feedback message or chat did
  not show until a full reload. The menu now asks again every 15 seconds while the tab is open, and when you return to it.
- **Admin on a phone:** a bottom bar (Overview, Users, Support, Feedback, More) that stays put while you scroll, with the rest
  and your account under More.

### Changed
- The product app's sign-in and sign-up pages have an animated market scene (candles growing in, a price line drawing itself to a
  live dot, the mark floating). It is built to be cheap (only transform and opacity move, no blur anywhere, three small loops after
  the first second), freezes in a hidden or idle tab and on weak devices or reduced motion, and on a phone sits behind the form.

### Added
- An **admin dashboard**, a separate Next.js app in `admin/`: overview counts and sign-ups, accounts (search, suspend,
  sign out everywhere, confirm an email, delete), the support chat with replies, feedback and contact messages to mark
  handled, survey totals with a CSV download, system health and a log of what admins did.
- **Admins are their own kind of account**, not a flag on a trader's: a separate table, separate sessions and sign-in
  (`/admin/auth/login`), so an admin's email and password open nothing in the product and a trader's open nothing in the
  admin. The `role` column on users is gone, so no one can be promoted from there.
- **Super admin**: created only with `pnpm super-admin create` on a trusted computer (a script that is not part of the build
  and not uploaded to Vercel). `reset-password` and `list` are there too. There is no route that makes one.
- **Roles and permissions**: the super admin invites each admin by email (a single-use link to choose their own password,
  valid for 48 hours), gives them a saved role and/or individual permissions (read and write per area, delete accounts on its
  own), and can suspend, delete or re-invite them. Every `/admin` route names the permission it needs and a route with no rule
  is refused; permissions are read on each request, so changes apply at once. Sign-in is limited (8 tries per 15 minutes, and
  a 15 minute lock after 5 wrong passwords), sessions end after an hour idle or 12 hours, and everything is in the activity log.
  New setting `ADMIN_URL` (where invitation links lead). Run `pnpm migrate` before using it.
- Admin sign-in pages redesigned: an animated scene (a turning cube with the Vireo mark, a price line, candles and a grid, all CSS; only transform and
  opacity animate, it freezes in a hidden or idle tab and on weak devices and for reduced motion, and on a phone it sits behind the form) beside a glass sign-in card, and an eye button to show the password
  while typing (also on choosing and changing passwords). **Forgot password for admins**: `/forgot-password` emails a
  single-use link (1 hour, one every 2 minutes at most, the same answer whether or not the address is an admin, nothing sent
  to suspended or not-yet-invited accounts), `/reset-password` sets the new password and signs out every other session.
- Fewer database trips for the admin dashboard: a page now makes one sign-in check (who you are, what you may do and the menu
  numbers together) instead of two; the overview's eleven separate counts are one query; lists and their totals are fetched
  together; and the figures are kept for 10 seconds (60 for the charts) and refreshed at once after a reply or a message is
  marked handled. Permissions are not cached, so removing access still works on the next click.
- Backend can run on Vercel: `api/index.js` and `src/serverless.ts` run the compiled build as one function, `vercel.json` sets the build, the backend is packed into one file (`scripts/bundle-serverless.mjs`) because Vercel refuses `require()` of ES modules, the migrations run from the build on production deploys only (`scripts/vercel-build.mjs`, on the same address with the Session pooler port), and `GET /news/refresh` (guarded by `CRON_SECRET`) replaces the news timer. On Vercel the live price connections are not opened, and the database pool is smaller.

### Added
- `pnpm check:redis` (backend): tests a `REDIS_URL` the way the app uses it (connect, set with expiry, count) and, if it fails,
  says whether the password, the host, the port or the encryption choice (`redis://` or `rediss://`) is the problem. It
  never prints the password.
- Full names. Sign-up now asks for a full name (one name or several), and Settings lets you change it; the top bar and
  profile show it instead of the email address, and the team's emails say who wrote. A rule set decides which names
  cannot be used (`backend/src/users/names.ts`, plain lists to extend): words that pass for the team or product
  ("Admin", "Support", "Moderator", "Vireo..."), placeholders ("Test", "Guest", "Null"), look-alike letters from
  other alphabets, spaced or dotted spellings ("a.d.m.i.n"), web addresses, digits and symbols. A name needs at least 2
  letters (one-letter names get "Use at least 2 letters."), and the product name is found inside a word or spelled out
  from the start of a word, not where two words only happen to meet ("Ravi Reo" is fine). A refused name gets one
  plain message that does not say which rule it broke. Existing accounts have no name until they add one
  (`users.name`, run `pnpm migrate`).
- Settings are a section of their own: Profile, Security and Appearance, each its own page (`/settings/profile`,
  `/security`, `/appearance`), with a menu that marks where you are. Password, signing out and deleting the account are
  together on Security.
- Change password (`POST /auth/change-password`): needs the current password, signs every other device out, keeps this
  one signed in with a fresh session, and emails you that it changed. Delete account (`POST /auth/delete-account`):
  asks for the password again and a tick, then removes the account and everything in it. Both are limited to 5 requests
  a minute, and to 10 password checks per account per 15 minutes.

### Changed
- Settings forms: inputs are a sensible width, the show/hide eye of a password box sits inside the box (its styles are
  now in the shared stylesheet, so a page can no longer lose them), the new-password boxes are one column, and the
  name is shown with an Edit button: Edit opens it, Save or Cancel returns to the view.
- Support: `SUPPORT_TEAM_EMAILS` is now the list of addresses that are emailed when a trader writes in the support chat,
  sends feedback or finishes the survey (each message, with who sent it; the survey is anonymous). The inbox, the
  reply endpoint, the survey results page and the "team" check are removed: reading and answering will be done in the
  admin dashboard, and everything is kept in the database meanwhile. Emails never delay or fail a trader's request,
  are limited (20 chat emails per person and 120 in all per hour; the messages themselves are always kept), carry no
  reply-to, and show what was written as plain text. A mistyped address in the list stops the server at startup.
- AI: the server now refuses to start when no AI provider has a key (it says which settings to use), instead of running
  with the AI quietly off. What a trader sees when the AI cannot answer is a generic network message, and the AI
  status no longer says which companies provide the answers.
- Support page redone in the look of the rest of the app: a survey banner, a real chat panel and a feedback card. The
  chat has day headings, grouped bubbles with times, a message you just sent shown at once ("Sending…", put back in the
  box if it fails), a box that grows as you type, Enter to send, starter prompts when empty, and rests short
  conversations at the bottom. Feedback uses choice buttons and thumbs instead of menus.
- Dropdowns in the product's own style (`components/ui/Select`: keyboard, type-to-find, groups, opens upward when there
  is no room) replace the browser's menus on the Support form, the playbook filters and the news source filter.

### Added
- A way home from every page: the logo leads to the dashboard when signed in and to the landing page
  (`LANDING_URL`) when not, and the public and sign-in pages show a "Home" or "Dashboard" link beside it.
- A **trader survey** at `/survey`, linked from the landing page: one question at a time with the bot as host, about
  how people trade, where, what annoys them, whether they would link a trading account, and what they would pay.
  No account needed. The team sees the totals at `/support/survey` (`POST`/`GET /support/survey`; run `pnpm migrate`).
- A public **Support and contact** page at `/contact`: a message form (no account needed), email, and WhatsApp when
  set. The landing page links to it from its menu and footer; signed-in users go to the Support page instead. Messages
  appear in the team inbox (`POST /support/contact`, limited per visitor; run `pnpm migrate`).
- A **Support** page: chat with the team, submit feedback (an idea, a problem, a question, optionally about one tool),
  and a WhatsApp button when `SUPPORT_WHATSAPP` is set on the frontend.
- The bot on the chart now asks how a tool went, sparingly: only after a tool has been used twice, never twice about
  the same tool, at most once a day, never while a tool is picked or in full view. Ignored, it leaves after 20 seconds,
  and "Don't ask again" stops it for good.
- A team inbox at `/support/inbox` to read feedback and answer the chat, for the accounts listed in
  `SUPPORT_TEAM_EMAILS` on the backend once their email is confirmed. Run `pnpm migrate` for the two new tables.
- The chart's side panel has two tabs, **Manual** and **AI mode**. A small bot in the lower left says hello once and
  offers to open AI mode.
- AI marking, in the AI mode tab. "Ask AI" takes an instruction in your own words ("draw a fib from the last
  swing low to the high") and suggests zones, lines and levels; it needs at least one of `GROQ_API_KEY`,
  `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` on the backend and says so when there is none. They are tried in the order
  set by `AI_PROVIDERS` (Groq first), moving on when one fails. Limited to 5 requests a minute and 50 a day each. `POST /ai/marks`, `GET /ai/status`. The privacy
  policy now names all three.
- "Find patterns" looks
  through the loaded candles and shows what it finds as dashed suggestions; keep the ones you want (or all) and they
  become ordinary boxes you can move, restyle and delete. It follows fixed rules and needs no key. A gap is three
  candles whose first and third do not overlap, at least a quarter of the average candle range (14 candles). A breaker
  is an order block behind a break of structure that price later closes back through. A zone is dropped once a candle
  closes beyond it (a wick does not count). The newest three of each kind and direction are shown, from finished
  candles only.
- Playbooks: a strategy library. Each playbook sets out a trading approach as rules (how it works, what to look for,
  entry, stop, target), a checklist to answer before a trade, where it goes wrong and common mistakes, the chart
  tools it uses, and a market to practise on. First five (written by "Vireo Learning" as educational material, for
  review): support and resistance bounce, trend pullback to a moving average, breakout and retest, Fibonacci
  retracement pullback, fair value gap retracement. Browse and filter (level, style, market, timeframe, search),
  save playbooks with a star (kept on the account: `users.playbook_bookmarks`, run `pnpm migrate`), tick the
  checklist, and open the chart on the example market. Three are featured on the dashboard. `GET /playbooks` and
  `GET /playbooks/:id`. No playbook states results or promises anything (a test checks the wording), and every page
  carries a "not investment advice" notice. Adding one is adding a file under `backend/src/playbooks/content/`.

### Fixed
- Chart page on a phone: the side panel (indicators, lines, line style) was drawn over the chart and the page header. It
  now opens under the chart, across its full width, and scrolls into view when opened from the button. In full view it
  is limited in height so the chart keeps its room. It starts closed on a phone or narrow window (open on a wide
  screen), and once someone opens or closes it, their choice stands.

### Changed
- Dashboard: a Watchlist panel takes the whole right side, replacing the "Upcoming events" card (the calendar is on the
  News page). Each market shows Last, Chg and Chg%, in sections for Forex, Metals and Crypto. Prices are live where the
  data plan streams them (a green dot) and update every few minutes where it does not. Add (+) and remove markets;
  the list is saved to the account (`users.watchlist`; run `pnpm migrate`). A row opens the chart on that market
  (`/chart?market=EURUSD`). The market and news cards on the dashboard use the same look as the News page.
- The News page is laid out like a news front page: a strip of the latest stories, a featured story beside a dark
  "Upcoming events" panel, "Don't miss" cards with a numbered "Top stories" list, the full searchable headline grid,
  and the economic calendar below. Stories are tinted by their currency, with the code as a watermark (no photos: the
  sources give none we may keep). The strip scrolls sideways on a phone.
- Dashboard and News fill big screens: the page is centred up to 1760px instead of a 1100px column at the left, the
  News calendar stays in view while scrolling, and the mobile bottom bar fits four links on one row (it wrapped to two).
  Panels have less padding on phones.

### Added
- `GET /market/quotes?symbols=...` (latest price and change since the previous close). The price comes from the live feed
  when there is one (no provider call); otherwise from Alpaca (all coins in one request) or Twelve Data (one credit
  per market, within the same budgets and keys as the charts), and only while someone is looking. Previous close
  refreshes every 5 minutes for crypto, every 15 for pairs with no live price, every 6 hours for ones with. A closed
  market is not asked again.
- News and dashboard. A News page with headlines (filter by currency or source, search, load more) and an upcoming
  economic events list in UTC. The dashboard now shows which markets are open (and when closed ones open), the latest
  headlines and the next events, instead of the "open the chart" card.
- News sources: the Fed and the ECB's own public feeds (shown as Official) and Currents (credited "Powered by Currents News
  API"). The TradingView Data API was tried and dropped: its stories open on a page that is gated behind a service, so
  readers cannot read them, and the economic calendar that came with it is off until another source is found. The backend fetches
  each on a schedule within a budget and keeps the results in Redis, so readers never cause a provider call. A failed
  feed is retried after 5, 10, 20 minutes and so on, up to its normal interval. Key: `CURRENTS_API_KEY` (the Fed and
  ECB need none). `GET /news`, `/news/calendar`, `/news/sources` and `GET /market/status`.
- News is stored in the database (`news_items`, `calendar_events`) and Redis is built from it: each fetch is written to
  Postgres first, then the newest of each source is copied to Redis for the pages. If Redis is emptied it is rebuilt
  from the database, not from the providers. Older headlines, currency or source filters and searches are answered
  from the database (with a 15-second memory in front). Headlines are kept 30 days from publication and events 30 days
  after their time; an hourly clean-up deletes the rest. Run `pnpm migrate` for the new tables.
- Up to three Twelve Data keys (`TWELVE_DATA_API_KEY`, `_2`, `_3`, one per free account). Each call goes to a key
  with room left; a key that says it is out of calls (minute or day) is set aside until it resets and the next is
  used. Limits add up (three keys: 24 calls a minute, 2,340 a day) and markets share the total fairly.
- Startup check of the keys: a green line for each key set, a yellow one for each missing, and a red one if none is
  set (then gold and the currency pairs are unavailable). The server starts in every case. Keys are never logged.
- Market picker: one button showing the current market opens a searchable, scrollable list with Forex, Crypto
  and Metals tabs (arrow keys, Enter and Esc work; "eur/usd", "bitcoin" and "gold" all find their market).
- 32 more crypto pairs (every USD pair Alpaca lists except stablecoins), each with its own price precision.
- The chart says so when a market has no live stream on the current data plan, instead of only showing "Delayed".
- Twelve Data free-plan limits: 8 calls a minute and a daily cap of 780 (of 800), shared fairly between markets.
- Six currency pairs (GBPJPY, EURUSD, GBPUSD, CHFJPY, AUDUSD, CADJPY) with per-market price precision.
- Market-closed display: candle answers say whether the market is open; the chart shows
  "Market closed for the weekend · opens Sun 22:00 UTC" (or a daily break). While a market is
  closed, a copy saved after the close is served with no provider call.
- Fair-share provider budget: each provider's calls per minute are split between the markets in use.
- Live feeds stay subscribed from startup; symbols Twelve Data refuses to stream are remembered and
  the chart shows "Delayed" for them instead of waiting.
- The chart retries by itself (up to 3 times) when market data is briefly busy.
- Backend: account sign-up, sign-in and sessions. `POST /auth/register`, `POST /auth/login`,
  `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/logout-all` and `GET /auth/me`.
  Short-lived access tokens (JWT, 15 minutes) and single-use refresh tokens that rotate. Reusing a
  spent refresh token revokes the whole sign-in.
- Backend: PostgreSQL storage for users and refresh tokens, with a versioned migration in `backend/drizzle/`.
- Backend: rate limits on sign-up, sign-in and token routes, including a per-account limit on sign-in.
- Backend: `GET /health` (process is up) and `GET /ready` (database answers).
- Backend: environment validation at startup; the app refuses to start with missing or weak settings.
- Market data check script (`backend/scripts/data-source-check.mjs`) and `backend/.env.example`.
- Product requirements draft in `docs/PRD.md`.
- Product app (`frontend/`, Next.js): sign-up and sign-in screens, and a dashboard showing your account, a theme choice, and sign-out (this device or all devices).
- Two colour themes, teal and navy, switchable from the top bar and the dashboard. The choice is remembered on the device.
- Sign-in security: tokens are only ever in `httpOnly` cookies, so scripts on the page cannot read them. A strict content security policy blocks injected scripts. Sessions renew quietly, and a replayed refresh token ends the session.
- Emails (sent with Resend, HTML templates in `backend/src/email/templates/`): confirm your email, welcome, reset your password, and a notice when your password changes. Links lead to the app. Each has a dark brand header (logo plus the name as live text, so it shows even when images are blocked), a white body, and a footer. The logo loads from the app's own public address once deployed, and is embedded in the email for local testing.
- Forgot password, reset password and confirm email pages in the app, a "Forgot password?" link on sign-in, and a "Send a new confirmation email" button on the dashboard.
- Rate limits on email-sending routes, so the forms can't be used to flood an inbox. Confirmation emails are limited to 3 per hour and 10 per day per user, counted in the database so a restart can't reset them.
- Market data API (backend): `GET /market/symbols` and `GET /market/candles` for gold (XAUUSD, from Twelve Data) and Bitcoin (BTCUSD, from Alpaca) on 1m, 5m, 15m, 30m, 1h, 4h, 1d and 1w. Candles use each provider's own session times. Results are cached in Redis, older history can be paged in, and a saved copy is served if a provider is briefly unreachable.
- Chart page (`/chart`): live gold (XAUUSD) and Bitcoin (BTCUSD) candles in red and green, with a market switch, timeframes from 1 minute to 1 week, scroll back to load older history, a hover readout (open, high, low, close), and the chart keeping itself current: it refreshes on a regular schedule (every 15 seconds on 1-minute candles, up to every 60 seconds on longer ones) and again just after each new candle opens. The server answers from its Redis cache, so the data providers are called about once per candle period for everyone. It uses TradingView's open-source Lightweight Charts, credited with a text link below the chart (see `NOTICE`), and follows your theme. Chart is in the sidebar and the mobile bottom bar.
- The app's page security policy now also allows inline style attributes (Next's own components need them). Scripts remain locked to a per-request nonce.
- First drawing tool, the horizontal line. Pick it in the tool rail beside the chart and click to place a line at that price. Click a line to select it, drag it to move it, change its colour, thickness and style, or delete it (the bin button or the Delete key; Esc cancels a tool). Drawings are saved to your account for each market, so they are there after a reload and on any device, and they stay in place when you change timeframe. Each market keeps up to 200. A lock beside the tools keeps the line tool active so you can click line after line (off by default, as in TradingView), and a style button sets the colour, thickness and style new lines start with; "Use for new lines" on a selected line copies its look. Your default style is saved to your account.
- Drawings: each person is limited to 120 changes a minute (placing, moving, restyling, deleting; reading is never limited), so a runaway page or script can't flood the database. Counted in Redis, so it holds across servers. The Redis cache is now one shared module used by market data and drawings.
- Backend: a warning in the log (at most once a minute) when requests are waiting for a database connection, with what to do about it.
- Six more markets: **GBPJPY, EURUSD, GBPUSD, CHFJPY, AUDUSD and CADJPY**, all from Twelve Data (so they follow its own session times, like gold). Prices now keep the right number of decimals for each market: five for EURUSD, GBPUSD and AUDUSD, three for the yen pairs, two for gold and Bitcoin. This applies everywhere a price is rounded, shown or typed: the price axis and labels, the crosshair readout, where a drawing snaps to, the entry, stop and target of a position, the Fibonacci levels, and the indicator lines. `GET /market/symbols` now says how many decimals each market has. None of the six reports volume, so Volume and VWAP say so for them. The 1-minute to weekly timeframes all work for them.
- More indicators: **RSI**, **MACD**, **Bollinger bands**, **Volume** and **VWAP**, added from the "Add indicator" list in the side panel, next to the moving average.
  - *RSI* (period, price): a line from 0 to 100 in its own pane under the chart, with guide lines at 70, 50 and 30.
  - *MACD* (fast, slow and signal periods, price): the MACD line, its signal line (its own colour) and a column for the gap between them, in a pane of its own. The fast period has to be shorter than the slow one.
  - *Bollinger bands* (period, width in standard deviations, price): an upper and lower band round a middle line (its own colour), on the price chart.
  - *Volume*: a column for each candle, green if it rose and red if it fell, in a pane of its own.
  - *VWAP* (starts again each day, week or month, UTC): the average price weighted by volume, on the price chart.
  Volume and VWAP need a market that reports volume. Bitcoin does; spot gold does not, and the panel says so beside them instead of showing an empty chart. VWAP also says so when the candles are as long as its period. The panes share the height with the price chart and the dividers can be dragged; hiding or removing an indicator takes its pane away. Like the moving average they are saved to your account, up to 20 in all. The backend accepts the new kinds (`rsi`, `macd`, `bollinger`, `volume`, `vwap`) with strict limits on every setting, and a second colour per indicator.
- Tool rail grouped into menus, so it stays short however many tools there are. The tools sit in five groups (Lines, Fibonacci, Zones and boxes, Positions, Tools). Each group is one button that shows the tool you used last: click it to use that tool, or click the small arrow beside it to open the whole group in a list. In that list, the star pins a tool to the top of the rail as a button of its own (up to eight). Which tool each group shows and which tools are pinned are saved to your account, so they are the same on every device (`PATCH /account/preferences` accepts `toolPrefs`; new migration `add_tool_prefs`).
- Indicators, starting with the **moving average**. In the side panel, "Add moving average" puts a line on the chart, worked out from the candles you are looking at (so it follows the live price and any timeframe). Click its name to set the kind (simple, exponential or weighted), the period (1 to 500 candles), the price it follows (close, open, high, low, or the middle of high and low), and its colour, thickness and style, with the same colour picker and saved colours as drawings. The eye switches it off and on without losing its settings, and the bin removes it. You can have up to 20, and they are saved to your account, so the same ones show on every market and every device. New backend routes `GET/POST /indicators` and `PATCH/DELETE /indicators/:id` (a new `indicators` table, migration `add_indicators`), limited to 60 changes a minute.
- Zoom now also works with two clicks (click one corner, a dashed box follows the pointer, click the opposite corner), like every other tool; dragging a box still works. Esc cancels a half-made box. Before, a plain click did nothing, which looked as if the tool was broken.
- Smoother drawing: the side panel and tool rail were being rebuilt on every pointer move (about twelve changes per move on the page while placing a curve), which could stutter on a busy chart. They are now only redrawn when something they show changes.
- Three more tools: **curve**, **eraser** and **zoom**.
  - *Curve* (three clicks): where it starts, where it ends, then a point it passes through. The result is a smooth arc; the middle handle sits on the curve, so dragging it bends the arc. Drag the ends to move them, or the curve itself to move it all. Colour, thickness and style as for lines. New drawing type `curve` in the API.
  - *Eraser*: click a drawing to delete it, or hold the button and sweep across several. Whatever the sweep touched lights up, and goes in one request when you let go, as one step to undo. It stays on until you press Esc or pick another tool, and it also catches the inside of a rectangle, gap or position.
  - *Zoom in*: drag a box over the part of the chart you want; the time and the price both zoom to it, and the tool goes back to the cursor. The Reset zoom button (it is greyed out until you have zoomed) puts the chart back to its normal view, and changing market or timeframe does the same. A click without a box does nothing.
- Every new drawing now stops at its own points; carrying on to the right is something you switch on. This was already so for the rectangle and the retracement, and is now also so for the Fibonacci channel, speed fan and extension (which used to run on to the right edge on their own), and for gaps and blocks. Rays and extended lines still carry on, as that is what they are. Also fixed: with "Extend lines to the right" off, the extension's levels no longer run a fixed distance past point C; they end at B and C. Drawings made earlier keep the setting they were saved with.
- The chart's price axis keeps a fixed minimum width, so the candles no longer shift sideways by a few pixels when a drawing adds price labels to the axis (Fibonacci tools and positions do).
- Long position and Short position tools. Click the entry, then the stop (it has to be on the losing side: below for a long, above for a short; a click on the wrong side is ignored). The target is set at twice the risk and the box ends where you clicked the stop. A green box shows the reward and a red box the risk, each labelled with its price and percent, with the reward-to-risk ratio on the entry line and entry, stop and target prices on the price axis. Drag the target or stop handle, the entry handle (price only), the right edge (how long the box lasts), or the inside of a selected position to move it all. The side panel has the three prices to type exactly (Enter or leaving the box applies them; prices the wrong way round are refused with a message) and the risk, reward and ratio. Undo, redo, list, delete and timeframe changes work as for the other drawings. New drawing types `long-position` and `short-position` in the API; the server refuses prices the wrong way round, also when a position is changed.
- Chart layout for large screens. The tool rail and the side panel now scroll when there is more in them than fits, so no tool or button (such as "Delete all" under a long list of lines) is out of reach. The chart is taller (it uses the window's height instead of stopping at a fixed size, up to very large screens), the chart page's title and spacing are tighter on screens 1100px and wider, and the side panel is wider on screens 1500px and wider. A new Full view button (beside the timeframes) makes the chart fill the whole window; Esc leaves it once nothing else needs cancelling.
- The rest of the Fibonacci tools, five more: **channel**, **speed resistance fan**, **time zones**, **circles** and **spiral**.
  - *Channel* (three clicks, A, B and C): a line through A and B with parallel lines beside it, spaced by how far C is from that line (levels 0 to 4.236, carrying on to the right by default).
  - *Speed fan* (two clicks): lines from the first point through levels (0, 0.25, 0.382, 0.5, 0.618, 0.75, 1) of the move to the second point's moment.
  - *Time zones* (two clicks): vertical lines at the Fibonacci numbers (0, 1, 2, 3, 5, 8, 13...) of the gap between the two points, counted in candles.
  - *Circles* (two clicks): circles around the middle of the two points, at Fibonacci ratios of their distance; the circle for level 1 runs through both points.
  - *Spiral* (two clicks): a golden spiral from the first point through the second, with a Clockwise switch.
  All five work like the other drawings: preview while placing, drag any point to redirect or grab the drawing to move it, switch levels on and off in the side panel (channel, fan, time zones, circles), list, delete, undo and redo, stay in place across timeframes. Level colours are fixed. New drawing types `fib-channel`, `fib-fan`, `fib-time-zones`, `fib-circles` and `fib-spiral` in the API, each with its own list of allowed levels.
- Fibonacci extension tool (trend-based), finishing the Fibonacci set. Click A and B (a move), then C (where price pulled back to): level lines are projected from C by the size of the move from A to B, so level 0 is C, level 1 is a move the same size, and 1.618, 2.618 and so on are targets beyond it. Fourteen levels are available (seven start on), switched on and off in the side panel, each with its price on the line and on the price axis, shaded between neighbours. Drag A, B or C to redirect it, or grab a level line or the lines between the points to move the whole thing; lines carry on to the right edge by default, with a switch to stop them. It also lists, deletes, undoes and stays in place across timeframes. New drawing type `fib-extension` in the API.
- Fibonacci retracement: a new "Extend lines to the right" switch (off by default, as before) carries its level lines on to the right edge of the chart.
- FVG box (fair value gap) and Breaker block tools, built on the rectangle. Click two corners as for a rectangle. Each comes out bullish (green), stopping at the corners you clicked (the "Extend to the right" switch carries it on to the right edge, for zones that stay in play), with its name written inside ("Bullish FVG", "Bullish Breaker"). The side panel has a Bullish / Bearish choice: switching it changes the direction, the label and the green or red colours together as one undo step, and the fill, border, opacity and "extend to the right" settings work as for a rectangle. They resize, move, list, delete, undo and stay in place across timeframes like a rectangle. New drawing types `fvg` and `breaker-block` in the API, with an optional `bias` (`bullish` or `bearish`).
- Rectangle tool. Click one corner, then the opposite corner. It has a border (colour, thickness, style, as for lines) and its own fill: a colour, with an opacity slider from 0 to 100%, and an "Extend to the right" switch that carries the box on to the right edge of the chart (for zones that stay in play). Drag any corner to resize both sides at once, any side to move just that side, or the inside to move the whole box (the inside only grabs once the rectangle is selected, so dragging across a big zone still pans the chart). Works with the line list, delete, undo and redo, and stays in place across timeframes. Drawing styles gain an optional fill colour and opacity (lines ignore them); a rectangle's fill does not change what new lines start with. New drawing type `rectangle` in the API.
- Fixed: after using a tick box, switch or slider in the side panel, Ctrl+Z and Delete did nothing, because the shortcuts treated every input as a text box. They now ignore only boxes you type in.
- Fibonacci retracement tool. Click the start of a move, then its end: level lines are drawn between the two points (0 at the end, 1 at the start), shaded between neighbours, each with its ratio and price on the line and on the price axis. Twelve levels are available (0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.705, 0.786, 0.886, 1, 1.272, 1.618); a new retracement starts with seven and you switch any on or off in the side panel (at least one stays on). Drag either point to redirect it, or grab a level line to move the whole thing. Works with the line list, delete, undo and redo, and stays in place across timeframes. Level colours are fixed; the line between the two points uses the drawing's colour. New drawing type `fib-retracement` in the API.
- Three more line tools, completing the line family: **ray** (starts at the first point, passes through the second and carries on), **extended line** (through two points, continuing past both) and **vertical line** (one click, fixed to a moment in time, with its date and time on the time axis). They behave like the trend line: handles to reshape, drag to move, the same colour, thickness and style options, the line list, delete, and undo and redo. A ray or extended line can be grabbed anywhere along its length, including the part past its points. New drawing types `ray`, `extended-line` and `vertical-line` in the API.
- Trend lines, rays and extended lines: the two points can be grabbed straight away, without selecting the line first, so you can redirect a line in one drag. Hovering a line shows its round handles, and rays and extended lines show small dots at their two points even when not selected, so they no longer look like a plain straight line.
- Undo and redo for drawings: Ctrl+Z (Cmd+Z on Mac) takes back the last change, Ctrl+Y or Ctrl+Shift+Z does it again, and there are Undo and Redo buttons in the tool rail. It covers placing, moving, restyling and deleting (including "Delete all", which comes back with one request: new `POST /drawings/restore`). Up to 100 steps per market, kept until you reload or switch market; dragging through colours counts as one step. The shortcuts are ignored while you type in a box.
- Trend line tool. Pick it in the tool rail, click where the line starts and click again where it ends; a preview follows the pointer in between (Esc cancels). Drag either end to reshape it, or the line itself to move it. Colour, thickness and style work as for horizontal lines, and it appears in the line list and deletes the same ways. Lines are anchored to a moment in time and a price, so they stay in place when you zoom, scroll or switch timeframe (a line drawn on the daily chart is on the same spot on the 1-hour chart). New `trend-line` drawing type in the API (two points, each a time in UTC seconds and a price).
- Chart: a proper colour picker (quick swatches, the system's full picker, and a box for a hex code). Colour changes show at once and are saved after a short pause, so dragging through colours is one save. Whatever look you give a line is also the look the next new line starts with, and the new-line style panel now shows while the line tool is active.
- Chart: colours you pick yourself are kept as presets. Choose a custom colour (from the picker, or by typing a hex code) and it joins your swatches, newest first (up to 12), on every device. Built-in colours aren't repeated, and "Clear" removes your saved ones. Saved to your account (`PATCH /account/preferences` accepts `drawingColors`; new migration `add_drawing_colors`).
- Chart: a side panel on the right holds everything for drawings, which frees the toolbar for more tools. It has the "Stay in drawing mode" switch, the settings of the selected line (colour, thickness, style, delete) or, when none is selected, the style new lines start with, and the list of your lines (below).
- Chart: a list of your lines on the right of the chart (works in any mode). Tick any of them and delete the ticked ones, or delete all on that market after a confirmation. Done with one request (`POST /drawings/delete`, up to 200 ids, only your own are removed).
- App: the side menu can be collapsed to icons on desktop (remembered), and the chart page now uses the full width.
- Backend: database connections now time out waiting after 5 s and queries after 10 s, so one slow query can't hold the shared pool.
- Live prices on the chart: the candle being formed now moves with every price, and a new candle opens the instant a new period starts. A "Live" indicator shows when prices are streaming (and "Delayed" when they are not). Bitcoin's live price is the midpoint of the best bid and ask; gold's comes from Twelve Data. The backend keeps one connection per provider, shared by everyone, and drops it shortly after the last person leaves. Streams go through the app's server, so your login token stays hidden from the page.
- Backend logging: every request is logged (method, path, status, time, caller IP, request id, signed-in user), coloured green for success, yellow for client errors and red for failures. Security events (sign-ins, failed logins, replayed refresh tokens) are tagged and coloured too. Passwords, tokens, cookies, request bodies and email addresses are never written. Colours are built in for development, and production writes plain JSON lines for log tools. An optional log file is available. Every response carries an `X-Request-Id`.
- Settings page with your account details, theme choice and sign-out. The dashboard overview now holds only the workspace; the email confirmation reminder is a slim bar just below the header, with an X that hides it for good (saved on your account). Settings always shows whether your email is confirmed, with a button to send the confirmation email.
- Four themes: teal, navy, light and dark. The choice is saved to your account and follows you to any device. The theme switcher moved from the top bar to Settings and is gone from the sign-in and sign-up pages.
- On phones the sidebar becomes a bottom navigation bar.
- Candles are red and green.
- Landing page (`landing/`, Vite): a light, animated marketing page with the same two themes and logo, linking to sign-up and sign-in in the app.
- Vireo Trading logo (transparent background) in the app, and as the browser tab icon.
- `LICENSE` (proprietary, Vireo Finance).

- Sessions are stored in PostgreSQL, so the backend now starts in production mode (the auth package refuses to run without a persistent session store).

- Terms of Service and Privacy Policy pages in the app, linked from the landing page. Creating an account now needs a tick box agreeing to both; the version accepted and the time are saved with the account (new migration `legal_acceptances`; `POST /auth/register` requires `termsVersion` and `privacyVersion`).

### Changed
- Landing page redesigned: a floating menu, a new top section showing real chart screenshots, feature cards, a list of which drawing tools are live, an AI marking section, Gold and Bitcoin cards, frequently asked questions, and a new closing banner and footer. Darker backgrounds in both themes, and lighter motion that respects the reduced-motion setting.

### Removed
- Backend: the generated sample controller and service.
