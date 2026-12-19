# RasoiOS

Restaurant software for India: table QR ordering, guests calling a waiter from their phone, waiter orders, a live kitchen board, GST billing, UPI, cash and card payments, printable QR card designs, reports, and an admin area to run it as a subscription business with plans by limits and features.

**Built with** React, Vite and Tailwind on Vercel, and Supabase for the database, sign-in, images and live updates.

## Where to look

| I want to | Read |
|---|---|
| Set it up, move version 1 data, deploy | [docs/SETUP.md](docs/SETUP.md) |
| Run it day to day: approvals, payments, backups, limits, problems | [docs/OPERATIONS.md](docs/OPERATIONS.md) |
| Change the code or the database | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Change colours, fonts or screens | [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) |

## Commands

Needs Node.js 22.22 or newer.

| Command | What it does |
|---|---|
| `npm install` | Installs everything. Run it once, and after updates |
| `npm run dev` | Runs the app at http://localhost:3000 |
| `npm test` | Tests the database rules, billing, migration and backups. Needs no Supabase account |
| `npm run lint` | Checks the code for type errors |
| `npm run build` | Makes the production files in `dist/`. Vercel does this for you |
| `npm run admin:create -- you@example.com` | Creates the platform admin |
| `npm run migrate:v1 -- --dry-run` | Shows what moving version 1 data would do |

## Folders

```
api/         the single Vercel function (a few lines)
server/      work that needs the secret key: sign-up, staff accounts, backups, daily job
shared/      types, roles, money maths and form rules used by both sides
src/         the app: components/, features/ (one folder per area) and lib/
supabase/    the database, as numbered SQL files
scripts/     create-admin, and the one-time move from version 1
tests/       run on a real Postgres inside Node
docs/        the four guides above
```
