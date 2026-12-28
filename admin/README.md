# Vireo Trading admin

The team's dashboard: accounts, the support chat, feedback, contact messages, survey results, system health and a
record of what admins did. It is a separate Next.js app and talks to the same backend as the product.

## Run it

```bash
cd backend && pnpm migrate               # once: adds the admin role and tables
pnpm admin:grant you@example.com         # the account must already exist (create it in the product app)

cd ../admin && pnpm install
cp .env.example .env.local               # set BACKEND_URL
pnpm dev                                 # http://localhost:3100
```

Sign in with the same email and password as in the product. Only accounts with the admin role get in.

## Access

The backend refuses every `/admin` request from an account without the role, whatever this app does. Roles are read on
each request, so removing one takes effect at once. Deploy this app on its own address, and consider putting it behind
a second barrier (a VPN, or your host's access protection).
