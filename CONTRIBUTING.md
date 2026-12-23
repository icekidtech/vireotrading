# Contributing

## Commit messages

We use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`.

- **type:** `feat` (new capability), `fix` (bug), `docs`, `refactor`, `test`, `chore` (tooling, dependencies).
- **scope:** the part touched, such as `backend`, `frontend`, `auth`, `chart`, `db`.
- Examples: `feat(backend): add refresh token rotation`, `fix(frontend): keep drawings after timeframe change`.
- Add `!` after the scope for a breaking change: `feat(auth)!: change token format`.

## Changelog

`CHANGELOG.md` is updated in the same change as the code, under `[Unreleased]`. Group entries under
`Added`, `Changed`, `Fixed` or `Removed`, and write them for a tester, not for a developer.

## Releases

Each release ships one thing to testers. To release: rename `[Unreleased]` to the version and date,
start a new empty `[Unreleased]`, then tag the commit (`git tag v0.1.0`). Tags let us see and return to
exactly what testers had.

## Never commit

`.env` files and any API keys or secrets. `backend/.env.example` lists the variable names only.
