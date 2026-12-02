#!/usr/bin/env node
/*
 * Builds data/fine-tags.js: the finer-grained tags under each work's genres -- "bank robbery",
 * "mad scientist", "small town", "boarding school", "artificial intelligence", "love triangle",
 * "walking simulator" -- that the corpus's own genre lists are too coarse to say. They feed the taste engine (a learned tag table, and the closeness
 * between a work and a person's favorites; app/scoring.js), the card's Tags section and search.
 *
 * WHERE THEY COME FROM -- nothing here is recalled from memory (DATA_RUNBOOK rule 1), and each
 * medium has one source, applied to every work in it (scripts/fetch-tags.js):
 *   Film and TV  TMDB keywords, resolved by each record's IMDb id   evidence/tags-film-tv-<date>.json
 *   Books        OpenLibrary subjects, matched on title and author   evidence/tags-book-<date>.json
 *   Games        Wikidata genre (P136) and main subject (P921)       evidence/tags-game-<date>.json
 *
 * WHAT THIS DOES TO THEM. Three catalogues spell the same idea three ways ("dystopia", "Dystopias",
 * "dystopian video game"), and each carries bookkeeping that is not a tag at all ("duringcredits-
 * stinger", "Accessible book", "large type books"). So every tag is
 *   1. lowercased, its parenthetical dropped ("artificial intelligence (a.i.)"), and for games the
 *      catalogue's own " video game" / " game" suffix removed;
 *   2. dropped if it is bookkeeping (NOISE), a decade (the engine learns era on its own), or the
 *      same thing as a genre the corpus already carries (GENRE_TAXONOMY, or ALIAS onto one): the
 *      genre table already learns those, and counting them twice would double their pull;
 *   3. mapped through ALIAS (synonyms and plurals across the three sources) to one spelling;
 *   4. kept only if at least MIN_WORKS works carry it -- a tag on one or two works can neither be
 *      learned from nor relate one work to another -- and at most MAX_SHARE of the corpus: a tag
 *      on a sixth of everything says nothing about any of it.
 * Each work keeps at most PER_WORK tags, in the source's own order.
 *
 * DISPUTED lists source tags that are plainly wrong about a work, each with why it is overruled.
 *
 * The output stores each work's tags as indexes into one vocabulary list, which keeps the file a
 * fraction of the size of spelling every tag out on every work.
 *
 * USAGE
 *   node scripts/build-fine-tags.js            # rewrite data/fine-tags.js
 *   node scripts/build-fine-tags.js --check    # fail if it is not what the evidence produces
 *   node scripts/build-fine-tags.js --report   # print the vocabulary with counts, write nothing
 */

'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'data/fine-tags.js');

const MIN_WORKS = 3;
const MAX_SHARE = 0.06;
const PER_WORK = 30;

// Catalogue bookkeeping: production trivia, editions, shelving and library labels.
const NOISE = new Set([
  // TMDB
  'duringcreditsstinger', 'aftercreditsstinger', 'woman director', 'metrocolor', 'black and white',
  'based on novel or book', 'based on comic', 'based on manga', 'based on video game', 'based on play or musical',
  'based on short story', 'based on young adult novel', 'based on tv series', 'based on movie', 'based on cartoon',
  'based on children\'s book', 'based on graphic novel', 'based on comic book', 'based on anime', 'based on song, poem or rhyme',
  'sequel', 'prequel', 'remake', 'reboot', 'spin off', 'live action remake', 'anime', 'live action and animation',
  '3d', '3d animation', '2d animation', 'imax', 'pre-code', 'cartoon', 'short film', 'silent film', 'b movie', 'cult film', 'independent film', 'miniseries',
  'sitcom', 'anthology', 'animation', 'stop motion', 'cgi', 'adult animation', 'duringcreditsstingers',
  'remake of foreign film', 'directorial debut', 'female director', 'first part', 'second part', 'third part',
  'part of trilogy', 'trilogy', 'tetralogy', 'shared universe', 'mockumentary', 'docudrama', 'biography',
  'based on true story', 'true crime', 'historical figure', 'aftercredits stinger', 'film noir', 'musical',
  'tv show in film', 'film in film', 'behind the scenes', 'live action', 'technicolor', 'cinemascope',
  // OpenLibrary
  'accessible book', 'protected daisy', 'in library', 'lending library', 'large type books', 'large print books',
  'fiction', 'general', 'novel', 'novels', 'literature', 'english literature', 'american literature',
  'english fiction', 'american fiction', 'fiction in english', 'english language', 'readers', 'textbooks',
  'open library staff picks', 'long now manual for civilization', 'nyt bestseller', 'new york times bestseller',
  'new york times reviewed', 'reading level-grade 7', 'reading level-grade 8', 'reading level-grade 9',
  'reading level-grade 10', 'reading level-grade 11', 'reading level-grade 12', 'juvenile literature',
  'juvenile fiction', 'children\'s fiction', 'young adult fiction', 'literary', 'classics', 'classic literature',
  'fiction, general', 'literary fiction', 'translations into english', 'english', 'american', 'british',
  'criticism and interpretation', 'history and criticism', 'study guides', 'examinations', 'audiobooks',
  'electronic books', 'pictorial works', 'drama', 'popular works', 'description and travel', 'social life and customs',
  'manners and customs', 'collected works', 'comic books, strips', 'comics & graphic novels', 'graphic novels',
  'short stories', 'stories', 'biography', 'autobiography', 'memoir', 'memoirs', 'essays', 'poetry',
  'specimens', 'sources', 'textbook', 'anthologies', 'adaptations', 'film adaptations', 'nonfiction',
  'non-fiction', 'history', 'science', 'philosophy', 'religion', 'psychology', 'translations', 'reviews',
  'women', 'men', 'comic book', 'adaptation', 'essay', 'biographical', 'fantastic', 'life', 'emotions', 'research',
  'french', 'korean', 'chinese', 'spanish', 'german', 'japanese', 'italian', 'russian', 'polish', 'swedish',
  // Wikidata
  'speculative fiction', 'crossover fiction', 'interactive film', 'single-player', 'multiplayer',
]);

// Synonyms and plurals across the three sources, onto one spelling. A value that is a genre the
// corpus already carries (e.g. "sci-fi") makes the tag drop out under rule 2.
const ALIAS = {
  'artificial intelligence': 'artificial intelligence', 'ai': 'artificial intelligence', 'a.i.': 'artificial intelligence',
  'dystopian': 'dystopia', 'dystopias': 'dystopia', 'dystopian fiction': 'dystopia',
  'utopias': 'utopia', 'post-apocalyptic': 'post-apocalyptic future', 'post-apocalyptic fiction': 'post-apocalyptic future',
  'post apocalyptic': 'post-apocalyptic future', 'apocalypse': 'post-apocalyptic future',
  'cyberpunk fiction': 'cyberpunk', 'steampunk fiction': 'steampunk',
  'time-travel': 'time travel', 'time travel fiction': 'time travel', 'time travelling': 'time travel',
  'coming-of-age': 'coming of age', 'coming of age stories': 'coming of age', 'bildungsromans': 'coming of age',
  'bildungsroman': 'coming of age',
  'serial murderers': 'serial killer', 'serial murders': 'serial killer', 'serial killers': 'serial killer',
  'detective and mystery stories': 'detective', 'detectives': 'detective', 'private investigators': 'private detective',
  'private eye': 'private detective', 'heists': 'heist', 'heist fiction': 'heist', 'robbery': 'heist',
  'vampires': 'vampire', 'werewolves': 'werewolf', 'zombies': 'zombie', 'ghosts': 'ghost', 'ghost stories': 'ghost',
  'witches': 'witch', 'witchcraft': 'witch', 'dragons': 'dragon', 'wizards': 'wizard', 'magicians': 'magic',
  'robots': 'robot', 'androids': 'android', 'aliens': 'alien', 'extraterrestrial beings': 'alien',
  'alien life-form': 'alien', 'alien invasion': 'alien invasion', 'space colonies': 'space colony',
  'interplanetary voyages': 'space travel', 'space flight': 'space travel', 'space opera': 'space opera',
  'dark fantasy fiction': 'dark fantasy', 'epic fantasy': 'epic fantasy', 'high fantasy': 'epic fantasy',
  'cosmic horror': 'cosmic horror', 'lovecraftian': 'cosmic horror', 'lovecraftian horror': 'cosmic horror',
  'psychological horror fiction': 'psychological horror', 'horror tales': 'horror', 'horror stories': 'horror',
  'psychological fiction': 'psychological', 'suspense fiction': 'suspense', 'thrillers': 'thriller',
  'spy stories': 'espionage', 'spies': 'espionage', 'spy': 'espionage', 'secret service': 'espionage',
  'war stories': 'war', 'world war, 1939-1945': 'world war ii', 'world war ii': 'world war ii',
  'world war 2': 'world war ii', 'world war, 1914-1918': 'world war i', 'world war 1': 'world war i',
  'vietnam war, 1961-1975': 'vietnam war', 'love stories': 'romance', 'romance fiction': 'romance',
  'man-woman relationships': 'romance', 'love': 'romance', 'humorous stories': 'humor', 'humorous fiction': 'humor',
  'humorous': 'humor', 'satire': 'satire', 'satirical fiction': 'satire', 'political satire': 'satire',
  'families': 'family', 'family relationships': 'family', 'family life': 'family',
  'fathers and sons': 'father son relationship', 'mothers and daughters': 'mother daughter relationship',
  'mothers and sons': 'mother son relationship', 'fathers and daughters': 'father daughter relationship',
  'brothers and sisters': 'siblings', 'brothers': 'brother brother relationship', 'sisters': 'sister sister relationship',
  'friendship': 'friendship', 'best friends': 'friendship', 'teenagers': 'teenager', 'high school students': 'high school',
  'high schools': 'high school', 'schools': 'school', 'boarding schools': 'boarding school',
  'boys': 'boy', 'girls': 'girl', 'orphans': 'orphan', 'children': 'child', 'kings and rulers': 'king',
  'princes': 'prince', 'princesses': 'princess', 'knights and knighthood': 'knight', 'soldiers': 'soldier',
  'murder': 'murder', 'murder investigation': 'murder', 'homicide': 'murder',
  'revenge': 'revenge', 'vengeance': 'revenge', 'superheroes': 'superhero', 'super heroes': 'superhero',
  'mental illness': 'mental illness', 'insanity': 'mental illness', 'small towns': 'small town',
  'city and town life': 'small town', 'islands': 'island', 'pirates': 'pirate', 'cowboys': 'cowboy',
  'outlaws': 'outlaw', 'gangsters': 'gangster', 'mafia': 'mafia', 'organized crime': 'organized crime',
  'drug traffic': 'drug trafficking', 'drug dealer': 'drug trafficking', 'drug cartel': 'drug trafficking',
  'kidnapping': 'kidnapping', 'abduction': 'kidnapping', 'monsters': 'monster', 'demons': 'demon',
  'angels': 'angel', 'gods': 'god', 'mythology': 'mythology', 'greek mythology': 'greek mythology',
  'quests (expeditions)': 'quest', 'quests': 'quest', 'voyages and travels': 'journey', 'road trip': 'road trip',
  'survival': 'survival', 'wilderness survival': 'survival', 'virtual reality': 'virtual reality',
  'computer hackers': 'hacker', 'hackers': 'hacker', 'hacking': 'hacker', 'genetic engineering': 'genetic engineering',
  'cloning': 'clone', 'clones': 'clone', 'immortality': 'immortality', 'death': 'death', 'grief': 'grief',
  'loss': 'grief', 'loneliness': 'loneliness', 'isolation': 'isolation', 'memory': 'memory', 'amnesia': 'amnesia',
  'identity': 'identity', 'identity (psychology)': 'identity', 'self-discovery': 'self-discovery',
  'parallel universes': 'parallel world', 'parallel universe': 'parallel world', 'alternative reality': 'parallel world',
  'alternate reality': 'parallel world', 'multiverse': 'parallel world',
  'dreams': 'dream', 'nightmares': 'nightmare', 'magic realism': 'magical realism', 'magic realism (literature)': 'magical realism',
  'fairy tales': 'fairy tale', 'folklore': 'folklore', 'legends': 'legend', 'animals': 'animal', 'cats': 'cat',
  'dogs': 'dog', 'horses': 'horse', 'nature': 'nature', 'ecology': 'environmentalism', 'climate change': 'climate change',
  'lgbt character': 'lgbt', 'lgbt-themed': 'lgbt', 'lgbtq+': 'lgbt', 'gay': 'lgbt', 'lesbian': 'lgbt',
  'homosexuality': 'lgbt', 'gay men': 'lgbt', 'lesbians': 'lgbt', 'queer': 'lgbt',
  'video game with lgbt character': 'lgbt', 'lgbt-themed video game': 'lgbt',
  'role-playing': 'rpg', 'action role-playing': 'action rpg', 'japanese role-playing': 'jrpg',
  'turn-based japanese role-playing': 'jrpg', 'massively multiplayer online role-playing': 'mmorpg',
  'tactical role-playing': 'tactical rpg', 'turn-based role-playing': 'turn-based rpg',
  'science fiction': 'sci-fi', 'platform': 'platformer', '2d platform': '2d platformer', '3d platform': '3d platformer',
  'collect-a-thon platformer': 'collectathon', 'puzzle': 'puzzle', 'action-adventure': 'action-adventure',
  'adventure': 'adventure', 'action': 'action', 'fantasy': 'fantasy', 'horror': 'horror', 'mystery': 'mystery',
  'roguelite': 'roguelike', 'soulsvania': 'soulslike', 'construction and management simulation': 'management sim',
  'city-building': 'city builder', 'business simulation': 'management sim', 'life simulation': 'life sim',
  'social simulation': 'life sim', 'simulation': 'simulation', 'racing': 'racing', 'kart racing': 'kart racing',
  'association football': 'soccer', 'football (soccer)': 'soccer', 'american football': 'american football',
  'basketball': 'basketball', 'boxing': 'boxing', 'baseball': 'baseball', 'sports': 'sports',
  'point-and-click adventure': 'point and click', 'graphic adventure': 'point and click',
  'shoot \'em up': 'shmup', 'bullet hell': 'shmup', 'beat \'em up': 'beat em up', 'hack and slash': 'hack and slash',
  'character-action': 'character action', 'grand strategy wargame': 'grand strategy', 'computer wargame': 'wargame',
  'dying and death': 'death', 'alcoholic': 'alcoholism', 'gay theme': 'lgbt', 'friends': 'friendship',
  'group of friends': 'friendship', 'prostitute': 'prostitution', 'adultery': 'infidelity', 'extramarital affair': 'infidelity',
  'court': 'courtroom', 'courtroom drama': 'courtroom', 'trial': 'courtroom', 'murder mystery': 'whodunit',
  'gunfight': 'shootout', 'satirical': 'satire', 'romcom': 'rom-com', 'secret agent': 'espionage',
  'central intelligence agency': 'cia', 'killer': 'murder', 'kids': 'child', 'teenage girl': 'teenager',
  'teenage boy': 'teenager', 'drug addiction': 'addiction', 'drugs': 'drugs', 'best friend': 'friendship',
  'married couple': 'marriage', 'husband wife relationship': 'marriage', 'police officer': 'police', 'cop': 'police',
  'policeman': 'police', 'supernatural power': 'super power', 'superpowers': 'super power', 'mutant': 'mutant',
  'brother': 'brother brother relationship', 'zombie apocalypse': 'zombie', 'loss of loved one': 'grief',
};

// Source tags that are plainly wrong about a work: id -> {tag (after normalisation): why}.
const DISPUTED = {};

const loadVar = (file, varName) => new Function(fs.readFileSync(path.join(ROOT, file), 'utf8') + '\nreturn ' + varName + ';')();

function latestPack(medium) {
  const re = new RegExp('^tags-' + medium + '-\\d{4}-\\d{2}-\\d{2}\\.json$');
  const files = fs.readdirSync(path.join(ROOT, 'evidence')).filter(f => re.test(f)).sort();
  if (!files.length) throw new Error('no evidence/tags-' + medium + '-<date>.json -- run scripts/fetch-tags.js --medium ' + medium);
  const file = files[files.length - 1];
  return { file, pack: JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', file), 'utf8')) };
}

// Every spelling the corpus already uses for a genre, lowercased, with hyphens and spaces both ways.
function genreNames() {
  const tax = loadVar('data/genre-taxonomy.js', 'GENRE_TAXONOMY');
  const virt = loadVar('data/genre-taxonomy.js', 'GENRE_VIRTUAL_ROOTS');
  const s = new Set();
  const add = g => { const k = g.toLowerCase(); s.add(k); s.add(k.replace(/-/g, ' ')); s.add(k.replace(/ /g, '-')); };
  Object.keys(tax).forEach(add);
  Object.values(tax).forEach(list => list.forEach(add));
  virt.forEach(add);
  return s;
}

// One raw source tag -> zero or more normalised candidates (OpenLibrary packs several into one
// subject: "Fiction, science fiction, general", "Brothers and sisters -- Fiction").
function normalise(raw, medium) {
  let t = String(raw).toLowerCase().replace(/\s+/g, ' ').trim();
  let parts = [t];
  if (medium === 'book') parts = t.split(/\s*(?:--|,|;|:)\s*/);
  const out = [];
  for (let p of parts) {
    p = p.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    if (medium === 'game') {
      if (ALIAS[p]) { out.push(ALIAS[p]); continue; }
      p = p.replace(/ video games?$/, '').replace(/ games?$/, '').trim();
    }
    if (medium === 'book') p = p.replace(/ fiction$/, '').replace(/ stories$/, '').trim();
    if (!p || p.length < 3 || p.length > 40) continue;
    if (/^\d{3,4}s?$|^\d{4}-\d{4}$|^\d+$/.test(p)) continue; // decades and dates: era is learned on its own
    if (/[^a-z0-9 '&.-]/.test(p)) continue; // non-Latin and stray-punctuation subjects
    if (/^(nyt|reading level|award|accessible|protected|in library|translations|large type|series:|collectionid)/.test(p)) continue;
    out.push(ALIAS[p] || p);
  }
  return out;
}

/* OpenLibrary's subjects are a librarian's shelf marks in a dozen languages ("Novela juvenil",
   "Amerikanisches Englisch", "Readers for new literates", "Accelerated Reader"), and no stop list
   catches them all. So a book subject is kept only when it names something the film, TV or game
   catalogues also name (after ALIAS, and with a plural folded onto its singular: "assassins" is
   "assassin") -- which is also what lets a book share a tag with a film at all -- or when it is one
   of the few audience and form tags only books carry (BOOK_ONLY). */
const BOOK_ONLY = new Set(["children's", 'young adult', 'humor', 'hard-boiled', 'space warfare', 'epistolary']);
const BOOK_ALIAS = {
  'juvenile': "children's", "children's literature": "children's", "children's books": "children's",
  'juvenile audience': "children's", 'chapter books': "children's", 'young adult': 'young adult',
  'humour': 'humor', 'wit and humor': 'humor', 'good and evil': 'good versus evil',
  'married people': 'marriage', 'married women': 'marriage', 'husband and wife': 'marriage',
  'siblings': 'sibling relationship', 'triangles': 'love triangle', 'first loves': 'first love',
  'dysfunctional families': 'dysfunctional family', 'secret societies': 'secret organization',
  'missing persons': 'missing person', 'life on other planets': 'alien', 'human-alien encounters': 'alien',
  'teenage girls': 'teenager', 'teenage boys': 'teenager', 'women detectives': 'female protagonist',
  'women sleuths': 'female protagonist', 'women private investigators': 'female protagonist',
  'private investigators': 'private detective', 'apocalyptic & post-apocalyptic': 'post-apocalyptic future',
  'lgbtq novels': 'lgbt', 'lgbtq science fiction & fantasy': 'lgbt', 'occult & supernatural': 'supernatural',
  'fantasy & magic': 'magic', 'psychic ability': 'psychic power', 'nuclear warfare': 'nuclear war',
  'haunted houses': 'haunted house', 'mentally ill': 'mental illness', 'parent and child': 'parent child relationship',
  'teacher-student relationships': 'teacher', 'human experimentation in medicine': 'experiment',
  'swindlers and swindling': 'con man', 'impostors and imposture': 'impostor', 'fugitives from justice': 'fugitive',
  'treasure troves': 'treasure', 'blessing and cursing': 'curse', 'gods and goddesses': 'god',
  'murderers': 'murder', 'hard science': 'hard sf', 'ex-convicts': 'ex-con',
};
function bookTag(t, shared) {
  if (BOOK_ALIAS[t]) t = BOOK_ALIAS[t];
  if (BOOK_ONLY.has(t)) return t;
  const forms = [t, t.replace(/ies$/, 'y'), t.replace(/es$/, ''), t.replace(/s$/, ''), t.replace(/men$/, 'man')];
  for (const f of forms) { const a = ALIAS[f] || f; if (shared.has(a)) return a; }
  return null;
}

function build() {
  const genres = genreNames();
  const sources = [];
  const raw = new Map(); // id -> [candidate tags, source order]
  // Film, TV and games first: what they name is the shared vocabulary a book subject must meet.
  const shared = new Set();
  for (const medium of ['film-tv', 'game', 'book']) {
    const { file, pack } = latestPack(medium);
    sources.push(file);
    for (const w of pack.works) {
      if (!w || typeof w.id !== 'string' || !Array.isArray(w.tags)) continue;
      const seen = new Set(), list = [];
      for (const r of w.tags) {
        for (let t of normalise(r, medium === 'film-tv' ? 'film' : medium)) {
          if (medium === 'book') { t = bookTag(t, shared); if (!t) continue; }
          if (seen.has(t) || NOISE.has(t) || genres.has(t)) continue;
          if (medium !== 'book') shared.add(t);
          if (DISPUTED[w.id] && DISPUTED[w.id][t]) continue;
          seen.add(t); list.push(t);
        }
      }
      raw.set(w.id, list);
    }
  }

  // The corpus, for the share cap and so a pack line for a retired id is never carried forward.
  const ids = [];
  for (const [f, v] of [['data/movies.js', 'movies'], ['data/tv.js', 'tvShows'], ['data/books.js', 'books'], ['data/games.js', 'videoGames']]) {
    loadVar(f, v).forEach(r => ids.push(r.id));
  }
  const live = new Set(ids);
  const count = new Map();
  for (const [id, list] of raw) if (live.has(id)) list.forEach(t => count.set(t, (count.get(t) || 0) + 1));
  const maxWorks = Math.floor(ids.length * MAX_SHARE);
  const keep = t => { const n = count.get(t) || 0; return n >= MIN_WORKS && n <= maxWorks; };

  const perWork = new Map();
  for (const id of ids) {
    const list = (raw.get(id) || []).filter(keep).slice(0, PER_WORK);
    if (list.length) perWork.set(id, list);
  }
  // Vocabulary ordered by how many works carry each tag (then alphabetically), so the indexes are
  // stable for a given set of evidence and the commonest tags get the shortest numbers.
  const used = new Map();
  for (const list of perWork.values()) list.forEach(t => used.set(t, (used.get(t) || 0) + 1));
  const vocab = [...used.keys()].sort((a, b) => used.get(b) - used.get(a) || (a < b ? -1 : 1));
  const at = new Map(vocab.map((t, i) => [t, i]));
  return { sources, vocab, used, perWork, at, total: ids.length };
}

function render({ sources, vocab, perWork, at }) {
  const lines = [...perWork.keys()].map(id => JSON.stringify(id) + ':[' + perWork.get(id).map(t => at.get(t)).join(',') + ']');
  const vlines = [];
  for (let i = 0; i < vocab.length; i += 12) vlines.push(' ' + vocab.slice(i, i + 12).map(t => JSON.stringify(t)).join(','));
  return '// GENERATED by scripts/build-fine-tags.js from ' + sources.join(', ') + '.\n' +
    '// Do not edit by hand: change NOISE, ALIAS or DISPUTED there and re-run it. `npm run test-fast` fails if\n' +
    '// this is stale. Film and TV tags are TMDB keywords: this product uses the TMDB API but is not\n' +
    '// endorsed or certified by TMDB. Book tags are OpenLibrary subjects; game tags Wikidata genres and subjects.\n' +
    '//\n' +
    '// FINE_TAG_VOCAB: every tag, commonest first. FINE_TAGS: work id -> indexes into FINE_TAG_VOCAB.\n' +
    "'use strict';\n" +
    'const FINE_TAG_VOCAB=[\n' + vlines.join(',\n') + '\n];\n' +
    'const FINE_TAGS={\n' + lines.join(',\n') + '\n};\n';
}

const built = build();
if (process.argv.includes('--report')) {
  console.log(built.vocab.length + ' tags on ' + built.perWork.size + '/' + built.total + ' works');
  console.log(built.vocab.map(t => t + ' ' + built.used.get(t)).join('\n'));
  process.exit(0);
}
const text = render(built);
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (cur !== text) {
    console.error('data/fine-tags.js is stale: run `node scripts/build-fine-tags.js` and commit the result.');
    process.exit(1);
  }
  console.log('data/fine-tags.js is current (' + built.vocab.length + ' tags on ' + built.perWork.size + ' works).');
} else {
  fs.writeFileSync(OUT, text);
  console.log('wrote data/fine-tags.js: ' + built.vocab.length + ' tags on ' + built.perWork.size + '/' + built.total + ' works');
}
