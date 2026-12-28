#!/usr/bin/env node
/*
 * Builds data/languages.js: the language each film, series and book was first made in.
 *
 * Read by the genre filter's English chip (English originals / everything not first made in
 * English) and by the language chip on a card. Nothing in scoring reads it.
 *
 * WHERE EACH ANSWER COMES FROM -- nothing here is recalled from memory (DATA_RUNBOOK rule 1):
 *   Film and TV  evidence/language-film-tv-<date>.json (scripts/fetch-language.js). TMDB's
 *                original_language, unless TMDB's own record contradicts it: when that language
 *                is not among the title's spoken_languages, original_language is the producing
 *                country's language rather than the film's (The Fifth Element: fr, spoken en/sv/de),
 *                and the language is taken from the record's spoken languages when Wikidata's P364 on
 *                the same IMDb id names it too -- two sources against one, never one alone. Every
 *                such correction is printed by --report.
 *   Books        evidence/language-book-<date>.json, from Wikidata, in this order: the work's
 *                original language (P364); its language (P407), when it names one; the author's
 *                writing language (P6886), when it names one; the only language Wikidata lists for
 *                the author (P1412). When the work lists several (a work item that collected its
 *                translations' languages), the one of them its author wrote in. A book with no
 *                Wikidata item of its own takes its author's writing language, matched on the
 *                author's exact name. A book none of these settle is left out, never guessed at.
 *   Games        none. A game ships in many languages at once and no source states which one it
 *                was written in, so games carry no language and the English chip leaves them out.
 *
 * DISPUTED below settles the few works the sources get wrong or do not reach. Each entry names
 * what the sources said and why it is overruled.
 *
 * USAGE
 *   node scripts/build-languages.js            # rewrite data/languages.js
 *   node scripts/build-languages.js --check    # fail if it is not what the sources produce
 *   node scripts/build-languages.js --report   # also list every correction and every book left out
 */

'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'data/languages.js');

const DISPUTED = {
  m2063: ['en', 'TMDB gives Cameo Kirby (1923) original_language es, but its own record lists no spoken language (a silent film) and only US production; Wikidata states none. A US silent\'s intertitles are English'],
  m2068: ['en', 'TMDB gives The Blue Eagle (1926) original_language pt, but its own record lists no spoken language (a silent film) and only US production; Wikidata states none. A US silent\'s intertitles are English'],
  m29: ['de', 'TMDB gives The Zone of Interest original_language en, which is not among its own spoken languages (de, pl, yi); Wikidata lists de, en, pl. The dialogue is German'],
  m268: ['fr', 'TMDB gives The Battle of Algiers original_language it (the producing country), which is not among its own spoken languages (ar, en, fr); Wikidata lists the same three. Its dialogue is French and Arabic'],
  m2667: ['en', 'Postcard from Earth (2023), Aronofsky\'s film for the Las Vegas Sphere, is not on TMDB under its IMDb id or title; its narration is in English'],
  m1879: ['en', 'Apocalypse Now Redux is the extended cut of Apocalypse Now (TMDB: en); TMDB has no separate entry for it'],
  m90: ['en', 'TMDB changed Possession (1981) from original_language en to fr in late December 2026; Wikidata still lists only en as the original language, and en is first among the spoken languages on TMDB'],
  t315: ['en', 'Looney Tunes is the Warner Bros. theatrical shorts; TMDB has no entry for the collection under this title, and lists every Looney Tunes series it has as en'],
  t316: ['en', 'Tom and Jerry is the MGM theatrical shorts; TMDB has no entry for the collection under this title, and lists every Tom and Jerry series it has as en'],
  // Books
  b37: ["es", "Wikidata's Labyrinths is the English-language selection of Borges's stories (P407 en); Borges wrote them in Spanish (his P6886: es, fr)"],
  b2253: ["es", "Wikidata's item is an English edition (P407 en); Borges wrote the book in Spanish (his P6886: es, fr)"],
  b2257: ["es", "Selected Non-Fictions is an English-language selection of Borges's essays (P407 en); he wrote them in Spanish (his P6886: es, fr)"],
  b225: ["la", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Seneca wrote the letters in Latin (his P6886: la)"],
  b302: ["grc", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Epictetus's Discourses are in Greek (his P6886: grc)"],
  b614: ["fr", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Rabelais wrote in French (his P6886: Middle French)"],
  b705: ["fr", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Descartes wrote the Discourse in French (his P6886: fr)"],
  b1298: ["la", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Virgil wrote in Latin (his P6886: la)"],
  b2106: ["zh", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Liu Cixin writes in Chinese (his P6886: Mandarin)"],
  b2334: ["de", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Kafka kept his diaries in German (his P6886: de)"],
  b2429: ["ja", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Murakami writes in Japanese (his P6886: ja)"],
  b1729: ["fr", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (en); Satrapi wrote Persepolis in French (her P6886: fr; Persepolis, b227, resolves to fr)"],
  b117: ["en", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (ru); Nabokov wrote Pale Fire in English"],
  b1084: ["en", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (cs); ND Stevenson writes in English (P1412: en)"],
  b1310: ["en", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (fr); E. L. James writes in English (P6886: en)"],
  b1141: ["en", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (es); Maurice Sendak wrote in English"],
  b1386: ["en", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (es); Roald Dahl wrote in English (P6886: en)"],
  b1465: ["en", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (es); Nicholas Sparks writes in English"],
  b1595: ["en", "Wikidata's item is a translation not linked to its work (P629), so its P407 is the translation's language (es); Margaret Atwood writes in English (P6886: en)"],
  b42: ["grc", "Wikidata states no language for the Meditations and lists Greek and Latin for Marcus Aurelius; he wrote them in Greek"],
  b178: ["es", "Wikidata's Don Quixote item states no language; Cervantes wrote it in Spanish"],
  b703: ["la", "Wikidata states no language for the Ethics and lists French, Latin and Dutch for Spinoza; he wrote it in Latin"],
  b373: ["grc", "No Wikidata item matched; the Enchiridion is Arrian's Greek handbook of Epictetus"],
  b1168: ["ar", "No Wikidata item matched an anonymous work; the Nights come down in Arabic"],
  b1179: ["ang", "No Wikidata item matched an anonymous work; Beowulf is in Old English, as b390 resolves"],
  b2023: ["akk", "No Wikidata item matched an anonymous work; the standard Gilgamesh epic is in Akkadian"],
  b724: ["en", "Wikidata lists de and en for the work and for Arendt; The Human Condition was written and first published in English (1958)"],
  b725: ["en", "Wikidata lists de and en for the work and for Arendt; The Origins of Totalitarianism was written and first published in English (1951)"],
  b200: ["en", "Wikidata states no language for the book and lists en and pt for Feynman; these are his Caltech lectures, given in English"],
  b738: ["en", "Wikidata states no language for the book and lists en and pt for Feynman; these are his Caltech lectures, given in English"],
  b743: ["en", "Wikidata states no language for the book and lists six for Polya; How to Solve It was written and first published in English (1945)"],
  b493: ["en", "Wikidata states no language for the book and lists de, en, fr for Alain de Botton, who writes in English"],
  b987: ["en", "Wikidata states no language for the book and lists en and Mojave for Natalie Diaz; the collection is in English"],
  b990: ["en", "Wikidata states no language for the book or for Natasha Trethewey, a US poet laureate writing in English"],
  b16: ["en", "Not on Wikidata; Violet Moller's history was written in English"],
  b17: ["en", "Not on Wikidata; John Brockman's Edge anthology is in English"],
  b351: ["en", "No Wikidata item matched; the VanderMeers' anthology is an English-language compendium, its translated stories newly put into English"],
  b727: ["en", "No Wikidata item matched; William James's lectures were given and published in English"],
  b953: ["en", "Not on Wikidata; S. C. Gwynne's history was written in English"],
  b2022: ["en", "Not on Wikidata; an English-language horror anthology"],
};

// Codes normalised so one language has one code: TMDB writes Cantonese as "cn" and "no language"
// as "xx"; Wikidata writes Mandarin as cmn where TMDB writes zh. Middle English and Middle French
// count as English and French: the Canterbury Tales is an English book.
const CANON = { cn: 'yue', xx: 'zxx', cmn: 'zh', nb: 'no', iw: 'he', enm: 'en', frm: 'fr' };
const canon = c => (c ? (CANON[c] || c) : null);
// Names where CLDR's English name is not the one English speakers use, or has none.
const NAMES = { bn: 'Bengali', yue: 'Cantonese', zxx: 'No dialogue', grc: 'Ancient Greek', lzh: 'Classical Chinese', sh: 'Serbo-Croatian' };
const DISPLAY = new Intl.DisplayNames(['en'], { type: 'language' });
function languageName(code) {
  if (NAMES[code]) return NAMES[code];
  let n;
  try { n = DISPLAY.of(code); } catch (e) { n = null; }
  if (!n || n.toLowerCase() === code) throw new Error('no English name for language code "' + code + '" -- add it to NAMES');
  return n;
}

function load(file, varName) {
  return new Function(fs.readFileSync(path.join(ROOT, file), 'utf8') + '\nreturn ' + varName + ';')();
}

function latest(prefix) {
  const re = new RegExp('^' + prefix + '-\\d{4}-\\d{2}-\\d{2}\\.json$');
  const files = fs.readdirSync(path.join(ROOT, 'evidence')).filter(f => re.test(f)).sort();
  if (!files.length) throw new Error('no evidence/' + prefix + '-<date>.json -- run scripts/fetch-language.js');
  const file = files[files.length - 1];
  return { file, works: new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'evidence', file), 'utf8')).works.map(w => [w.id, w])) };
}

// Film and TV: TMDB's answer, or the correction its own spoken_languages call for.
function filmLanguage(w) {
  const t = canon(w.lang);
  if (!t) return null;
  const spokenAll = (w.spoken || []).map(canon);
  const spoken = spokenAll.filter(c => c !== 'zxx');
  const wd = [...new Set((w.wdLangs || []).map(canon))];
  if (spoken.includes(t) || (!spoken.length && !spokenAll.length)) return { code: t };
  if (!spoken.length) {
    // A silent film: nothing is spoken, so only a second source can say TMDB's language is wrong.
    return wd.length === 1 && wd[0] !== t ? { code: wd[0], fixed: 'silent; TMDB ' + t + ', Wikidata ' + wd[0] } : { code: t };
  }
  // A correction needs two sources against one: TMDB's spoken languages and Wikidata naming the
  // same language. TMDB's spoken list alone is not enough (it gives Bridgerton only Czech).
  const both = spoken.filter(c => wd.includes(c));
  if (spoken.length === 1 && both.length === 1) return { code: spoken[0], fixed: 'TMDB ' + t + ' but spoken only ' + spoken[0] + ', Wikidata ' + wd.join('/') };
  if (both.length === 1) return { code: both[0], fixed: 'TMDB ' + t + ' but spoken ' + spoken.join('/') + ', Wikidata ' + wd.join('/') };
  if (wd.length === 1 && wd[0] === t) return { code: t }; // Wikidata corroborates TMDB over its spoken list
  return { code: t, unsettled: 'TMDB ' + t + ' is not among spoken ' + spoken.join('/') + '; Wikidata ' + (wd.join('/') || 'none') };
}

// Books: the first Wikidata statement that names exactly one language.
function bookLanguage(w) {
  const one = a => { const s = [...new Set((a || []).map(canon))]; return s.length === 1 ? s[0] : null; };
  if (one(w.origLangs)) return { code: one(w.origLangs), src: 'P364' };
  if (one(w.workLangs)) return { code: one(w.workLangs), src: 'P407' };
  const work = [...new Set((w.workLangs || []).map(canon))];
  const author = one(w.authorLangs);
  if (work.length > 1 && author && work.includes(author)) return { code: author, src: 'P407+P6886' };
  const spoken = one(w.authorSpoken);
  if (work.length > 1 && spoken && work.includes(spoken)) return { code: spoken, src: 'P407+P1412' };
  if (!work.length && author) return { code: author, src: 'P6886' };
  if (!work.length && one(w.authorSpoken)) return { code: one(w.authorSpoken), src: 'P1412' };
  return null;
}

function build() {
  const out = {};
  const fixes = [], unsettled = [], left = [], review = [];
  const film = latest('language-film-tv');
  for (const [dataFile, varName] of [['data/movies.js', 'movies'], ['data/tv.js', 'tvShows']]) {
    for (const r of load(dataFile, varName)) {
      if (DISPUTED[r.id]) { out[r.id] = DISPUTED[r.id][0]; continue; }
      const w = film.works.get(r.id);
      const got = w && filmLanguage(w);
      if (!got) { left.push(r.id + ' ' + r.title + ': ' + ((w && w.missed) || 'not in ' + film.file)); continue; }
      if (got.fixed) fixes.push(r.id + ' ' + r.title + ' -> ' + got.code + ' (' + got.fixed + ')');
      if (got.unsettled) unsettled.push(r.id + ' ' + r.title + ': kept ' + got.code + ' (' + got.unsettled + ')');
      out[r.id] = got.code;
    }
  }
  const book = latest('language-book');
  for (const r of load('data/books.js', 'books')) {
    if (DISPUTED[r.id]) { out[r.id] = DISPUTED[r.id][0]; continue; }
    const w = book.works.get(r.id);
    const got = w && !w.missed && bookLanguage(w);
    if (!got) { left.push(r.id + ' ' + r.title + ': ' + ((w && w.missed) || 'no single language stated')); continue; }
    // An English work by an author who writes in one other language is usually an English
    // anthology or edition of translated work; listed so DISPUTED can settle it.
    const author = [...new Set((w.authorLangs || []).map(canon))];
    if (author.length === 1 && (author[0] === 'en') !== (got.code === 'en')) {
      review.push(r.id + ' ' + r.title + ': ' + got.code + ' from ' + got.src + ', author writes ' + author[0] + ' (' + w.wikidata + ')');
    }
    out[r.id] = got.code;
  }

  const codes = [...new Set(Object.values(out))].sort();
  const names = {};
  codes.forEach(c => { names[c] = languageName(c); });
  const lines = Object.keys(out).map(id => ' ' + JSON.stringify(id) + ':' + JSON.stringify(out[id]));
  const text = '// GENERATED by scripts/build-languages.js from the corpus, ' + film.file + ' and\n' +
    '// ' + book.file + '. Do not edit by hand: change the rule or DISPUTED there and re-run it.\n' +
    '// `npm run test-fast` fails if this is stale.\n' +
    '//\n' +
    '// ORIGINAL_LANGUAGE: work id -> the language it was first made in (film and TV per TMDB, books\n' +
    '// per Wikidata). Games carry none: no source states the language a game was written in. Read by\n' +
    '// the genre filter\'s English chip and the language chip on a card; nothing in scoring reads it.\n' +
    "'use strict';\n" +
    'const LANGUAGE_NAMES=' + JSON.stringify(names) + ';\n' +
    'const ORIGINAL_LANGUAGE={\n' + lines.join(',\n') + '\n};\n';
  return { text, fixes, unsettled, left, review, out };
}

if (require.main === module) {
  const r = build();
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (cur !== r.text) {
      console.error('data/languages.js is stale: run `node scripts/build-languages.js` and commit the result.');
      process.exit(1);
    }
    console.log('data/languages.js is current (' + Object.keys(r.out).length + ' works)');
  } else {
    fs.writeFileSync(OUT, r.text);
    const n = { m: [0, 0], t: [0, 0], b: [0, 0] };
    Object.keys(r.out).forEach(id => { n[id[0]][r.out[id] === 'en' ? 0 : 1]++; });
    console.log('wrote data/languages.js: films ' + n.m[0] + ' English / ' + n.m[1] + ' other, series ' + n.t[0] + ' / ' + n.t[1] +
      ', books ' + n.b[0] + ' / ' + n.b[1] + '; ' + r.fixes.length + ' TMDB corrections, ' + r.left.length + ' works left out');
    if (process.argv.includes('--report')) {
      const show = (h, a) => { if (a.length) console.log('\n' + h + ' (' + a.length + '):\n  ' + a.join('\n  ')); };
      show('TMDB original_language corrected from its own spoken languages', r.fixes);
      show('TMDB original_language kept though not among spoken languages', r.unsettled);
      show('Books where the work and its author disagree about English', r.review);
      show('Left out (no language)', r.left);
    }
  }
}

module.exports = { build, filmLanguage, bookLanguage };
