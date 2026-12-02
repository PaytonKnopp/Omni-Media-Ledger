#!/usr/bin/env node
/*
 * Descriptive tags for every work, one source per medium, for data/fine-tags.js.
 *
 * WHAT THIS IS FOR
 * A work's `genres` are two or three broad labels, and hundreds of works share each pair: about
 * six hundred comedies, most of them "Comedy" plus one other word. That is what the recommendation
 * engine runs out of when it has to tell one comedy, one YA novel, one thriller from the next.
 * The catalogues describe works far more finely -- "high school", "coming of age", "heist",
 * "small town", "dystopia" -- and those short factual tags are what scripts/build-fine-tags.js
 * maps onto the corpus's own fine-tag vocabulary.
 *
 * SOURCES, ONE PER MEDIUM, UNIFORMLY APPLIED (DATA_RUNBOOK.md)
 *   film, TV   TMDB keywords and genres, resolved from each record's IMDb id
 *              (metrics.audienceSrc.id) through /find -- no title search, so no same-named remake.
 *   books      OpenLibrary subjects, from a title search whose hit must share an author word with
 *              the record and sit within a few years of it.
 *   games      Wikidata genre (P136) and main subject (P921), from the entity the existing
 *              substance evidence already resolved (evidence/*substance*), else a label search.
 *
 * WHAT IS KEPT
 * Only short tags (no overviews, no descriptions), lowercased and trimmed, plus the id each was
 * read from -- the receipt for every tag in data/fine-tags.js. One work per line, so a re-run
 * diffs as the handful of works that changed.
 *
 * This product uses the TMDB API but is not endorsed or certified by TMDB.
 *
 * USAGE
 *   NODE_USE_ENV_PROXY=1 node scripts/fetch-tags.js --medium film-tv --out evidence/tags-film-tv-<date>.json
 *   node scripts/fetch-tags.js --medium book --out evidence/tags-book-<date>.json [--reuse <earlier pack>]
 *   node scripts/fetch-tags.js --medium game --out evidence/tags-game-<date>.json
 *   --limit N    first N works of each medium      --ids a,b,c    only these works
 *   --reuse F    keep every work F already resolved; fetch only the rest (resume after a stop)
 *
 * KEYS
 *   TMDB_API_KEY in the environment, or a proxy that authenticates api.themoviedb.org itself.
 *   (Node reads HTTPS_PROXY only with NODE_USE_ENV_PROXY=1.) OpenLibrary and Wikidata need none.
 */

'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const TMDB_ATTRIBUTION = 'This product uses the TMDB API but is not endorsed or certified by TMDB.';
const USER_AGENT = 'omni-media-ledger-tags/1.0 (personal media tracker; data script)';

function loadSection(file, varName) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  return new Function(src + '\nreturn ' + varName + ';')();
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
const normText = s => norm(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

async function getJSON(url, opts, attempt) {
  attempt = attempt || 0;
  let res;
  try {
    res = await fetch(url, Object.assign({ headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(45000) }, opts || {}));
  } catch (e) {
    // A dropped connection or a timeout is worth retrying; a catalogue that keeps refusing is not.
    if (attempt < 6) { await sleep(Math.min(60000, 1500 * 2 ** attempt)); return getJSON(url, opts, attempt + 1); }
    throw e;
  }
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    const wait = Number(res.headers.get('retry-after')) * 1000 || Math.min(60000, 1500 * 2 ** attempt);
    await sleep(wait);
    return getJSON(url, opts, attempt + 1);
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/* ---------- film and TV: TMDB, from the IMDb id ---------- */
async function tmdb(url) {
  const key = process.env.TMDB_API_KEY;
  return getJSON(key ? url + (url.includes('?') ? '&' : '?') + 'api_key=' + encodeURIComponent(key) : url);
}
async function filmTvTags(work, medium) {
  const imdb = work.metrics && work.metrics.audienceSrc && work.metrics.audienceSrc.id;
  const out = { id: work.id, title: work.title, year: work.year };
  if (!imdb || !/^tt\d+$/.test(imdb)) { out.missed = 'no IMDb id on the record'; return out; }
  const found = await tmdb('https://api.themoviedb.org/3/find/' + imdb + '?external_source=imdb_id');
  const order = medium === 'tv' ? ['tv_results', 'movie_results'] : ['movie_results', 'tv_results'];
  let kind = null, hit = null;
  for (const k of order) if (found[k] && found[k].length) { hit = found[k][0]; kind = k === 'tv_results' ? 'tv' : 'movie'; break; }
  if (!hit) { out.missed = 'TMDB has no title for IMDb ' + imdb; return out; }
  const d = await tmdb('https://api.themoviedb.org/3/' + kind + '/' + hit.id + '?append_to_response=keywords');
  const kw = (d.keywords && (d.keywords.keywords || d.keywords.results)) || [];
  out.src = 'tmdb:' + kind + '/' + hit.id;
  out.genres = (d.genres || []).map(g => norm(g.name)).filter(Boolean);
  out.tags = [...new Set(kw.map(k => norm(k.name)).filter(Boolean))];
  return out;
}

/* ---------- books: OpenLibrary subjects ---------- */
// Shelving and format subjects say nothing about what a book is about.
const OL_NOISE = /^(accessible book|protected daisy|in library|lending library|large type books|nyt:|new york times|open library staff picks|fiction$|fiction, general|general$|english|american|literature|reading level|juvenile works|internet archive wishlist|long now manual|overdrive|ebooks?|books and reading|textbooks|translations into|award|specimens)/;
async function bookTags(work) {
  const out = { id: work.id, title: work.title, year: work.year };
  const title = String(work.title).replace(/\s*\(\d{4}\)\s*$/, '');
  const firstAuthor = String(work.creator || '').split(/,| & | and /)[0].trim();
  const q = new URLSearchParams({ title, limit: '8', fields: 'key,title,author_name,first_publish_year,subject' });
  if (firstAuthor) q.set('author', firstAuthor);
  let j = await getJSON('https://openlibrary.org/search.json?' + q);
  if ((!j.docs || !j.docs.length) && firstAuthor) {
    q.delete('author');
    j = await getJSON('https://openlibrary.org/search.json?' + q);
  }
  const want = normText(title), corpusCreator = normText(work.creator);
  const authorOK = d => !corpusCreator || (d.author_name || []).some(a => normText(a).split(' ').filter(w => w.length > 2).some(w => corpusCreator.includes(w)));
  const titleOK = d => { const t = normText(d.title); return t === want || t.startsWith(want + ' ') || want.startsWith(t + ' '); };
  const docs = (j.docs || []).filter(d => authorOK(d) && titleOK(d) && (d.subject || []).length);
  if (!docs.length) { out.missed = 'OpenLibrary has no matching title by this author'; return out; }
  // The best-catalogued edition of the work: most subjects, exact title first.
  docs.sort((a, b) => (normText(b.title) === want) - (normText(a.title) === want) || (b.subject.length - a.subject.length));
  const hit = docs[0];
  out.src = 'openlibrary:' + hit.key;
  out.tags = [...new Set(hit.subject.slice(0, 60).map(norm).filter(s => s && s.length <= 60 && !OL_NOISE.test(s)))];
  return out;
}

/* ---------- games: Wikidata genre and main subject ---------- */
function knownWikidataIds() {
  const map = {};
  fs.readdirSync(path.join(ROOT, 'evidence')).filter(f => /substance/.test(f) && /game/.test(f) && f.endsWith('.json')).forEach(f => {
    let d; try { d = JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', f), 'utf8')); } catch (e) { return; }
    (d.works || []).forEach(w => (w.sources || []).forEach(s => {
      const m = s.src === 'Wikidata' && /\/wiki\/(Q\d+)$/.exec(s.url || '');
      if (m) map[w.id] = m[1];
    }));
  });
  return map;
}
// Exact English label, instance of (a subclass of) video game -- through the query service, since the
// search API rate-limits shared egress. A title with several such entities (remakes) takes the one
// whose publication year is nearest the record's.
async function wikidataByLabel(games) {
  const esc = t => String(t).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const values = games.map(g => '"' + esc(String(g.title).replace(/\s*\(\d{4}\)\s*$/, '')) + '"@en').join(' ');
  const sparql = 'SELECT ?lab ?item ?date WHERE { VALUES ?lab { ' + values + ' } ?item rdfs:label ?lab ; wdt:P31/wdt:P279* wd:Q7889 . OPTIONAL { ?item wdt:P577 ?date } }';
  const j = await getJSON('https://query.wikidata.org/sparql?' + new URLSearchParams({ query: sparql, format: 'json' }));
  const byLabel = {};
  (j.results.bindings || []).forEach(b => {
    const l = b.lab.value, q = b.item.value.split('/').pop(), y = b.date ? parseInt(b.date.value, 10) : null;
    (byLabel[l] = byLabel[l] || []).push({ q, y });
  });
  const out = {};
  games.forEach(g => {
    const c = byLabel[String(g.title).replace(/\s*\(\d{4}\)\s*$/, '')] || [];
    if (!c.length) return;
    c.sort((a, b) => Math.abs((a.y || 9999) - g.year) - Math.abs((b.y || 9999) - g.year));
    if (c[0].y == null || Math.abs(c[0].y - g.year) <= 2) out[g.id] = c[0].q;
  });
  return out;
}
async function wikidataLabels(qids) {
  // One SPARQL query for a batch of entities: genre and main subject labels.
  const values = qids.map(q => 'wd:' + q).join(' ');
  const sparql = 'SELECT ?item ?lab WHERE { VALUES ?item { ' + values + ' } ?item wdt:P136|wdt:P921 ?v . ?v rdfs:label ?lab . FILTER(LANG(?lab) = "en") }';
  const j = await getJSON('https://query.wikidata.org/sparql?' + new URLSearchParams({ query: sparql, format: 'json' }));
  const out = {};
  (j.results.bindings || []).forEach(b => {
    const q = b.item.value.split('/').pop();
    (out[q] = out[q] || []).push(norm(b.lab.value));
  });
  return out;
}

async function runPool(items, n, gapMs, fn) {
  const results = new Array(items.length);
  let next = 0, done = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try { results[i] = await fn(items[i]); } catch (e) { results[i] = { id: items[i].id, title: items[i].title, year: items[i].year, missed: 'error: ' + e.message }; }
      if (++done % 100 === 0) process.stderr.write('  ' + done + '/' + items.length + '\n');
      if (gapMs) await sleep(gapMs);
    }
  }
  await Promise.all(Array.from({ length: n }, worker));
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const arg = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const medium = arg('--medium'), outFile = arg('--out');
  const limit = Number(arg('--limit')) || Infinity;
  const only = arg('--ids') ? new Set(arg('--ids').split(',')) : null;
  if (!outFile || !['film-tv', 'book', 'game'].includes(medium)) {
    console.error('usage: node scripts/fetch-tags.js --medium film-tv|book|game --out <file> [--limit N] [--ids a,b] [--reuse <file>]');
    process.exit(2);
  }
  const reuse = {};
  if (arg('--reuse')) JSON.parse(fs.readFileSync(arg('--reuse'), 'utf8')).works.forEach(w => { if (!w.missed || !/^error/.test(w.missed)) reuse[w.id] = w; });
  const pick = list => list.filter(w => !only || only.has(w.id)).slice(0, limit);

  let works, source;
  if (medium === 'film-tv') {
    const items = [...pick(loadSection('data/movies.js', 'movies')).map(w => ({ w, m: 'movie' })), ...pick(loadSection('data/tv.js', 'tvShows')).map(w => ({ w, m: 'tv' }))];
    source = 'TMDB keywords and genres, resolved from each record\'s IMDb id';
    works = await runPool(items, 6, 0, it => reuse[it.w.id] || filmTvTags(it.w, it.m));
  } else if (medium === 'book') {
    source = 'OpenLibrary subjects (title search, author and title checked)';
    works = await runPool(pick(loadSection('data/books.js', 'books')), 2, 400, w => reuse[w.id] || bookTags(w));
  } else {
    source = 'Wikidata genre (P136) and main subject (P921)';
    const games = pick(loadSection('data/games.js', 'videoGames'));
    const known = knownWikidataIds();
    const qid = {}, unknown = [];
    for (const g of games) {
      if (reuse[g.id]) continue;
      qid[g.id] = known[g.id] || null;
      if (!qid[g.id]) unknown.push(g);
    }
    for (let i = 0; i < unknown.length; i += 25) { Object.assign(qid, await wikidataByLabel(unknown.slice(i, i + 25))); await sleep(1500); }
    const qs = [...new Set(Object.values(qid).filter(Boolean))], labels = {};
    for (let i = 0; i < qs.length; i += 60) { Object.assign(labels, await wikidataLabels(qs.slice(i, i + 60))); await sleep(1500); }
    works = games.map(g => {
      if (reuse[g.id]) return reuse[g.id];
      const out = { id: g.id, title: g.title, year: g.year };
      if (!qid[g.id]) { out.missed = 'Wikidata has no video game by this title'; return out; }
      out.src = 'wikidata:' + qid[g.id];
      out.tags = [...new Set(labels[qid[g.id]] || [])];
      return out;
    });
  }
  const pack = { generated: new Date().toISOString().slice(0, 10), medium, source, attribution: medium === 'film-tv' ? TMDB_ATTRIBUTION : undefined, works: [] };
  const head = JSON.stringify(pack, null, 1).replace(/\[\]\n\}$/, '');
  fs.writeFileSync(path.resolve(outFile), head + '[\n' + works.map(w => JSON.stringify(w)).join(',\n') + '\n]\n}\n');
  const missed = works.filter(w => w.missed), tagged = works.filter(w => w.tags && w.tags.length);
  console.log(works.length + ' works, ' + tagged.length + ' with tags, ' + missed.length + ' missed');
  missed.slice(0, 40).forEach(w => console.log('  missed ' + w.id + ' ' + w.title + ': ' + w.missed));
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
