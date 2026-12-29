# Vireo Trading admin

The team's dashboard: accounts, the support chat, feedback, contact messages, survey results, system health and a
record of what admins did. It is a separate Next.js app and talks to the same backend as the product.

## Run it

```bash
cd backend && pnpm migrate               # once: adds the admin tables
pnpm super-admin create                  # on your own computer: asks for an email, name and password (hidden)
# set ADMIN_URL=http://localhost:3100 in backend/.env, and restart the backend

cd ../admin && pnpm install
cp .env.example .env.local               # set BACKEND_URL
pnpm dev                                 # http://localhost:3100
```

Sign in with the super admin's email and password. Other admins are invited from the Team page: they get an email with a link
to choose their own password.

## Who can do what

- **Super admin.** Made only by `pnpm super-admin create` (a script, not part of any build, never uploaded to Vercel). It can
  do everything, and only it can invite admins, make roles and change what each admin may do. If its password is lost:
  `pnpm super-admin reset-password`.
- **Admins.** Invited by the super admin, with a saved **role** (for example Support) and/or individually ticked permissions.
  Each area has a "read" (see it) and a "write" (change it); deleting accounts is a permission of its own. The menu shows only
  what a person may open, and the backend refuses anything else whatever this app does.

## Access

Admin accounts are separate from traders': a different table, different sessions, a different sign-in. An admin's email and
password do not work in the product, and a trader's do not work here. The backend checks the permission on every `/admin`
request and reads it fresh each time, so removing access works at once. Sign-in is limited, locks after repeated wrong
passwords, and sessions end after an hour without use (12 hours at most). Deploy this app on its own address, and consider
putting it behind a second barrier (a VPN, or your host's access protection).
