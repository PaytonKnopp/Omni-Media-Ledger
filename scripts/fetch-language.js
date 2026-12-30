#!/usr/bin/env node
/*
 * Original-language evidence: the language each film, series and book was first made in.
 *
 * Read by scripts/build-languages.js, which turns these packs into data/languages.js for the genre
 * filter's English chip and the language chip on a card. Nothing in scoring reads it.
 *
 * FILM AND TV -- TMDB's original_language, resolved from each record's IMDb id
 * Every movie and TV record carries its IMDb id (metrics.audienceSrc.id, Phase R). TMDB's /find
 * endpoint resolves that id to exactly one TMDB title and returns its original_language (ISO 639-1)
 * in the same answer, so there is no title search and no chance of reading a same-named remake.
 * The title's spoken_languages are kept too (spoken), read from the same TMDB record.
 * A work without an IMDb id is reported, never guessed at. Wikidata's P364 (original language) on
 * the item with the same IMDb id (P345) is kept beside it as wdLangs, a second opinion the build
 * compares against.
 *
 * BOOKS -- Wikidata, on the work item, never an edition's
 * The Wikidata item a book's fact evidence already settled on (evidence/book-*.json links it) is
 * used when its English label or alias matches the title; otherwise the item is found by a search
 * on the title and accepted only when its author's name matches the record's creator. From that
 * item the pack keeps what Wikidata states, each in its own field so the build can rank them:
 *   P364 original language of the work      (origLangs)
 *   P407 language of the work               (workLangs) -- on a work item, its original language
 *   P6886 writing language of each author   (authorLangs) -- a fallback, graded lower in the build
 *   P1412 languages each author used        (authorSpoken) -- the last fallback, and only when
 *                                            it names one language
 * An item that is an edition or translation (P629) is swapped for the work it is an edition of:
 * the edition's own P407 is the translation's language. A book with no item at all keeps only its
 * author's P6886 and P1412, from the author's own item, matched on their exact name.
 * Languages are kept as codes: the IETF tag's primary subtag (P305), or ISO 639-1/-3 (P218/P220),
 * so "American English" and "British English" both read as en.
 *
 * GAMES -- none. A game ships in many languages at once, and Wikidata's P407 on a game lists every
 * localisation (Elden Ring: fourteen). Nothing states which one a game was written in, so games are
 * not looked up and the English chip leaves them out (see scripts/build-languages.js).
 *
 * This product uses the TMDB API but is not endorsed or certified by TMDB.
 *
 * KEYS
 *   TMDB_API_KEY in the environment, or a proxy that authenticates api.themoviedb.org itself.
 *   Wikidata needs none.
 *
 * USAGE
 *   node scripts/fetch-language.js --medium film-tv --out evidence/language-film-tv-<date>.json
 *   node scripts/fetch-language.js --medium book --out evidence/language-book-<date>.json
 *   (Node reads HTTPS_PROXY only with NODE_USE_ENV_PROXY=1 -- set it when a proxy carries the key.)
 *   Looks up only works not on file yet; every work with --full, or by itself when the last full
 *   pack is over 90 days old (scripts/evidence-packs.js).
 *   --limit N   first N of each medium
 */

'use strict';
const fs = require('fs');
const path = require('path');
const { readPacks, planRun, writePack } = require('./evidence-packs.js');
const ROOT = path.resolve(__dirname, '..');

const TMDB_ATTRIBUTION = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';
const WIKIDATA_HEADERS = {
  'User-Agent': 'OmniMediaLedger/1.0 (https://github.com/PaytonKnopp/Omni-Media-Ledger)',
  Accept: 'application/sparql-results+json',
};
const SPARQL = 'https://query.wikidata.org/sparql';

function loadSection(file, varName) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  return new Function(src + '\nreturn ' + varName + ';')();
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url, opts, attempt) {
  attempt = attempt || 0;
  const res = await fetch(url, opts);
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    const wait = Number(res.headers.get('retry-after')) * 1000 || Math.min(60000, 1500 * 2 ** attempt);
    await sleep(wait);
    return getJSON(url, opts, attempt + 1);
  }
  if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + res.statusText);
  return res.json();
}

function tmdb(url) {
  const key = process.env.TMDB_API_KEY;
  return getJSON(key ? url + (url.includes('?') ? '&' : '?') + 'api_key=' + encodeURIComponent(key) : url);
}

function sparql(query) {
  return getJSON(SPARQL + '?format=json&query=' + encodeURIComponent(query), { headers: WIKIDATA_HEADERS })
    .then(j => j.results.bindings);
}

async function runPool(items, n, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try { results[i] = await fn(items[i], i); } catch (e) {
        results[i] = { id: items[i].id || items[i].work.id, title: items[i].title || items[i].work.title, missed: 'error: ' + e.message };
      }
    }
  }
  await Promise.all(Array.from({ length: n }, worker));
  return results;
}

/* ---------------------------------- film and TV ---------------------------------- */

async function lookupFilmTv(item) {
  const work = item.work;
  const imdb = work.metrics && work.metrics.audienceSrc && work.metrics.audienceSrc.id;
  const out = { id: work.id, title: work.title, year: work.year, imdb: imdb || null };
  const found = imdb && /^tt\d+$/.test(imdb)
    ? await tmdb('https://api.themoviedb.org/3/find/' + imdb + '?external_source=imdb_id')
    : {};
  if (!['movie_results', 'tv_results'].some(k => found[k] && found[k].length)) {
    // No IMDb id, or one TMDB does not know: a title search, accepted only on an exact title and
    // year match in the record's own medium, so a remake or a namesake never answers for it.
    const kind = item.medium === 'tv' ? 'tv' : 'movie';
    const res = await tmdb('https://api.themoviedb.org/3/search/' + kind + '?query=' + encodeURIComponent(work.title));
    const exact = (res.results || []).filter(r => norm(r.title || r.name) === norm(work.title) &&
      String(r.release_date || r.first_air_date || '').slice(0, 4) === String(work.year));
    if (exact.length !== 1) {
      out.missed = (imdb ? 'TMDB has no title for this IMDb id' : 'no IMDb id on the record') +
        (exact.length ? ', and ' + exact.length + ' exact title-and-year matches' : ', and no exact title-and-year match');
      return out;
    }
    out.via = 'title search, exact title and year';
    found[kind + '_results'] = exact;
  }
  // As in scripts/fetch-true-story.js: take the result that matches the medium first, the other
  // kind second, since a few TV records' IMDb ids resolve to a film entry.
  const order = item.medium === 'tv' ? ['tv_results', 'movie_results'] : ['movie_results', 'tv_results'];
  for (const k of order) {
    const hit = found[k] && found[k][0];
    if (!hit) continue;
    out.tmdb = (k === 'tv_results' ? 'tv' : 'movie') + '/' + hit.id;
    if (hit.original_language) out.lang = String(hit.original_language).toLowerCase();
    else out.missed = 'TMDB states no original language';
    // The same record's spoken languages. original_language is sometimes the producing country's
    // language rather than the film's (The Fifth Element: fr, spoken en/sv/de), and this is how the
    // build sees it.
    // A detail that fails (a /find hit TMDB has since merged away) costs only this second field.
    try {
      const detail = await tmdb('https://api.themoviedb.org/3/' + out.tmdb);
      out.spoken = (detail.spoken_languages || []).map(l => String(l.iso_639_1).toLowerCase()).filter(Boolean);
    } catch (e) { out.spokenMissed = e.message; }
    return out;
  }
  out.missed = 'TMDB has no title for this IMDb id';
  return out;
}

/* ------------------------------------- books ------------------------------------- */

function norm(s) {
  return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(the|a|an) /, '');
}
// The record's title, and the part before a subtitle, as comparable keys.
function titleKeys(title) {
  const keys = new Set([norm(title)]);
  const head = String(title).split(/:|\s[-–—]\s|\(/)[0];
  if (head && norm(head).length >= 3) keys.add(norm(head));
  return keys;
}
function titleMatches(title, labels) {
  const keys = titleKeys(title);
  return labels.some(l => { const n = norm(l); return keys.has(n) || [...titleKeys(l)].some(k => keys.has(k)); });
}
// Surname-level author match: a word of 3+ letters shared by the two names, after normalising.
// "Edwin Abbott Abbott" ~ "Edwin A. Abbott"; "Fyodor Dostoevsky" ~ "Fyodor Dostoyevsky" fails on
// spelling, which is why a title match on the evidence item is enough on its own.
function authorMatches(creator, names) {
  const words = new Set(norm(creator).split(' ').filter(w => w.length >= 3));
  return names.some(n => norm(n).split(' ').some(w => w.length >= 3 && words.has(w)));
}

// The Wikidata item each book's fact evidence already settled on, from the packs' source links.
function evidenceItems() {
  const q = new Map();
  for (const f of fs.readdirSync(path.join(ROOT, 'evidence')).sort()) {
    if (!f.endsWith('.json')) continue;
    let pack;
    try { pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', f), 'utf8')); } catch (e) { continue; }
    if (!pack || !Array.isArray(pack.works)) continue;
    for (const w of pack.works) {
      if (!w || !/^b\d+$/.test(w.id || '') || q.has(w.id)) continue;
      const m = JSON.stringify(w).match(/wikidata\.org\/wiki\/(Q\d+)/);
      if (m) q.set(w.id, m[1]);
    }
  }
  return q;
}

const LANG_CODE = '(COALESCE(?tag, ?i1, ?i3) AS ?code)';
const LANG_CODES = 'OPTIONAL { ?lang wdt:P305 ?tag0 . BIND(LCASE(STRBEFORE(CONCAT(?tag0, "-"), "-")) AS ?tag) } ' +
  'OPTIONAL { ?lang wdt:P218 ?i1 } OPTIONAL { ?lang wdt:P220 ?i3 }';

// Everything the build needs about a set of items, in three small queries rather than one wide
// join (a join of labels x authors x languages multiplies rows past what the endpoint will serve).
async function describeItems(qids) {
  const out = new Map(qids.map(q => [q, { labels: [], authors: [], editionOf: [], workLangs: [], origLangs: [], authorLangs: [], authorSpoken: [] }]));
  const add = (q, k, v) => { const o = out.get(q); if (o && v && !o[k].includes(v)) o[k].push(v); };
  for (let i = 0; i < qids.length; i += 150) {
    const values = qids.slice(i, i + 150).map(q => 'wd:' + q).join(' ');
    const labels = await sparql('SELECT ?item ?l WHERE { VALUES ?item { ' + values + ' } ' +
      '{ ?item rdfs:label ?l } UNION { ?item skos:altLabel ?l } FILTER(LANG(?l) = "en" || LANG(?l) = "mul") }');
    labels.forEach(b => add(b.item.value.split('/').pop(), 'labels', b.l.value));
    const authors = await sparql('SELECT ?item ?al WHERE { VALUES ?item { ' + values + ' } ' +
      '?item wdt:P50 ?a . ?a rdfs:label ?al FILTER(LANG(?al) = "en" || LANG(?al) = "mul") }');
    authors.forEach(b => add(b.item.value.split('/').pop(), 'authors', b.al.value));
    const editions = await sparql('SELECT ?item ?w WHERE { VALUES ?item { ' + values + ' } ?item wdt:P629 ?w }');
    editions.forEach(b => add(b.item.value.split('/').pop(), 'editionOf', b.w.value.split('/').pop()));
    const langs = await sparql('SELECT ?item ?p ' + LANG_CODE + ' WHERE { VALUES ?item { ' + values + ' } ' +
      '{ ?item wdt:P364 ?lang BIND("orig" AS ?p) } UNION { ?item wdt:P407 ?lang BIND("work" AS ?p) } ' +
      'UNION { ?item wdt:P50 ?a . ?a wdt:P6886 ?lang BIND("author" AS ?p) } ' +
      'UNION { ?item wdt:P50 ?a . ?a wdt:P1412 ?lang BIND("spoken" AS ?p) } ' + LANG_CODES + ' }');
    langs.forEach(b => {
      if (!b.code) return;
      const field = { orig: 'origLangs', work: 'workLangs', author: 'authorLangs', spoken: 'authorSpoken' }[b.p.value];
      add(b.item.value.split('/').pop(), field, b.code.value.toLowerCase());
    });
    if (qids.length > 600 && (i / 150) % 10 === 9) console.log('  described ' + Math.min(i + 150, qids.length) + ' / ' + qids.length);
    await sleep(300);
  }
  out.forEach(o => ['workLangs', 'origLangs', 'authorLangs', 'authorSpoken'].forEach(k => o[k].sort()));
  return out;
}

// An item that is an edition or a translation (it has P629, "edition or translation of") states
// that edition's language -- Isaacson's Einstein resolved to its Portuguese translation -- so the
// work it is an edition of is described instead, keeping the edition's labels for the title match.
async function describeWorks(qids) {
  const d = await describeItems(qids);
  const parents = [...new Set([...d.values()].filter(o => o.editionOf.length === 1).map(o => o.editionOf[0]))];
  const p = parents.length ? await describeItems(parents) : new Map();
  const out = new Map();
  d.forEach((o, q) => {
    const w = o.editionOf.length === 1 && p.get(o.editionOf[0]);
    out.set(q, w ? Object.assign({}, w, { labels: o.labels.concat(w.labels), authors: o.authors.concat(w.authors), work: o.editionOf[0] }) : o);
  });
  return out;
}

// Candidates for a book with no usable evidence item: Wikidata's full-text search on the title,
// limited to items that have an author (haswbstatement:P50), so a film, a band or a city of the
// same name never qualifies and a one-word title ("Cosmos") is not crowded out by them. One page of
// twenty: without wikibase:limit "once" the service keeps paging through every hit.
async function searchBook(work) {
  const title = String(work.title).replace(/\s*\([^)]*\)\s*$/, '').split(/:\s/)[0].replace(/"/g, '');
  // The author's surname as a plain search word first (a book item's description is usually "book
  // by ..."), so a one-word title reaches its book; then the title alone, for an author spelled
  // differently there.
  const surname = norm(work.creator).split(' ').filter(w => w.length >= 3).pop();
  const run = async extra => (await sparql('SELECT ?item ?num WHERE { SERVICE wikibase:mwapi { ' +
    'bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "Search"; ' +
    'mwapi:srsearch ' + JSON.stringify('inlabel:"' + title + '" haswbstatement:P50' + extra) + '; mwapi:srlimit "20". bd:serviceParam wikibase:limit "once" . ' +
    '?item wikibase:apiOutputItem mwapi:title. ?num wikibase:apiOrdinal true. } } ORDER BY ?num'))
    .map(b => b.item.value.split('/').pop()).filter(q => /^Q\d+$/.test(q));
  const first = surname ? await run(' ' + surname) : [];
  return [...new Set(first.concat(await run('')))];
}

async function lookupBooks(books) {
  const pinned = evidenceItems();
  const qids = [...new Set(books.map(b => pinned.get(b.id)).filter(Boolean))];
  console.log(qids.length + ' evidence items to describe');
  const desc = await describeWorks(qids);
  const works = new Map();
  const searchFor = [];
  for (const b of books) {
    const q = pinned.get(b.id);
    const d = q && desc.get(q);
    if (d && (titleMatches(b.title, d.labels) || authorMatches(b.creator, d.authors))) {
      works.set(b.id, Object.assign({ id: b.id, title: b.title, wikidata: d.work || q, via: d.work ? 'evidence item ' + q + ', an edition of this work' : 'evidence item' }, pick(d)));
    } else {
      searchFor.push({ work: b, rejected: q || null });
    }
  }
  console.log(searchFor.length + ' books to search for');
  // Every search first, then every candidate described together in batches: describing each
  // book's ten candidates on its own costs a dozen queries a book and ran past half an hour.
  let done = 0;
  const cands = await runPool(searchFor, 3, async it => {
    const c = (await searchBook(it.work)).filter(q => q !== it.rejected);
    if (++done % 100 === 0) console.log('  searched ' + done + ' / ' + searchFor.length);
    return c;
  });
  const all = [...new Set(cands.flat().filter(q => typeof q === 'string'))];
  console.log(all.length + ' candidate items to describe');
  const d = await describeWorks(all);
  const found = searchFor.map((it, i) => {
    const b = it.work;
    if (!Array.isArray(cands[i])) return { id: b.id, title: b.title, missed: cands[i].missed };
    if (!cands[i].length) return { id: b.id, title: b.title, missed: 'no Wikidata item found by title' };
    for (const q of cands[i]) {
      const c = d.get(q);
      if (c && titleMatches(b.title, c.labels) && authorMatches(b.creator, c.authors)) {
        return Object.assign({ id: b.id, title: b.title, wikidata: c.work || q, via: 'title search, author matched' + (c.work ? ' (an edition of this work)' : '') }, pick(c));
      }
    }
    return { id: b.id, title: b.title, missed: 'no Wikidata item matched both title and author' };
  });
  found.forEach(w => works.set(w.id, w));
  await byAuthor(books.filter(b => works.get(b.id).missed), works);
  return books.map(b => works.get(b.id));
}

// A book Wikidata has no item for still has an author who usually has one. The author is found by
// a search on the name, kept to people (P31 human), and accepted only on an exact match of their
// English label or alias to the record's creator; the book then carries that author's languages
// (P6886, P1412) and nothing else, which the build ranks last. Several creators: the first.
async function byAuthor(books, works) {
  const name = b => String(b.creator).replace(/\s*\([^)]*\)/g, '').split(/\s+(?:and|&)\s+|,\s*|;\s*/)[0].trim();
  const usable = books.filter(b => norm(name(b)).split(' ').length >= 2);
  console.log(usable.length + ' books with no item: looking up their authors');
  const cands = await runPool(usable, 3, async b => (await sparql('SELECT ?item ?num WHERE { SERVICE wikibase:mwapi { ' +
    'bd:serviceParam wikibase:endpoint "www.wikidata.org"; wikibase:api "Search"; ' +
    'mwapi:srsearch ' + JSON.stringify('inlabel:"' + name(b).replace(/"/g, '') + '" haswbstatement:P31=Q5') + '; mwapi:srlimit "5". bd:serviceParam wikibase:limit "once" . ' +
    '?item wikibase:apiOutputItem mwapi:title. ?num wikibase:apiOrdinal true. } } ORDER BY ?num'))
    .map(r => r.item.value.split('/').pop()).filter(q => /^Q\d+$/.test(q)));
  const all = [...new Set(cands.flat().filter(q => typeof q === 'string'))];
  const d = new Map(all.map(q => [q, { labels: [], authorLangs: [], authorSpoken: [] }]));
  for (let i = 0; i < all.length; i += 150) {
    const values = all.slice(i, i + 150).map(q => 'wd:' + q).join(' ');
    (await sparql('SELECT ?item ?l WHERE { VALUES ?item { ' + values + ' } ' +
      '{ ?item rdfs:label ?l } UNION { ?item skos:altLabel ?l } FILTER(LANG(?l) = "en" || LANG(?l) = "mul") }'))
      .forEach(r => d.get(r.item.value.split('/').pop()).labels.push(r.l.value));
    (await sparql('SELECT ?item ?p ' + LANG_CODE + ' WHERE { VALUES ?item { ' + values + ' } ' +
      '{ ?item wdt:P6886 ?lang BIND("author" AS ?p) } UNION { ?item wdt:P1412 ?lang BIND("spoken" AS ?p) } ' + LANG_CODES + ' }'))
      .forEach(r => {
        if (!r.code) return;
        const o = d.get(r.item.value.split('/').pop()), k = r.p.value === 'author' ? 'authorLangs' : 'authorSpoken', c = r.code.value.toLowerCase();
        if (!o[k].includes(c)) o[k].push(c);
      });
    await sleep(300);
  }
  usable.forEach((b, i) => {
    if (!Array.isArray(cands[i])) return;
    const q = cands[i].find(x => d.get(x).labels.some(l => norm(l) === norm(name(b))));
    if (!q) return;
    const o = d.get(q);
    if (!o.authorLangs.length && !o.authorSpoken.length) return;
    const w = { id: b.id, title: b.title, author: q, via: 'author only: ' + works.get(b.id).missed };
    if (o.authorLangs.length) w.authorLangs = o.authorLangs.sort();
    if (o.authorSpoken.length) w.authorSpoken = o.authorSpoken.sort();
    works.set(b.id, w);
  });
}

function pick(d) {
  const o = {};
  ['origLangs', 'workLangs', 'authorLangs', 'authorSpoken'].forEach(k => { if (d[k].length) o[k] = d[k]; });
  return o;
}

/* -------------------------------------- main -------------------------------------- */

function write(outFile, pack, works, partial) {
  writePack(outFile, pack, works, partial);
  const missed = works.filter(w => w.missed);
  console.log(works.length + ' works looked up, ' + missed.length + ' missed');
  missed.forEach(w => console.log('  missed ' + w.id + ' ' + w.title + ': ' + w.missed));
}

async function main() {
  const args = process.argv.slice(2);
  const arg = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const outFile = arg('--out');
  const medium = arg('--medium');
  const limit = Number(arg('--limit')) || Infinity;
  if (!outFile || !['film-tv', 'book'].includes(medium)) {
    console.error('usage: node scripts/fetch-language.js --medium film-tv|book --out <file> [--full] [--limit N]');
    process.exit(2);
  }
  const generated = new Date().toISOString().slice(0, 10);
  const planFor = all => {
    const plan = planRun(all, readPacks('language-' + medium), { full: args.includes('--full'), today: generated });
    console.log((plan.full ? 'full run' : 'new works only') + ' (' + plan.why + ')');
    if (!plan.works.length) console.log('every work is already on file; nothing written');
    return Object.assign(plan, { partial: !plan.full || limit !== Infinity });
  };
  if (medium === 'film-tv') {
    const all = [
      ...loadSection('data/movies.js', 'movies').slice(0, limit).map(work => ({ work, medium: 'movie' })),
      ...loadSection('data/tv.js', 'tvShows').slice(0, limit).map(work => ({ work, medium: 'tv' })),
    ];
    const plan = planFor(all.map(it => it.work));
    if (!plan.works.length) return;
    const wanted = new Set(plan.works);
    const works = await runPool(all.filter(it => wanted.has(it.work)), 8, lookupFilmTv);
    // The second opinion: Wikidata's P364 on the item carrying the same IMDb id (P345). The build
    // takes TMDB's answer and lists every work where the two disagree, so a crowd-edited slip on
    // either side is seen and settled in DISPUTED rather than shipped.
    const imdbs = [...new Set(works.map(w => w.imdb).filter(Boolean))];
    const wd = new Map();
    for (let i = 0; i < imdbs.length; i += 200) {
      const rows = await sparql('SELECT ?imdb ?item ' + LANG_CODE + ' WHERE { VALUES ?imdb { ' +
        imdbs.slice(i, i + 200).map(x => JSON.stringify(x)).join(' ') + ' } ?item wdt:P345 ?imdb ; wdt:P364 ?lang . ' + LANG_CODES + ' }');
      rows.forEach(b => {
        if (!b.code) return;
        const o = wd.get(b.imdb.value) || { item: b.item.value.split('/').pop(), langs: [] };
        const c = b.code.value.toLowerCase();
        if (!o.langs.includes(c)) o.langs.push(c);
        wd.set(b.imdb.value, o);
      });
      await sleep(300);
    }
    works.forEach(w => { const o = w.imdb && wd.get(w.imdb); if (o) { w.wikidata = o.item; w.wdLangs = o.langs.sort(); } });
    write(outFile, {
      generated, attribution: TMDB_ATTRIBUTION,
      source: 'TMDB original_language (ISO 639-1) and spoken_languages, resolved from each record\'s IMDb id; ' +
        'wdLangs: Wikidata P364 on the item with the same IMDb id, a second opinion',
    }, works, plan.partial);
  } else {
    const plan = planFor(loadSection('data/books.js', 'books').slice(0, limit));
    if (!plan.works.length) return;
    const works = await lookupBooks(plan.works);
    write(outFile, {
      generated,
      source: 'Wikidata: P364 original language, P407 language of work, P6886 author\'s writing language; ' +
        'on the item the book\'s fact evidence links, or one found by title whose author matches',
    }, works, plan.partial);
  }
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
