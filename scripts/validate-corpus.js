#!/usr/bin/env node
/*
 * Data-quality gate for the corpus files in data/.
 *
 * This started as a structural check (no duplicate IDs, no duplicate titles, required fields
 * present) and that layer is still here, unchanged, at the top. Everything below it exists
 * because "the field is present" turned out to be a very weak definition of "the data is good":
 * a field can be present and still hold a placeholder, a value from the wrong vocabulary, a
 * number outside its scale, or a creator's name spelled a second way -- and every one of those
 * degrades match scores and recommendations silently, with no error anywhere.
 *
 * The rule of thumb for what belongs here: if getting it wrong would quietly make the taste
 * engine worse rather than visibly break something, it needs a check, because nothing else is
 * going to catch it.
 *
 *   node scripts/validate-corpus.js            check; exit 1 on any failure
 *   node scripts/validate-corpus.js --report    check, then print a corpus health report
 *                                               (vocabularies, ranges, next free IDs)
 *
 * Failures are things that are wrong: out-of-range scores, unknown vocabulary values, a work no
 * genre family can see, two spellings of one creator. Warnings are things worth a human's eye but
 * legitimately a judgement call -- they never fail the build.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REPORT = process.argv.includes('--report');

/* ===================== what each medium is required to look like ===================== */

// 0-100 index fields. Every one of these feeds the scoring engine directly, so a value outside
// the scale doesn't error -- it just silently distorts every match score derived from it.
const SCALE_FIELDS = {
  movies: ['metrics.criticalScore', 'metrics.audienceScore', 'physicalMediaFidelity.transferFidelity',
    'physicalMediaFidelity.audioSoundscape', 'physicalMediaFidelity.cinematographyScore',
    'atmosphericDreadIndex', 'ontologicalComplexity'],
  tvShows: ['metrics.criticalScore', 'metrics.audienceScore', 'physicalMediaFidelity.transferFidelity',
    'physicalMediaFidelity.audioSoundscape', 'physicalMediaFidelity.cinematographyScore',
    'atmosphericDreadIndex', 'ontologicalComplexity'],
  videoGames: ['metrics.criticalScore', 'metrics.audienceScore',
    'engineeringFidelity.engineGraphicsPerformance', 'engineeringFidelity.artDirection',
    'immersionTensionIndex', 'systemsComplexity'],
  books: ['metrics.criticalScore', 'metrics.audienceScore', 'craft.proseCraft', 'craft.ideaDensity',
    'atmosphericDreadIndex', 'ontologicalComplexity'],
};

// Magnitude fields: not 0-100, but each has a range outside which the value is certainly a typo
// (a 12-minute feature film, a 90,000-page book) rather than an unusual work.
const RANGE_FIELDS = {
  movies: { year: [1880, 2035], runtime: [20, 600] },
  tvShows: { year: [1930, 2035], totalSeasons: [1, 60] },
  videoGames: { year: [1958, 2035], averagePlaytime: [1, 500] },
  books: { year: [-2500, 2035], pages: [10, 5000] },
};

// Closed vocabularies. A value outside these is a data-entry slip, and the cost is invisibility:
// the Global Controller's TV structure filter only understands the two structuralType values, so
// a third spelling makes those series unreachable by it rather than raising anything.
const VOCAB = {
  tvShows: { 'formats.structuralType': ['Limited/Mini-Series', 'Multi-Season Epic'] },
  movies: { 'contextTags.formatType': ['Feature Film'] },
  books: {
    // The physical binding -- drives "Edition Quality" and the Collection tab's shelf grouping.
    format: ['Hardcover', 'Paperback', 'Deluxe', 'Boxed Set'],
    // The book's FORM (what kind of object it is), the counterpart of a film's "Feature Film".
    'contextTags.formatType': ['Novel', 'Non-Fiction', 'Poetry', 'Short Stories', 'Graphic Novel',
      'Memoir', 'Essays'],
  },
};

const SECTIONS = [
  { key: 'movies', file: 'data/movies.js', varName: 'movies', idPrefix: 'm',
    required: ['id', 'title', 'year', 'creator', 'studio', 'runtime', 'genres', 'metrics',
      'physicalMediaFidelity', 'atmosphericDreadIndex', 'ontologicalComplexity', 'contextTags'] },
  { key: 'tvShows', file: 'data/tv.js', varName: 'tvShows', idPrefix: 't',
    required: ['id', 'title', 'year', 'creator', 'networkStreamer', 'totalSeasons', 'genres', 'metrics',
      'physicalMediaFidelity', 'atmosphericDreadIndex', 'ontologicalComplexity', 'formats', 'contextTags'] },
  { key: 'videoGames', file: 'data/games.js', varName: 'videoGames', idPrefix: 'g',
    required: ['id', 'title', 'year', 'creator', 'platformAvailability', 'averagePlaytime', 'genres',
      'metrics', 'engineeringFidelity', 'immersionTensionIndex', 'systemsComplexity', 'contextTags'] },
  { key: 'books', file: 'data/books.js', varName: 'books', idPrefix: 'b',
    required: ['id', 'title', 'year', 'creator', 'publisher', 'pages', 'genres', 'metrics', 'craft',
      'atmosphericDreadIndex', 'ontologicalComplexity', 'format', 'contextTags'] },
];

let failures = 0, warnings = 0;
function check(label, cond) {
  if (cond) console.log('  ok   - ' + label);
  else { console.log('  FAIL - ' + label); failures++; }
}
function warn(label, lines) {
  console.log('  warn - ' + label);
  (lines || []).slice(0, 8).forEach(l => console.log('     ' + l));
  if ((lines || []).length > 8) console.log('     ...and ' + (lines.length - 8) + ' more');
  warnings++;
}
function detail(lines, cap) {
  (lines || []).slice(0, cap || 10).forEach(l => console.log('     ' + l));
  if ((lines || []).length > (cap || 10)) console.log('     ...and ' + (lines.length - (cap || 10)) + ' more');
}
const dig = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);

/* ===================== load ===================== */

const loaded = {};
console.log('\n=== data/ corpus files ===');
let total = 0;
for (const sec of SECTIONS) {
  const filePath = path.join(ROOT, sec.file);
  let records;
  try {
    const src = fs.readFileSync(filePath, 'utf8');
    // Each data file is a classic script declaring `const <varName>=[...]` in global
    // scope (loaded via <script src> so it works under file:// -- see NOTES.md). Running
    // it in a fresh Function scope and returning the variable is the simplest way to
    // parse it without adding a JSON-with-comments dependency.
    records = new Function(src + '\nreturn ' + sec.varName + ';')();
  } catch (e) {
    check(sec.key + ' (' + sec.file + ') parses as valid JS', false);
    console.log('     ' + e.message);
    continue;
  }
  check(sec.key + ' (' + sec.file + ') parses as valid JS (' + records.length + ' records)', true);
  loaded[sec.key] = records;

  const ids = new Set();
  const dupIds = [];
  const titles = new Set();
  const dupTitles = [];
  const missingFields = [];
  for (const r of records) {
    if (ids.has(r.id)) dupIds.push(r.id); else ids.add(r.id);
    const t = (r.title || '').toLowerCase();
    if (titles.has(t)) dupTitles.push(r.title); else titles.add(t);
    const missing = sec.required.filter(f => !(f in r));
    if (missing.length) missingFields.push(r.id + ': ' + missing.join(','));
    if (r.id && !new RegExp('^' + sec.idPrefix + '\\d+$').test(r.id)) {
      missingFields.push(r.id + ': id does not match expected prefix "' + sec.idPrefix + '"');
    }
  }
  check(sec.key + ' has no duplicate IDs', dupIds.length === 0);
  if (dupIds.length) console.log('     duplicates: ' + dupIds.join(', '));
  check(sec.key + ' has no duplicate titles (case-insensitive)', dupTitles.length === 0);
  if (dupTitles.length) console.log('     duplicates: ' + dupTitles.join(', '));
  // The same work entered twice under two spellings of its title: same year and creator, and a
  // title equal once a "(novel)"-style qualifier, a leading article, accents, punctuation, "and
  // Other Poems", a Roman numeral and a British/American spelling are set aside. Nineteen such
  // pairs (Gone Girl / Gone Girl (novel), Alan Wake 2 / Alan Wake II, ...) were merged on
  // 2026-09-25 via RETIRED_WORK_IDS; this keeps a new one from slipping in.
  const workKey = r => {
    const t = String(r.title || '').replace(/\bII\b/g, '2').replace(/\bIII\b/g, '3')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/\([^)]*\)/g, ' ').replace(/:.*$/, '').replace(/\band other (poems|stories)\b/g, ' ')
      .replace(/^\s*(the|a|an)\s+/, '').replace(/our\b/g, 'or').replace(/ll/g, 'l').replace(/[^a-z0-9]+/g, '');
    return r.year + '|' + String(r.creator || '').toLowerCase() + '|' + t;
  };
  const byWork = new Map();
  for (const r of records) { const k = workKey(r); if (!byWork.has(k)) byWork.set(k, []); byWork.get(k).push(r.id + ' "' + r.title + '"'); }
  const twice = [...byWork.values()].filter(v => v.length > 1).map(v => v.join(' = '));
  check(sec.key + ' has no work entered twice under two spellings of its title', twice.length === 0);
  if (twice.length) console.log('     duplicates: ' + twice.join('; '));
  check(sec.key + ' records all have required fields', missingFields.length === 0);
  detail(missingFields);
  total += records.length;
}
console.log('  total records: ' + total);

/* ===================== value quality ===================== */

console.log('\n=== field values ===');
const PLACEHOLDER = /^(—|-|--|n\/?a|tbd|tba|todo|unknown|\?+|null|undefined)$/i;

for (const sec of SECTIONS) {
  const records = loaded[sec.key];
  if (!records) continue;

  // Every index the scoring engine reads must actually be a number on the 0-100 scale it assumes.
  const offScale = [];
  for (const f of SCALE_FIELDS[sec.key] || []) {
    for (const r of records) {
      const v = dig(r, f);
      if (typeof v !== 'number' || !isFinite(v)) offScale.push(r.id + ' ' + f + ' = ' + JSON.stringify(v) + ' (not a number)');
      else if (v < 0 || v > 100) offScale.push(r.id + ' ' + f + ' = ' + v + ' (outside 0-100)');
    }
  }
  check(sec.key + ': all scoring indices are numbers on the 0-100 scale', offScale.length === 0);
  detail(offScale);

  // Magnitude fields inside a range where a wrong value means a typo, not an unusual work.
  const offRange = [];
  for (const [f, [lo, hi]] of Object.entries(RANGE_FIELDS[sec.key] || {})) {
    for (const r of records) {
      const v = dig(r, f);
      if (typeof v !== 'number' || !isFinite(v)) offRange.push(r.id + ' ' + f + ' = ' + JSON.stringify(v) + ' (not a number)');
      else if (v < lo || v > hi) offRange.push(r.id + ' "' + r.title + '" ' + f + ' = ' + v + ' (expected ' + lo + '..' + hi + ')');
    }
  }
  check(sec.key + ': year/runtime/pages/seasons within plausible ranges', offRange.length === 0);
  detail(offRange);

  // Closed vocabularies -- an unknown value here doesn't error, it makes the record unreachable
  // by whichever filter reads the field.
  const offVocab = [];
  for (const [f, allowed] of Object.entries(VOCAB[sec.key] || {})) {
    for (const r of records) {
      const v = dig(r, f);
      if (!allowed.includes(v)) offVocab.push(r.id + ' "' + r.title + '" ' + f + ' = ' + JSON.stringify(v) + ' (expected one of: ' + allowed.join(', ') + ')');
    }
  }
  if (Object.keys(VOCAB[sec.key] || {}).length) {
    check(sec.key + ': closed-vocabulary fields only hold known values', offVocab.length === 0);
    detail(offVocab);
  }

  // Text fields that must carry real content. A placeholder here is worse than a missing field,
  // because the required-fields check above passes and the placeholder renders straight onto a card.
  const badText = [];
  for (const r of records) {
    for (const f of ['title', 'creator']) {
      const v = r[f];
      if (typeof v !== 'string' || !v.trim()) badText.push(r.id + ': ' + f + ' is empty');
      else if (PLACEHOLDER.test(v.trim())) badText.push(r.id + ': ' + f + ' is a placeholder (' + v + ')');
    }
    const j = ((r.contextTags || {}).justification || '').trim();
    if (!j) badText.push(r.id + ' "' + r.title + '": contextTags.justification is empty');
    else if (PLACEHOLDER.test(j)) badText.push(r.id + ' "' + r.title + '": justification is a placeholder (' + j + ')');
    const vibe = ((r.contextTags || {}).vibeTime || '').trim();
    if (!vibe) badText.push(r.id + ' "' + r.title + '": contextTags.vibeTime is empty');
    else if (PLACEHOLDER.test(vibe)) badText.push(r.id + ' "' + r.title + '": vibeTime is a placeholder (' + vibe + ')');
  }
  check(sec.key + ': title / creator / vibe / justification are real text, not placeholders', badText.length === 0);
  detail(badText);

  // Genres drive families, boosts, certification and half the discovery surfaces. An empty or
  // duplicated list is not a judgement call, it is a broken record.
  const badGenres = [];
  for (const r of records) {
    const g = r.genres;
    if (!Array.isArray(g) || !g.length) { badGenres.push(r.id + ' "' + r.title + '": genres is empty'); continue; }
    if (g.some(x => typeof x !== 'string' || !x.trim())) badGenres.push(r.id + ': genres contains an empty entry');
    const seen = new Set(), dup = [];
    g.forEach(x => { const k = String(x).toLowerCase(); if (seen.has(k)) dup.push(x); else seen.add(k); });
    if (dup.length) badGenres.push(r.id + ' "' + r.title + '": duplicate genre ' + dup.join(', '));
  }
  check(sec.key + ': every record has a non-empty, duplicate-free genre list', badGenres.length === 0);
  detail(badGenres);

  // Placeholder flooding: the classic bulk-import failure is a whole batch sharing one filler
  // value. Any single value holding more than half a field is worth a look -- it is legitimate
  // for e.g. movies.contextTags.formatType, which is why this warns rather than fails.
  const flooded = [];
  for (const f of (SCALE_FIELDS[sec.key] || []).concat(Object.keys(RANGE_FIELDS[sec.key] || {}))) {
    const freq = {};
    records.forEach(r => { const v = dig(r, f); freq[v] = (freq[v] || 0) + 1; });
    const [val, count] = Object.entries(freq).sort((a, b) => b[1] - a[1])[0] || [];
    if (count && count / records.length > 0.5) {
      flooded.push(f + ': ' + Math.round(100 * count / records.length) + '% of records share the value ' + val);
    }
  }
  if (flooded.length) warn(sec.key + ': a single value dominates a numeric field (possible placeholder fill)', flooded);
}

/* ===================== provenance stamps ===================== */

/* A record may carry prov:{facts,checked,src,indices} saying how its facts got there. The stamp
   is optional -- a record without one is an unverified estimate, which the app says out loud --
   but a stamp that IS present has to be honest and well-formed, because it is the one thing in
   the corpus that claims a fact was checked. Enforced here so a malformed or vocabulary-drifted
   stamp cannot quietly read as "verified". See QUALITY_PASS.md decision 13. */
{
  const FACTS = ['sourced', 'estimated', 'edition-dependent', 'corroborated'];
  const INDICES = ['rubric-v1', 'unscored'];
  const bad = [];
  let stamped = 0, sourced = 0;
  for (const sec of SECTIONS) {
    for (const r of (loaded[sec.key] || [])) {
      if (!('prov' in r)) continue;
      stamped++;
      const s = r.prov;
      if (s === null || typeof s !== 'object' || Array.isArray(s)) {
        bad.push(r.id + ': prov is not an object'); continue;
      }
      const extra = Object.keys(s).filter(k => ['facts', 'checked', 'src', 'indices'].indexOf(k) < 0);
      if (extra.length) bad.push(r.id + ': prov has unknown keys ' + extra.join(','));
      if (FACTS.indexOf(s.facts) < 0) bad.push(r.id + ': prov.facts must be one of ' + FACTS.join('|') + ' (got ' + JSON.stringify(s.facts) + ')');
      if (INDICES.indexOf(s.indices) < 0) bad.push(r.id + ': prov.indices must be one of ' + INDICES.join('|') + ' (got ' + JSON.stringify(s.indices) + ')');
      if (s.checked !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(s.checked))) bad.push(r.id + ': prov.checked must be YYYY-MM-DD');
      if (s.facts === 'sourced') sourced++;
      // "edition-dependent" and "corroborated" are evidence-backed claims too -- one says the
      // harness checked and found the field genuinely varies by copy, the other says a live source
      // was checked and the corpus's existing value is the one that matched it. Both are exactly as
      // much a claim to back up as "sourced" is. A stamp claiming any of the three without saying
      // where it looked is not sourced.
      if (s.facts === 'sourced' || s.facts === 'edition-dependent' || s.facts === 'corroborated') {
        if (!s.src || typeof s.src !== 'string' || !s.src.trim()) bad.push(r.id + ': prov.facts is "' + s.facts + '" but no prov.src names where from');
        if (!s.checked) bad.push(r.id + ': prov.facts is "' + s.facts + '" but no prov.checked date');
      }
    }
  }
  check('provenance stamps are well-formed (' + stamped + ' stamped, ' + sourced + ' claiming sourced facts)', bad.length === 0);
  detail(bad);
}

/* ===================== reception source stamps ===================== */

/* RUBRIC.md "Reception fields": every reception value carries its source and retrieval date, and
   one source applies uniformly per field -- a field that is half sourced is two scales wearing one
   name. Film and TV audienceScore is IMDb's user rating x10 (scripts/apply-imdb-audience.js), so
   EVERY movie and TV record must say where its value came from: either
     audienceSrc:{src:"IMDb", id:"tt...", checked:"YYYY-MM-DD"}
   or, for a work IMDb genuinely has no title for,
     audienceSrc:{src:"estimated", why:"..."}  -- the reason is required, so "estimated" can't
   become a quiet way to skip a work. Critic scores, and games' and books' audience scores, have
   no source applied yet; a stamp on them would claim one, so none is allowed. */
{
  const bad = [];
  const byImdb = {};
  let imdb = 0, est = 0;
  for (const sec of SECTIONS) {
    const sourced = sec.key === 'movies' || sec.key === 'tvShows';
    for (const r of (loaded[sec.key] || [])) {
      const m = r.metrics || {};
      const extra = Object.keys(m).filter(k => ['criticalScore', 'audienceScore', 'audienceSrc'].indexOf(k) < 0);
      if (extra.length) bad.push(r.id + ': metrics has unknown keys ' + extra.join(','));
      const s = m.audienceSrc;
      if (!sourced) {
        if (s !== undefined) bad.push(r.id + ': audienceSrc on a ' + sec.key + ' record, but no audience source is applied to that medium');
        continue;
      }
      if (s === undefined) { bad.push(r.id + ' "' + r.title + '": no metrics.audienceSrc -- every movie/TV audience score must name its source'); continue; }
      if (s === null || typeof s !== 'object' || Array.isArray(s)) { bad.push(r.id + ': audienceSrc is not an object'); continue; }
      if (s.src === 'IMDb') {
        imdb++;
        const x = Object.keys(s).filter(k => ['src', 'id', 'checked'].indexOf(k) < 0);
        if (x.length) bad.push(r.id + ': audienceSrc has unknown keys ' + x.join(','));
        if (!/^tt\d{7,}$/.test(String(s.id))) bad.push(r.id + ': audienceSrc.id must be an IMDb id (tt...), got ' + JSON.stringify(s.id));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s.checked))) bad.push(r.id + ': audienceSrc.checked must be YYYY-MM-DD');
        (byImdb[s.id] = byImdb[s.id] || []).push(r.id + ' "' + r.title + '"');
      } else if (s.src === 'estimated') {
        est++;
        const x = Object.keys(s).filter(k => ['src', 'why'].indexOf(k) < 0);
        if (x.length) bad.push(r.id + ': audienceSrc has unknown keys ' + x.join(','));
        if (typeof s.why !== 'string' || !s.why.trim()) bad.push(r.id + ': audienceSrc is "estimated" but gives no reason (why)');
      } else {
        bad.push(r.id + ': audienceSrc.src must be "IMDb" or "estimated", got ' + JSON.stringify(s.src));
      }
    }
  }
  check('movie/TV audience scores all name their source (' + imdb + ' IMDb, ' + est + ' estimated with a reason)', bad.length === 0);
  detail(bad);
  // Two records pointing at one IMDb title is either a duplicate work in the corpus or a mismatch.
  const shared = Object.entries(byImdb).filter(([, ids]) => ids.length > 1).map(([id, ids]) => id + ': ' + ids.join(', '));
  if (shared.length) warn('records sharing one IMDb title (a duplicate record, or a wrong match)', shared);
}

/* ===================== retired duplicate ids ===================== */

/* app/format.js RETIRED_WORK_IDS lists records merged away as duplicates, each pointing at the
   record it became; saved profiles are remapped through it at boot. A retired id back in the
   corpus would split a person's rating between two records again, and a retirement pointing at a
   record that no longer exists would silently drop what it carried. */
{
  const src = fs.readFileSync(path.join(ROOT, 'app/format.js'), 'utf8');
  const m = src.match(/const RETIRED_WORK_IDS=\{[\s\S]*?\n\};/);
  if (!m) {
    check('RETIRED_WORK_IDS can be read out of app/format.js', false);
  } else {
    const RETIRED = new Function(m[0] + '\nreturn RETIRED_WORK_IDS;')();
    const ids = new Set(SECTIONS.flatMap(sec => (loaded[sec.key] || []).map(r => r.id)));
    const back = Object.keys(RETIRED).filter(id => ids.has(id));
    const dangling = Object.entries(RETIRED).filter(([, to]) => !ids.has(to)).map(([from, to]) => from + ' -> ' + to);
    check('no retired duplicate id is back in the corpus (' + Object.keys(RETIRED).length + ' retired)', !back.length);
    detail(back);
    check('every retired id points at a record that exists', !dangling.length);
    detail(dangling);
  }
}

/* ===================== genre families ===================== */

// GENRE_FAMILIES is the map every family-based surface reads: the Controller's genre filter, the
// Taste Portrait's family lens, cross-medium pairings, the rabbit hole, the relationship graph.
// A genre string no family regex matches is invisible to all of them, and a work whose *every*
// genre is like that drops out of them entirely. Reading the live map out of the app (rather than
// keeping a second copy here) is what stops this check from drifting away from what ships.
console.log('\n=== genre families ===');
{
  const appSrc = fs.readFileSync(path.join(ROOT, 'app/ledger-app.js'), 'utf8');
  const m = appSrc.match(/const GENRE_FAMILIES=\[[\s\S]*?\n\];/);
  if (!m) {
    check('GENRE_FAMILIES can be read out of app/ledger-app.js', false);
  } else {
    const FAMILIES = new Function(m[0] + '\nreturn GENRE_FAMILIES;')();
    check('GENRE_FAMILIES read from app/ledger-app.js (' + FAMILIES.length + ' families)', true);
    const orphanWorks = [], orphanGenres = {};
    for (const sec of SECTIONS) {
      for (const r of loaded[sec.key] || []) {
        const joined = (r.genres || []).join(' ');
        if (!FAMILIES.some(f => f[1].test(joined))) {
          orphanWorks.push(sec.key + ' ' + r.id + ' "' + r.title + '" genres=' + JSON.stringify(r.genres));
        }
        for (const g of (r.genres || [])) {
          if (!FAMILIES.some(f => f[1].test(g))) orphanGenres[g] = (orphanGenres[g] || 0) + 1;
        }
      }
    }
    check('every work maps to at least one genre family', orphanWorks.length === 0);
    detail(orphanWorks);
    if (Object.keys(orphanGenres).length) {
      warn('genre strings that match no family (invisible to the family lens and family filters)',
        Object.entries(orphanGenres).sort((a, b) => b[1] - a[1]).map(e => e[0] + ' (' + e[1] + ' works)'));
    } else {
      check('every genre string maps to at least one family', true);
    }

    // A COMPOUND family label used as a raw genre ("Literary & Poetry" on a prose novel) is
    // redundant at best, and at worst it feeds substring matches meant for real genres -- which is
    // exactly how 200 prose novels once got certified as "Verse" off the "Poetry" half of that
    // label. Only compound names (the ones carrying a & or /) are flagged: a family like "Drama"
    // or "Horror" shares its name with a perfectly real genre, so flagging those would bury the
    // signal under 400 false positives. Advisory either way -- which of these to split into real
    // genres is a curation call, not something the build should reject.
    const asGenre = {};
    const compoundFamilies = FAMILIES.map(f => f[0]).filter(n => /[&/]/.test(n));
    for (const sec of SECTIONS) {
      for (const r of loaded[sec.key] || []) {
        for (const g of (r.genres || [])) if (compoundFamilies.includes(g)) asGenre[g] = (asGenre[g] || 0) + 1;
      }
    }
    if (Object.keys(asGenre).length) {
      warn('compound genre-family labels used as raw genre values (redundant; can skew substring matching)',
        Object.entries(asGenre).sort((a, b) => b[1] - a[1]).map(e => '"' + e[0] + '" on ' + e[1] + ' works'));
    }
  }
}

/* ===================== genre taxonomy ===================== */

// data/genre-taxonomy.js declares what every genre tag inherits from, and it is what replaces
// substring matching on genres. That only holds if it stays complete: a tag missing from it
// inherits nothing, so it silently stops matching any boost or filter above its own exact name --
// a new "Folk Horror" would quietly become invisible to a Horror boost. Nothing would error.
//
// So a genre entering the corpus without declaring its parents is a build failure, not a warning.
console.log('\n=== genre taxonomy ===');
{
  const taxPath = path.join(ROOT, 'data/genre-taxonomy.js');
  if (!fs.existsSync(taxPath)) {
    check('data/genre-taxonomy.js exists', false);
  } else {
    let TAX, VIRTUAL = [];
    try {
      const taxSrc = fs.readFileSync(taxPath, 'utf8');
      TAX = new Function(taxSrc + '\nreturn GENRE_TAXONOMY;')();
      VIRTUAL = new Function(taxSrc + '\nreturn typeof GENRE_VIRTUAL_ROOTS!=="undefined"?GENRE_VIRTUAL_ROOTS:[];')();
      check('genre taxonomy parses (' + Object.keys(TAX).length + ' tags)', true);
    } catch (e) {
      check('genre taxonomy parses', false);
      console.log('     ' + e.message);
      TAX = null;
    }
    if (TAX) {
      const used = new Set();
      for (const sec of SECTIONS) for (const r of loaded[sec.key] || []) (r.genres || []).forEach(g => used.add(g));
      const missing = [...used].filter(g => !TAX[g]);
      check('every genre in the corpus is declared in the taxonomy', missing.length === 0);
      detail(missing.map(g => '"' + g + '" is used by works but has no taxonomy entry'));

      // A parent nothing carries is a boost target that can never match. Catching it here is the
      // difference between "that filter returns nothing" and "that filter is broken".
      // A parent may be a real tag OR a declared virtual root (a concept nothing is tagged with
      // directly, like "Time"). Anything else is a boost target that can never match.
      const known = new Set(Object.keys(TAX).concat(VIRTUAL));
      const danglingParents = [];
      for (const [tag, parents] of Object.entries(TAX)) {
        if (!Array.isArray(parents) || !parents.length) { danglingParents.push('"' + tag + '" has no entries (must at least contain itself)'); continue; }
        if (!parents.includes(tag)) danglingParents.push('"' + tag + '" does not include itself');
        parents.filter(p => !known.has(p)).forEach(p => danglingParents.push('"' + tag + '" inherits from "' + p + '", which is neither a tag nor a declared virtual root'));
      }
      check('every taxonomy entry includes itself and inherits only from real tags', danglingParents.length === 0);
      detail(danglingParents);

      // Family membership is now a per-tag lookup rather than a regex over a joined string, so a
      // tag with no family entry is invisible to the family lens, the family filters, cross-medium
      // pairings, the rabbit hole and the graph -- all at once, while its own card looks fine.
      let FAMOF = null;
      try {
        FAMOF = new Function(fs.readFileSync(taxPath, 'utf8') +
          '\nreturn typeof GENRE_FAMILY_OF!=="undefined"?GENRE_FAMILY_OF:null;')();
      } catch (e) { FAMOF = null; }
      check('genre taxonomy declares a family map', !!FAMOF);
      if (FAMOF) {
        const noFamily = [...used].filter(g => !Array.isArray(FAMOF[g]) || !FAMOF[g].length);
        check('every genre in use belongs to at least one genre family', noFamily.length === 0);
        detail(noFamily.map(g => '"' + g + '" has no family, so every work carrying it drops out of the family lens'));
      }

      // Unused entries are not an error -- keeping a tag's declaration after its last work is
      // retagged is harmless, and deleting it would only make the next use re-derive it.
      const orphans = Object.keys(TAX).filter(t => !used.has(t) && !VIRTUAL.includes(t));
      if (orphans.length) {
        warn('taxonomy declares tags no work currently uses (harmless; they are ready if reused)',
          orphans.map(t => '"' + t + '"'));
      }
    }
  }
}

/* ===================== creator identity ===================== */

// Two spellings of one person split their filmography in half everywhere it matters: a creator
// boost (matched with String.includes) only lifts one of them, Creator Archives shows two entries,
// "% of their work you own" is computed against the wrong denominator, and the relationship graph
// draws two unconnected nodes. Nothing errors -- the recommendations are just quietly worse.
console.log('\n=== creator identity ===');
{
  const all = [];
  for (const sec of SECTIONS) for (const r of loaded[sec.key] || []) all.push(r);
  const counts = {};
  all.forEach(r => { counts[r.creator] = (counts[r.creator] || 0) + 1; });

  const strip = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Two keys, because the same collision hides in two different shapes:
  //   tight  -- catches diacritics and punctuation ("T. S. Eliot" vs "T.S. Eliot")
  //   people -- catches separator and abbreviation variants of a duo, including the shared-surname
  //             form ("Joel & Ethan Coen" is the same pair as "Joel Coen, Ethan Coen")
  const tight = s => strip(s).replace(/[^a-z0-9]/g, '');
  const people = s => {
    const parts = strip(s).split(/\s*(?:&|,|\band\b)\s*/).map(x => x.trim()).filter(Boolean);
    const surname = (parts[parts.length - 1] || '').split(/\s+/).pop();
    // "joel" + "ethan coen" -> "joel coen" + "ethan coen", so the two spellings converge.
    return parts.map(p => (p.split(/\s+/).length === 1 && surname && p !== surname ? p + ' ' + surname : p)).sort().join('|');
  };

  const collisions = [];
  for (const keyFn of [tight, people]) {
    const buckets = {};
    Object.keys(counts).forEach(n => { (buckets[keyFn(n)] = buckets[keyFn(n)] || new Set()).add(n); });
    Object.values(buckets).filter(v => v.size > 1).forEach(v => {
      const line = [...v].map(n => '"' + n + '" (' + counts[n] + ' works)').join('  vs  ');
      if (!collisions.includes(line)) collisions.push(line);
    });
  }
  check('no creator is spelled two different ways (' + Object.keys(counts).length + ' distinct creators)', collisions.length === 0);
  detail(collisions);

  // Softer signal: one person's work split across two credit strings, where NO single creator
  // boost can cover both.
  //
  // The test that matters is substring containment, because that is literally how a boost is
  // applied (`x.creator.includes(boostName)` in ledger-app.js). If the shorter credit is a
  // substring of the longer one, a boost on the shorter name already lifts both and there is
  // nothing to report:
  //     "Jeff VanderMeer"   ⊂ "Ann & Jeff VanderMeer"    -> covered, silent
  //     "Peter Farrelly"    ⊂ "Bobby & Peter Farrelly"   -> covered, silent
  //     "Joel & Ethan Coen" ⊄ "Joel Coen"                -> nothing covers both, warn
  // An earlier version flagged every same-surname pair and reported all three of those, which
  // meant two thirds of it was noise about credits that already work. Same-surname is still
  // required, so an ordinary co-credit ("Steven Spielberg" ⊂ "Steven Spielberg & Tom Hanks")
  // stays out of it. A human decides whether to merge; this only points.
  const surnameOf = n => n.trim().split(/\s+/).pop();
  let PANTHEON_SPELLINGS = [];
  try {
    const p = new Function(fs.readFileSync(path.join(ROOT, 'data/creators.js'), 'utf8') +
      '\nreturn [].concat(directorsPantheon, authorsPantheon, gamingAuteurs);')();
    PANTHEON_SPELLINGS = p.filter(c => Array.isArray(c.aliases)).map(c => [c.name].concat(c.aliases));
  } catch (e) { /* reported by the creator pantheons section below */ }
  const related = [];
  const names = Object.keys(counts);
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = new Set(people(names[i]).split('|')), b = new Set(people(names[j]).split('|'));
      if (a.size === b.size) continue;
      const [small, big] = a.size < b.size ? [a, b] : [b, a];
      if (!small.size || ![...small].every(p => big.has(p))) continue;
      const surnames = new Set([...big].map(surnameOf));
      if (surnames.size !== 1) continue; // not a family/sibling unit -- an ordinary co-credit
      // Whichever string is shorter: if it appears inside the longer one, one boost covers both.
      const [shortName, longName] = names[i].length <= names[j].length
        ? [names[i], names[j]] : [names[j], names[i]];
      if (longName.includes(shortName)) continue;
      // A pantheon entry that lists both spellings (name + aliases) gathers the two credits on one
      // Creator Archives card, so the split is a known, handled one -- e.g. Joel Coen's solo
      // Tragedy of Macbeth beside the joint "Joel & Ethan Coen" films.
      if (PANTHEON_SPELLINGS.some(set => set.includes(names[i]) && set.includes(names[j]))) continue;
      related.push('"' + names[i] + '" (' + counts[names[i]] + ' works)  vs  "' + names[j] + '" (' + counts[names[j]] + ' works)');
    }
  }
  if (related.length) {
    warn('one creator split across two credits that no single boost can cover ' +
      '(a boost is matched with String.includes, and neither name contains the other)', related);
  }
}

/* ===================== creator pantheons ===================== */

// Creator Archives filters on career status: "Working today" reads activeEras, "In their prime"
// reads peakEra. A malformed span, or a peak outside the career, would silently drop a creator
// from (or put one into) those filters, so both are checked here.
console.log('\n=== creator pantheons ===');
{
  let pantheons = null;
  try {
    pantheons = new Function(fs.readFileSync(path.join(ROOT, 'data/creators.js'), 'utf8') +
      '\nreturn {directorsPantheon, authorsPantheon, gamingAuteurs};')();
  } catch (e) {
    check('data/creators.js parses as valid JS', false);
    console.log('     ' + e.message);
  }
  if (pantheons) {
    const SPAN = /^(\d{4})–(\d{4}|Present)$/;
    const span = s => { const m = SPAN.exec(s || ''); return m ? [+m[1], m[2] === 'Present' ? Infinity : +m[2]] : null; };
    const bad = [], outside = [];
    for (const [k, list] of Object.entries(pantheons)) {
      for (const c of list) {
        const eras = (c.activeEras || []).map(span);
        const peak = span(c.peakEra);
        if (!eras.length || eras.some(e => !e || e[0] > e[1]) || !peak || peak[0] > peak[1]) {
          bad.push(k + ': ' + c.name + ' ' + JSON.stringify(c.activeEras) + ' peak ' + JSON.stringify(c.peakEra));
          continue;
        }
        const from = Math.min(...eras.map(e => e[0])), to = Math.max(...eras.map(e => e[1]));
        if (peak[0] < from || peak[1] > to) outside.push(k + ': ' + c.name + ' peak ' + c.peakEra + ' outside ' + c.activeEras.join(', '));
      }
    }
    check('every creator has a well-formed activeEras and peakEra ("YYYY–YYYY" or "YYYY–Present")', bad.length === 0);
    detail(bad);
    check('every creator\'s peakEra sits inside their activeEras (a "Present" peak needs a "Present" career)', outside.length === 0);
    detail(outside);

    // aliases: other credit strings that are the same creator (Joel Coen and Ethan Coen's solo
    // films on the Joel & Ethan Coen card). Each must be a credit the corpus actually uses, or the
    // card silently shows fewer works than it claims to gather.
    const all = [];
    for (const sec of SECTIONS) for (const r of loaded[sec.key] || []) all.push(Object.assign({ section: sec.key }, r));
    const credits = new Set(all.map(r => r.creator));
    const badAlias = [];
    for (const [k, list] of Object.entries(pantheons)) {
      for (const c of list) {
        if (c.aliases === undefined) continue;
        if (!Array.isArray(c.aliases) || !c.aliases.length || c.aliases.some(a => typeof a !== 'string' || !a.trim() || a === c.name)) {
          badAlias.push(k + ': ' + c.name + ' aliases ' + JSON.stringify(c.aliases)); continue;
        }
        c.aliases.filter(a => ![...credits].some(cr => cr.includes(a))).forEach(a => badAlias.push(k + ': ' + c.name + ' alias "' + a + '" is credited on no work'));
      }
    }
    check('every pantheon alias is a credit some work carries', badAlias.length === 0);
    detail(badAlias);

    // filmographyChecked: the date a director's complete feature filmography was last confirmed on
    // the ledger. The card shows it as "Complete filmography", so it must be a real past date and
    // the director must have films to show.
    const today = new Date().toISOString().slice(0, 10);
    const badChecked = [];
    for (const d of pantheons.directorsPantheon) {
      if (d.filmographyChecked === undefined) continue;
      const names = [d.name].concat(d.aliases || []);
      const films = all.filter(r => r.section === 'movies' && names.some(n => r.creator.includes(n))).length;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d.filmographyChecked) || d.filmographyChecked > today) badChecked.push(d.name + ': ' + JSON.stringify(d.filmographyChecked));
      else if (!films) badChecked.push(d.name + ': marked complete with no films on the ledger');
    }
    // worksChecked: the date an author's or auteur's essential works were last confirmed on the
    // ledger ("Essential bibliography" / "Essential games" on their card). Same rules.
    for (const [k, list] of [['authors', pantheons.authorsPantheon], ['auteurs', pantheons.gamingAuteurs]]) {
      for (const c of list) {
        if (c.worksChecked === undefined) continue;
        const names = [c.name].concat(c.aliases || []);
        const sec = k === 'authors' ? 'books' : 'videoGames';
        const n = all.filter(r => r.section === sec && names.some(x => r.creator.includes(x))).length;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(c.worksChecked) || c.worksChecked > today) badChecked.push(c.name + ': ' + JSON.stringify(c.worksChecked));
        else if (!n) badChecked.push(c.name + ': marked essential-complete with no works on the ledger');
      }
    }
    check('every "complete filmography" / "essential works" date is a past YYYY-MM-DD on a creator with works', badChecked.length === 0);
    detail(badChecked);
  }
}

/* ===================== vocabulary drift ===================== */

// vibeTime is an open vocabulary on purpose -- new moods are a normal thing to add. What is not
// normal is a near-duplicate of an existing one ("Rainy Sunday comfort" alongside "Rainy Sunday
// Comfort"), which splits a mood in two and halves the weight of any vibe boost on it.
console.log('\n=== vibe vocabulary ===');
{
  const vibes = {};
  for (const sec of SECTIONS) for (const r of loaded[sec.key] || []) {
    const v = ((r.contextTags || {}).vibeTime || '').trim();
    if (v) vibes[v] = (vibes[v] || 0) + 1;
  }
  const keys = Object.keys(vibes);
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const buckets = {};
  keys.forEach(k => { (buckets[norm(k)] = buckets[norm(k)] || []).push(k); });
  const dups = Object.values(buckets).filter(v => v.length > 1);
  check('no two vibeTime values differ only by case or punctuation (' + keys.length + ' distinct vibes)', dups.length === 0);
  detail(dups.map(v => v.map(x => '"' + x + '" (' + vibes[x] + ')').join('  vs  ')));

  // A vibe used once or twice is usually a typo of a real one rather than a genuinely new mood.
  const rare = keys.filter(k => vibes[k] <= 2).sort();
  if (rare.length) warn('vibeTime values used on 2 or fewer works (typo, or genuinely new?)', rare.map(k => '"' + k + '" (' + vibes[k] + ')'));
}

/* ===================== index.html wiring ===================== */

console.log('\n=== index.html wiring ===');
for (const htmlFile of ['index.html']) {
  const html = fs.readFileSync(path.join(ROOT, htmlFile), 'utf8');
  const hasScriptTags = SECTIONS.every(s => html.includes('<script src="' + s.file + '">'));
  check(htmlFile + ' references all 4 data/*.js files via <script src>', hasScriptTags);
  // index.html must not carry its own inline copy of the corpus arrays -- that duplication is the
  // whole point of the split (see NOTES.md "Split the dataset out of index.html").
  const hasInlineData = SECTIONS.some(s => new RegExp('\\bconst ' + s.varName + '=\\[').test(html));
  check(htmlFile + ' has no leftover inline copy of the corpus arrays', !hasInlineData);
}

/* ===================== the PK Sample ===================== */

// data/pk-sample.js is what "Start from the PK Sample" copies into a new account. An id in it that
// is not in the corpus is a favorite or an owned title that silently never shows up -- which is how
// two retired placeholders (the "Man with No Name Trilogy" and "Harry Potter (Books 1-7)" records)
// lingered in the built-in profile long after the records themselves were split into single works.
console.log('\n=== PK Sample ===');
{
  const { ID_FIELDS, idsOf, loadTitles, unknownIds, readSampleFile } = require('./update-pk-sample.js');
  let sample = null;
  try { sample = readSampleFile(); } catch (e) { console.log('     ' + e.message); }
  check('data/pk-sample.js parses and defines PK_SAMPLE_PROFILE',
    !!sample && typeof sample === 'object' && !Array.isArray(sample));
  if (sample) {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    check('index.html loads data/pk-sample.js', html.includes('<script src="data/pk-sample.js">'));
    check('the sample has Gold picks (an empty one would mean it was taken from a wiped account)',
      idsOf(sample, ID_FIELDS.find(f => f.key === 'declaredGoatIds')).length > 0);
    const unknown = unknownIds(sample, loadTitles());
    check('every title the sample tiers, owns or rates is in the corpus', !unknown.length);
    detail(unknown.map(u => u.field.label + ': ' + u.id));
  }
}

/* ===================== the Contenders Ledger (data/contenders.js) ===================== */

// The shared list is what everyone sees, so it holds exactly the 50 most anticipated titles after
// each quarterly refresh; between refreshes it only shrinks, as titles release. "personal":true
// entries sit outside it: on the owner's watchlist only (data/pk-sample.js), never counted in the
// 50, never shown to anyone else. Each check here guards something a refresh could quietly break.
{
  console.log('\n=== Contenders Ledger ===');
  let cont, pk;
  try { cont = new Function(fs.readFileSync(path.join(ROOT, 'data/contenders.js'), 'utf8') + '\nreturn contenders;')(); } catch (e) { cont = null; }
  check('data/contenders.js parses and declares the contenders array', Array.isArray(cont));
  try { pk = new Function(fs.readFileSync(path.join(ROOT, 'data/pk-sample.js'), 'utf8') + '\nreturn PK_SAMPLE_PROFILE;')(); } catch (e) { pk = null; }
  if (Array.isArray(cont)) {
    const MEDIA = ['Film', 'TV', 'Game', 'Book'];
    const REQUIRED = ['id', 'title', 'medium', 'creativeLead', 'platform', 'window', 'goatProbability', 'pedigree'];
    const missing = cont.filter(c => REQUIRED.some(f => c[f] === undefined || c[f] === ''));
    check('every contender has ' + REQUIRED.join(', '), !missing.length);
    detail(missing.map(c => c.id + ' ' + c.title));
    const dupIds = cont.map(c => c.id).filter((id, i, a) => a.indexOf(id) !== i);
    check('contender ids are unique', !dupIds.length);
    detail(dupIds);
    const norm = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const dupTitles = cont.map(c => norm(c.title)).filter((t, i, a) => a.indexOf(t) !== i);
    check('contender titles are unique (a personal pick is never also a second, shared entry)', !dupTitles.length);
    detail(dupTitles);
    const badId = cont.filter(c => !/^c\d+$/.test(c.id));
    check('contender ids look like c<number>', !badId.length);
    detail(badId.map(c => c.id));
    const badMedium = cont.filter(c => !MEDIA.includes(c.medium));
    check('every contender medium is one of ' + MEDIA.join(', '), !badMedium.length);
    detail(badMedium.map(c => c.id + ' ' + c.medium));
    const badProb = cont.filter(c => !(Number.isInteger(c.goatProbability) && c.goatProbability >= 0 && c.goatProbability <= 100));
    check('every goatProbability is a whole number 0-100', !badProb.length);
    detail(badProb.map(c => c.id + ' ' + c.goatProbability));
    const badPersonal = cont.filter(c => c.personal !== undefined && c.personal !== true);
    check('"personal" is either true or absent', !badPersonal.length);
    detail(badPersonal.map(c => c.id));
    const badVerified = cont.filter(c => c.verified !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(c.verified));
    check('every verified date is YYYY-MM-DD', !badVerified.length);
    detail(badVerified.map(c => c.id + ' ' + c.verified));
    // A title the corpus already holds (entered before release) must say so with ledgerId, so its
    // release updates that record instead of adding a second one.
    const KIND = { Film: loaded.movies, TV: loaded.tvShows, Game: loaded.videoGames, Book: loaded.books };
    const badLink = cont.filter(c => c.ledgerId !== undefined &&
      (!(KIND[c.medium] || []).some(w => w.id === c.ledgerId && norm(w.title) === norm(c.title)) ||
       (c.migratedTo && c.migratedTo !== c.ledgerId)));
    check('every ledgerId is the corpus record of that same title, and migratedTo agrees with it', !badLink.length);
    detail(badLink.map(c => c.id + ' ' + c.title + ' -> ' + c.ledgerId));
    const unlinked = cont.filter(c => !c.ledgerId && !c.migratedTo).map(c => [c, (KIND[c.medium] || []).find(w =>
      norm(w.title) === norm(c.title) && w.creator && c.creativeLead.includes(w.creator))]).filter(p => p[1]);
    check('a contender already in the corpus carries its record as ledgerId', !unlinked.length);
    detail(unlinked.map(([c, w]) => c.id + ' ' + c.title + ': add "ledgerId":"' + w.id + '"'));
    // Released (waiting for the next Refresh Ledger run to bring it into the corpus) and Cancelled
    // entries are kept for the record but are not upcoming, so they don't take one of the 50 places.
    const sharedUpcoming = cont.filter(c => !c.personal && !c.migratedTo && !/^(Released|Cancelled)/.test(c.window || ''));
    check('the shared list holds at most 50 upcoming titles (' + sharedUpcoming.length + ' now)', sharedUpcoming.length <= 50);
    if (sharedUpcoming.length < 50) warn('the shared list is ' + (50 - sharedUpcoming.length) + ' short of 50; the quarterly refresh tops it back up');
    if (pk && pk.watchlist) {
      const ids = new Set(cont.map(c => c.id));
      const wl = Object.keys(pk.watchlist);
      const orphanPersonal = cont.filter(c => c.personal && !c.migratedTo && !wl.includes(c.id));
      check('every personal contender is on the PK Sample watchlist (nobody else can see it)', !orphanPersonal.length);
      detail(orphanPersonal.map(c => c.id + ' ' + c.title));
      const unknownWl = wl.filter(id => !ids.has(id));
      if (unknownWl.length) warn('PK Sample watchlist ids no longer in data/contenders.js (released and removed; harmless)', unknownWl);
    }
  }
}

/* ===================== optional health report ===================== */

if (REPORT) {
  console.log('\n=== corpus health report ===');
  for (const sec of SECTIONS) {
    const records = loaded[sec.key] || [];
    if (!records.length) continue;
    const nums = records.map(r => parseInt(String(r.id).slice(1), 10)).filter(n => !isNaN(n));
    console.log('\n  ' + sec.key + '  (' + records.length + ' records)');
    console.log('    next free id: ' + sec.idPrefix + (Math.max(...nums) + 1));
    for (const f of (SCALE_FIELDS[sec.key] || []).concat(Object.keys(RANGE_FIELDS[sec.key] || {}))) {
      const vals = records.map(r => dig(r, f)).filter(v => typeof v === 'number' && isFinite(v));
      if (!vals.length) continue;
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      console.log('    ' + f.padEnd(46) + ' min ' + String(Math.min(...vals)).padStart(6) +
        '  max ' + String(Math.max(...vals)).padStart(6) + '  mean ' + mean.toFixed(1).padStart(8));
    }
    for (const f of Object.keys(VOCAB[sec.key] || {})) {
      const freq = {};
      records.forEach(r => { const v = dig(r, f); freq[v] = (freq[v] || 0) + 1; });
      console.log('    ' + f + ': ' + Object.entries(freq).sort((a, b) => b[1] - a[1]).map(e => e[0] + ' (' + e[1] + ')').join(', '));
    }
  }
  const genres = {};
  for (const sec of SECTIONS) for (const r of loaded[sec.key] || []) for (const g of (r.genres || [])) genres[g] = (genres[g] || 0) + 1;
  const sorted = Object.entries(genres).sort((a, b) => b[1] - a[1]);
  console.log('\n  genre vocabulary: ' + sorted.length + ' distinct strings');
  console.log('    most used:  ' + sorted.slice(0, 12).map(e => e[0] + ' (' + e[1] + ')').join(', '));
  console.log('    used once:  ' + sorted.filter(e => e[1] === 1).length + ' strings');
}

console.log('\n' + (failures === 0
  ? 'Corpus passed all ' + (warnings ? 'checks (' + warnings + ' warning' + (warnings === 1 ? '' : 's') + ' above).' : 'checks.')
  : failures + ' check(s) failed.'));
process.exit(failures === 0 ? 0 : 1);
