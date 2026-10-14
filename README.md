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

## Data

Your training lives in IndexedDB and never leaves the device unless you export it.
Settings → **Data Management** downloads a JSON backup or a CSV history, imports
legacy or current files, and can erase everything.

## Testing

- **Pure logic** is unit-tested (PR engine, plate math, dates/streaks, analytics,
  import mappers).
- **Data layer** runs against `fake-indexeddb` in jsdom, exercising the real
  transaction behaviour — including the versioned schema migration
  (`src/lib/db-migration.test.ts`).

## Documentation

- `docs/SYSTEM_DESIGN.md` — the full product spec.
- `docs/DECISIONS.md` — a running log of every non-obvious decision (D-1 … D-18).

## Deployment

`npm run build` emits a self-contained `out/` directory. `netlify.toml` configures
the security headers (CSP, HSTS, `nosniff`) for Netlify, but any static host works —
there is no server runtime and no API routes.

