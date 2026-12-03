# PeakHealth

A local-first workout tracker for progressive overload: plan, log, review and
analyze your training. Everything is stored in IndexedDB on your device, exported
as a static PWA, and works fully offline.

## Stack

- **Next.js 16** (App Router, `output: "export"`) — static site, no server
- **Dexie 4** — IndexedDB, with a versioned schema (`src/lib/db.ts`)
- **Tailwind CSS 4**, **Radix UI**, **recharts** (analytics only, route-split)
- **Serwist** — service worker + PWA manifest
- **Vitest** + **fake-indexeddb** + **jsdom** — unit and integration tests

## Requirements

- Node 24 LTS (userspace install works — no sudo needed)

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | dev server (no service worker in dev) |
| `npm run mock:api` | dev-only home server mock on `http://localhost:8787` |
| `npm run build` | static export + service worker build |
| `npm test` | run the Vitest suite once |
| `npm run test:watch` | Vitest in watch mode |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run verify` | lint + typecheck + test + build — the full gate |

## Architecture

- **Single database handle** (`src/lib/db.ts`). Components never import Dexie
  directly — each feature exposes a `repo.ts` (AD-4).
- **Soft deletes** (`deleted_at` timestamp) with an indexable `deleted` flag so
  "live rows" is an index seek, not a scan.
- **Pure logic** (`src/features/*/logic`) — PR engine, plate math, analytics
  aggregations, import mappers — takes plain data and returns plain data.
- **Import/export** — v1 and v2 JSON + CSV, with a dry-run preview and a
  merge/replace choice (`src/features/data-management`).
- **Sync** — an outbox plus `lib/sync/serverClient.ts` against the home server
  API, only in `'server'` storage mode; local mode never queues anything.

## Data

Your training lives in IndexedDB and never leaves the device unless you export it
or sync it to your own home server. Settings → **Data Management** downloads a
JSON backup or a CSV history, imports legacy or current files, connects a server,
and can erase everything.

## Home server sync (optional)

The app is local-first and works with no server at all. To sync across devices you
point it at your own peakHEALTH home server:

1. `npm run mock:api` starts the dev-only mock (`scripts/dev-mock-api.mjs`) on
   `http://localhost:8787` with the dev credentials `josh` / `devpassword123`
   (`wife` / `devpassword123` is a second account, for checking that data from
   one account never shows at the other).
2. `npm run dev`, then Settings → **Data Management → Server connection**,
   enter the address (`http://localhost:8787` for the mock), test the connection,
   and sign in.

The server address is never hard-coded: it is whatever you type in Settings
(`meta.serverUrl`), and it can be changed or forgotten at any time. Signing out
keeps your data on the device. The server is specified separately in
[`docs/v3/API_CONTRACT.md`](docs/v3/API_CONTRACT.md).

## Testing

- **Pure logic** is unit-tested (PR engine, plate math, dates/streaks, analytics,
  import mappers).
- **Data layer** runs against `fake-indexeddb` in jsdom, exercising the real
  transaction behaviour — including the versioned schema migration
  (`src/lib/db-migration.test.ts`).

## Documentation

- `docs/SYSTEM_DESIGN.md` — the full product spec.
- `docs/DECISIONS.md` — a running log of every non-obvious decision (D-1 … D-18).
- `docs/v3/API_CONTRACT.md` — the home server API contract the app targets.
- `docs/v3/APP_PROGRESS.md` — what each v3 phase changed and how it was checked.
- `docs/archive/` — superseded designs, kept for reference only.

## Deployment

`npm run build` emits a self-contained `out/` directory. `netlify.toml` configures
the security headers (CSP, HSTS, `nosniff`) for Netlify, but any static host works —
there is no server runtime and no API routes.

