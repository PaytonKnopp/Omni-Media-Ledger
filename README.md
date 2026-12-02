# Omni-Media Ledger

A personal movie/TV/game/book tracker that actually knows your taste. You tell it what you love (a few clicks, no spreadsheets), and it scores and ranks a library of roughly **5,000 real works** — about 2,000 films, 500 TV series, 500 video games, 2,000 books — based on how well each one matches you specifically. The library keeps growing; works get added as needed or requested. It also tracks what you physically own, keeps a watchlist, and has a bunch of "explore and discover" views for when you don't know what you want yet.

There's nothing to install. It's just a folder — one HTML file plus a `data` folder next to it — that you open in a browser like any web page. No account is required to use it, though you can optionally add one (see [Cloud accounts](#cloud-accounts-follow-you-between-devices) below) so your taste follows you between your phone, laptop, etc.

**Try it, don't just read about it:** open the file (or the hosted link, if you have one) and pick **Look around the PK Sample** on the first screen. That's Payton's (PK) own real, filled-in taste profile, clearly labeled as an example — not something you're editing. Look around, then Export it and Import it back as your own copy any time you want to actually build on it, or just start fresh instead.

---

## The short version

1. Open the app. Pick how you want to start — a quick sample, blank, search-and-pick your favorites, or import a file.
2. Browse the collection. The ring on every card is your match for that title (labelled "Match" once the app knows anything about your taste, "Score" until then), and every card can be expanded for full detail.
3. Click things to teach it your taste: 🥇 Gold / 🥈 Silver / 🥉 Bronze favorite, "mark owned," ✓ "watched / read / played," a personal rating, boost (or bury) a genre or a creator. No JSON, no settings screen — it's all buttons on the cards themselves.
4. The more you click, the better its recommendations get.

That's genuinely most of it. Everything past this point is detail for people who want it.

---

## What you can actually do in it

| Where | What it's for |
| --- | --- |
| **Global Controller** (the home screen) | Search and browse everything. Filter by type, genre, ownership, whether you've watched/read/played it, whether it's part of a franchise/series or a standalone, your own rating, favorite tier, platform/studio/network, and 21 more specific tastes (scariest, funniest, best soundtrack, etc.). **✨ Best Untried Matches** is a one-click setup for "best things I haven't tried yet" — not owned, not finished, not rated, not tiered. Sort by match score, critical/audience score, year, or a custom weighted blend you control with three sliders. |
| **GOAT Profile** | Your declared all-time favorites, and where you build them — search the whole library right there and tier or mark things owned. Movies/TV/Games/Books show your Gold, Silver, and Bronze picks as distinct, labeled groups. Also shows computer-generated recommendations based on what you've already told it you love. |
| **Taste Portrait** | A snapshot of what your collection says about you — genre breakdown, ownership stats, a clickable map of 28 genre families. |
| **Collection** | Your actual physical/digital library, organized by format, plus a "worth upgrading?" audit and gap-finder ("you love this director, here's what you don't own yet"). |
| **Watchlist** | Two lists in one: **Up Next** (things you've saved with the ♡ to get to later) and **Completed** (everything you've marked watched, read or played, with the date). |
| **Contenders Ledger** | 50 upcoming releases being tracked, each with a general hype score and a personal "for you" score. |
| **Creator Archives** | 150 notable directors, authors, and game designers, searchable. |
| **Reference Matrices** | 22 curated top-lists — best soundtracks, scariest, funniest, biggest twists, and more. |
| **Visualization Suite** | Charts and an interactive relationship map showing how works connect to each other and why. |
| **Timeline** | Everything placed on a single timeline, 700 BC to 2027. |

A few other things worth knowing about:

- **Search that forgives you** — accents, capitals and punctuation don't matter, every word is matched on its own (in any order, in any field), title matches come first, and small typos still find the title: "amelie", "godfater", "zelda breath" and "kubrick 1968" all work.
- **✓ Watched / Read / Played** — one tap on any card logs something you've finished. It moves to the Watchlist's Completed section with the date (editable, for things you're logging from before), recommendations stop suggesting it, and the Global Controller can filter by it ("Watched / read / played" or "Not yet").
- **⚙ Franchise / series vs. ◇ Standalone only** — a Global Controller filter pair for "part of a bigger series" (sequels, prequels, spin-offs, shared universes like Star Wars or Discworld) versus one-offs. The ⚙ badge on a card names the franchise when it's one of the curated series.
- **Your filters, next time** — refreshing (or reopening a closed tab, or a bookmark) keeps the Global Controller's filters exactly as they were. Opening the app fresh starts clean, but offers the last set back as one "↺ Restore" chip for a week; tap it to pick up where you left off, or ✕ to forget it. The "Show: Top 100 / 250…" choice is simply remembered. Both stay on the device you set them on.
- **🎲 Surprise Me** — one weighted pick, scoped by medium, mood, pool (everything, what you own, only things new to you, or just your Up Next list), and (for films) how much time you have.
- **💡 Suggest a feature** — a shared box (visible to everyone using the app, not just you) for writing down "it'd be great if…" ideas.
- **Themes** — nine visual looks, pick one from the header.
- **Rabbit Hole** — a guided chain of related works to fall down, one click at a time.
- **"Why this was recommended"** — every match score comes with a plain-English reason, not just a number — including which of your favorites a pick is most like — and says what it's based on ("based on 3 ratings and 2 favorites"). It learns from you how much critical acclaim should count, so crowd-pleaser tastes are matched as well as critics'-darling ones. Until you've rated, tiered or owned something, nothing claims to match your taste.

---

## Favorites: Gold, Silver, Bronze

Instead of one flat "favorite" flag, there are three tiers, right on every result:

- 🥇 **Gold** — your actual all-time favorites. Pins the match score at 100 and drives recommendations the most.
- 🥈 **Silver** — a strong favorite, one notch down.
- 🥉 **Bronze** — you really like it, lighter pull than Silver.

Recommendations lean on Gold first, then Silver, then Bronze, then the rest of what you own — so the more precisely you tier things, the sharper the suggestions get. You can filter or sort by tier too, and tiered cards get a little medal badge so they're easy to spot while browsing.

---

## Making it yours (no file-editing required)

Every card has a compact row of buttons right under it — Gold / Silver / Bronze / Owned / ✓ Watched (Read, Played), plus ☆ Rate for a personal 0-10 rating (one decimal, entirely optional) that blends into that work's match score alongside your tier picks. Expanding a card gives you more: boost a genre, a `−`/`+` stepper to boost *or bury* a specific creator across your whole match scoring, or boost a book's affinity directly. Everything you click updates your recommendations immediately.

If you'd rather build or edit a whole profile at once by hand, `PROFILE_TEMPLATE.md` documents the file format field-by-field with an example — useful for bulk edits, but nobody needs it for day-to-day use.

**Export / Import / Reset**, in the header, let you save your whole setup (taste profile, watchlist, theme, layout preferences) to a file, load it somewhere else, or start over.

---

## Cloud accounts (follow you between devices)

By default, everything lives only in the browser you're using — switch devices and you start fresh. Turning on **cloud accounts** (a one-time, optional setup by whoever's hosting the app, backed by a free Supabase project — see `NOTES.md` → "Cloud accounts (Supabase)" for the technical how-to) changes that: anyone opening the link types a name once, and from then on their taste, collection, and preferences follow that name to any device. Each name's data is kept separately, so one person's picks never mix into another's.

**There's no password, though.** A name is just a name: anyone who types yours gets your account and can change it or delete it. That's a deliberate trade for a small group of friends sharing one link (nobody has to remember a password), not a security feature — so pick a name nobody would guess, don't put anything in it you'd mind someone seeing, and keep an Export as a backup if the account matters to you.

**This copy of the app already has cloud accounts turned on.** Opening it for the first time asks you to pick a name.

Once that's on, the header's **Account** menu (top right) shows who's currently signed in (with a live sync-status indicator) and lets you switch to a different name, or permanently delete that name's cloud account, at any time.

Using the same name on two devices is safe: changes are merged title by title when they sync, so what you tiered on your phone offline and what you rated on your laptop the same day both survive, instead of whichever device saved last erasing the other.

If cloud accounts aren't set up on a particular copy, the app still works exactly the same — your data just stays local to that one browser, and Export/Import become the way to move it around manually.

---

## Getting it running

There's no build step, no server, nothing to compile.

1. Download the repository (or unzip it, if you got it as a zip), **keeping the folder structure intact** — `index.html` needs the `data/` folder next to it.
2. Open `index.html` — double-click it, or drag it into a browser tab.

Done. Works the same from a USB stick, an email attachment, or a phone's Downloads folder — as long as the whole folder travels together.

```
index.html       Page layout, styling, and the cloud-account sign-in/sync code
app/             The application itself
  ledger-app.js    Every screen, the scoring engine, and all the interactions
data/            Reference data, split by type so it can grow independently
  movies.js  tv.js  games.js  books.js    The ~5,000-work library
  creators.js                             Director / auteur / author pantheons
  contenders.js                           Upcoming releases being tracked
  pk-sample.js                            The PK Sample new accounts can start from (a fixed copy,
                                          so signing in as payton can't change it)
scripts/         A data-integrity checker, the stylesheet build, and the recommendation-quality measurement
test/            An automated regression test suite
supabase/        SQL schema for cloud accounts (run once in your Supabase project, if you set one up)
sw.js            Offline support for the hosted copy (a service worker; unused when opened from disk)
```

Nothing here needs building or installing. `index.html` loads the files above directly, so
editing any of them and refreshing the browser is the whole development loop.

> **Using Visual Studio?** Use **File → Open → Folder** (not "Open Project"). There's no Run button to look for — just open `index.html` in a browser.

---

## Privacy — read this before making a copy public

**This particular copy of the app has one real person's actual media collection and taste baked into it as example data.** That's intentional and the person it belongs to is fine with it being public — it's meant as a working demo, not a template to publish blind. If you're setting up your *own* copy: your data goes into your own cloud account (or your own browser's local storage) once you start using it, not into the source file — so a fresh copy of this repo, before anyone signs in, contains only the original example profile, nothing of yours.

There's no name, email, address, or financial information anywhere in the app or its data — what's potentially personal is taste and property (what someone owns and loves), not identity. See `NOTES.md` for the full audit if you want the details.

**API keys:** none are required to run the app at all. If you turn on cloud accounts, one config value (a Supabase project URL + its public "anon" key — not a secret credential) goes in the file; `NOTES.md` explains exactly what it is and isn't.

---

## For anyone curious about the technical details

- **No API keys needed**, ever, for the app to work. It makes zero network requests by default.
- **External dependencies**: Chart.js (loaded from a public CDN), used only for 3 charts in the Visualization Suite — if it can't load, those 3 charts show a friendly message and everything else, including the interactive relationship map, keeps working. When cloud accounts are configured, the Supabase JS client also loads from a public CDN — if it can't load, the app falls back to local-only mode exactly as if cloud accounts weren't configured at all.
- **Fully offline-capable**: no internet connection needed for anything except those 3 charts. Opened from disk, that's simply true. On the hosted link, a service worker (`sw.js`) keeps a copy of the app after your first online visit, so it opens with no connection too (the 3 charts included, once they've loaded online once). With cloud accounts on, edits made offline are saved on the device and upload by themselves when you're back online.
- **Data storage**: without cloud accounts, everything is saved in the browser's own `localStorage` — per browser, per device. It's not backed up by this repository; committing code doesn't save anyone's personal data.
- **Automated tests**: `scripts/validate-corpus.js` is the data-quality gate for the library — duplicates and missing fields, but also score values outside their scale, implausible years and runtimes, placeholder text, unknown values in the closed vocabularies, works no genre family can see, and creators spelled two different ways. (That last set matters because the recommendation engine has no external source of truth: a bad field doesn't error, it just makes every score derived from it quietly worse.) It has no dependencies. `test/regression.js` is a full Playwright browser-automation suite covering onboarding, every screen, filters, and the cloud-account flow (against a mocked cloud, so no real account needed to run it). Both are optional for using the app, but useful if you're changing code:

  ```
  npm install -D playwright-core
  npx playwright install chromium   # once
  npm test                             # everything (~7 min, mostly the browser suite)
  npm run test-fast                    # everything except the browser suite (~15s)
  npm run test-gate                    # corpus consistency gate on real app scores (~15s)
  node test/regression.js --only=account   # one browser flow, by name
  npm run rec-quality                  # how well recommendations find hidden favorites
  npm run build-css                    # after using a Tailwind class the page didn't use before

  npm run validate-corpus              # just the data checks (no browser needed)
  node scripts/validate-corpus.js --report   # ...plus a health report and the next free IDs
  ```

  `ARCHITECTURE.md` → **Corpus data quality** documents every rule and the vocabularies they enforce — worth reading before adding a batch of titles.

  `DATA_RUNBOOK.md` is the operating manual for getting facts and scores into the corpus: which sources are used and which are deliberately not, what may and may not be committed to a public repo, the order the work runs in, and the four measured properties a batch has to satisfy before it counts as done. Follow it for the existing corpus and for every expansion after it. `QUALITY_PASS.md` records *why* each of those rules exists and what was measured to justify it.

Further engineering detail — every design decision, bug found and fixed, and the reasoning behind each — lives in `NOTES.md`, written as a running project log rather than a reference doc.

## Data sources

Film and TV keywords, and the IMDb ids they are matched by, come from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. Audience scores for films and series come from IMDb's public ratings dataset. Book subjects come from OpenLibrary, and game genres and subjects from Wikidata. `DATA_RUNBOOK.md` lists every source and what is taken from each.
