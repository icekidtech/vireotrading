# Changelog

All notable changes to Vireo Trading are recorded here, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each release ships one thing to testers.
See [CONTRIBUTING.md](CONTRIBUTING.md) for how entries and commit messages are written.

## [Unreleased]

### Added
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

### Removed
- Backend: the generated sample controller and service.
