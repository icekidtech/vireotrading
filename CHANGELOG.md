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

### Removed
- Backend: the generated sample controller and service.
