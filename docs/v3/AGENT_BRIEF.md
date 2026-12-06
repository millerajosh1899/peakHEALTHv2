# Agent brief

**Status: partial import.** Only section B.6 has been supplied so far (2026-12-04).
Paste the rest of the brief's markdown here as it arrives; where this text and the
repo disagree, the repo wins, and `docs/v3/DISCOVERY.md` §12 records the places
they disagreed when v3 started.

## B.6 — Get the repo and confirm it builds

What's happening: downloads the repo and runs its existing tests and build, so you
know the starting point works before any changes.

**CODING PC**

```bash
mkdir -p ~/code && cd ~/code
git clone -b v3-app git@github.com:millerajosh1899/peakHEALTHv2.git
cd peakHEALTHv2
nvm install
npm ci
npm test
npm run build
```

Write down how many tests passed. If `npm test` or `npm run build` fails before any
changes, stop and tell Copilot — the agent needs a working baseline.

If your local copy has uncommitted work from another machine, push it to GitHub from
there first.

### What this repo adds to those steps

- **The branch is `v3-app`, not `master`.** Every v3 change is committed there;
  `master` is the older v0.1.1 build and has no v3 code. Clone with `-b v3-app`
  (or `git checkout v3-app` after a plain clone).
- **`nvm install` is enough — no `[ -f .nvmrc ]` guard needed.** `.nvmrc` pins
  `24`, and `package.json` declares `"engines": { "node": "24.x" }`, so a guard
  only hides the version. On Node 22, `npm ci` still installs but prints
  `EBADENGINE` warnings (`engines 24.x`, jsdom 30).
- **The baseline to record** (at `816d237`): `npm test` passes **43 files, 509
  tests**, and `npm run build` exits 0, generating 12 static routes and a service
  worker with 81 precached URLs.
- **Optional end-to-end tests** are not part of this check. `npm run test:e2e`
  builds, serves `out/` and runs Playwright, whose browsers need system libraries
  a fresh machine may not have: `sudo npx playwright install --with-deps chromium`.
- **Nothing else is uncommitted today.** `v3-app` is clean at `816d237` and pushed,
  so "push your local work first" has nothing to do.
