# Working agreement: testing during a session

CI (`.github/workflows/test.yml`) is manual-only: it no longer runs on pull requests, so nothing
runs the full suite unless someone starts it from the Actions tab (or runs `npm test` locally).
Local `npm run lint` and `npm run test-fast` are therefore the only automatic checks. Local runs
exist to get changes committed to the branch quickly.

There are two tiers of checks:

| Command                  | What it covers                                        | Time    |
|--------------------------|-------------------------------------------------------|---------|
| `npm run lint`           | ESLint, including the no-fixed-sleeps rule for tests  | ~3s     |
| `npm run test-fast`      | corpus validation, true-story and language lists current, stylesheet current, schema, fact/substance/score/search/merge harnesses, no prose in committed evidence, corpus batch offsets | ~15s |
| `npm run test-browser`   | the Playwright suite, `test/regression.js`            | ~7 min  |
| `npm run test-gate`      | the corpus consistency gate on real app scores (blank and PK profiles) | ~15s |

`npm test` runs all three in order. `test-fast` already includes the gate's data half (batch
offsets), so a data change that introduces a new batch offset fails there first; see DATA_RUNBOOK.md
Phase D for what to do when it does.

If `test-fast` fails on the stylesheet check, a Tailwind class is used that the compiled block in
`index.html` lacks: run `npm run build-css` and commit the result. Never edit that block by hand.

Rules for Claude when making changes in this repo:

1. **Before committing and pushing to a branch, run `npm run lint` and
   `npm run test-fast`. That's all.** Do not run `npm test` or
   `npm run test-browser` as a pre-commit step; it only runs when the user starts it (Actions tab -> Tests -> Run workflow, or `npm test`).
   While iterating, it's fine to run only the scoped check for what changed
   (`npm run test-schema`, `npm run test-facts`,
   `node scripts/validate-corpus.js`).
2. **Run the browser suite only when it is the point of the work:** a change
   to `test/regression.js` itself, or fixing a regression check that failed
   on CI. Even then, run just the affected flow with
   `node test/regression.js --only=<part of the flow name>` (flow names are
   the `=== ... ===` headers it prints), which takes seconds instead of
   minutes. A full run is only warranted if the user asks for one.
3. **A CI failure is real until proven otherwise.** The suite no longer
   sleeps on the clock (see "Never sleep a fixed number of milliseconds" in
   ARCHITECTURE.md), so a red check is expected to mean something. Don't
   re-run CI hoping for green. Reproduce the failing flow with `--only`,
   and if it only fails on CI, add `OMNI_THROTTLE=4` (slows every page's CPU
   4x, like a busy runner). If it genuinely flaked, say so explicitly, name
   the check, and fix the wait it depends on. Don't lengthen a timeout.
4. **In `test/regression.js`, never wait on the app with
   `waitForTimeout(N)`.** Use `settle(page)`, `waitForBoot(page)` or
   `readWhen(...)`. Lint enforces this. Sleeps racing a slow runner were
   the cause of the suite's chronic flakiness.

Goal: changes get committed to the branch in seconds of checking, and the
full suite runs only when the user asks for it.

# Contenders Ledger rules (every routine and session follows these)

`data/contenders.js` holds two kinds of entry; its header comment says the same.

- **Shared entries** (no `personal` field) are the list everyone sees. Wherever a prompt or a
  routine says the file should hold **50 entries**, it means **50 shared upcoming entries**: no
  `personal`, no `migratedTo`, window not starting "Released" or "Cancelled". Count only those.
- **Personal entries** (`"personal":true`) are the owner's own watchlist picks (they are on the
  watchlist in `data/pk-sample.js`) and are seen only on the owner's account and PK Sample
  accounts. They **never count toward the 50**, are never added by a backfill, and are **never
  removed** for being unverifiable, low-profile, early in development or missing from
  "most anticipated" lists. Verify them like any other entry and keep them.
- **When a personal entry releases**, do not delete it: set its window to
  "Released Month D, YYYY" (and `verified` to today). The next Refresh Ledger run adds it to the
  corpus and sets `migratedTo`; only an entry carrying `migratedTo` is removed, by the quarterly
  refresh after that. A cancelled personal entry stays, with window "Cancelled (reason)".
- **An entry with `ledgerId`** (The Cleaving Stone -> `b171`) already has a corpus record, entered
  before release with estimated scores. "Skip anything already in the corpus" does not apply to it:
  when it releases, the Refresh Ledger run updates that record in place (year, publisher, pages,
  scores, `prov`) and sets `migratedTo` to the same id. Never add a second record, and never drop
  `ledgerId`.
- Never add or remove the `personal` field, never edit `data/pk-sample.js` from a refresh, and
  never add a second entry with the same title as an existing one (personal or shared).
- `node scripts/validate-corpus.js` (part of `test-fast`) checks these rules in its
  Contenders Ledger section. Its "short of 50" line is only a warning.
