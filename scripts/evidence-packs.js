/*
 * Dated evidence packs that add up: one full pack, plus the small partial packs written since.
 *
 * Shared by scripts/fetch-true-story.js and scripts/fetch-language.js (which write
 * evidence/<prefix>-<date>.json) and by the two build scripts that read them. Every run used to
 * look up the whole corpus and commit it again, so adding three titles added ~6,400 lines that
 * repeated the previous pack. Now:
 *
 *   PARTIAL  the default. Only works with no usable entry on file are looked up, and only those
 *            are written, in a pack marked "partial": true.
 *   FULL     every work, looked up afresh, because catalogues change their answers. Happens with
 *            --full, when there is no full pack yet, or by itself once the newest full pack is
 *            more than FULL_EVERY_DAYS old, so nobody has to remember it.
 *
 * Reading: the newest full pack, then each later partial pack over it in date order.
 */

'use strict';
const fs = require('fs');
const path = require('path');
const EVIDENCE = path.resolve(__dirname, '..', 'evidence');
const FULL_EVERY_DAYS = 90;

const isError = w => /^error/.test((w && w.missed) || '');

// The packs in force for a prefix. works: id -> entry; full: the full pack's { file, date } or
// null; partials: the names of the later partial packs; label: how generated files cite them.
function readPacks(prefix, dir) {
  dir = dir || EVIDENCE;
  const re = new RegExp('^' + prefix + '-(\\d{4}-\\d{2}-\\d{2})\\.json$');
  const packs = fs.readdirSync(dir).filter(f => re.test(f)).sort()
    .map(file => ({ file, date: file.match(re)[1], pack: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) }));
  let start = packs.length - 1;
  while (start >= 0 && packs[start].pack.partial) start--;
  const inForce = packs.slice(Math.max(start, 0));
  const works = new Map();
  for (const p of inForce) {
    // A lookup that failed on the network says nothing about the work, so it never hides an answer.
    for (const w of p.pack.works) if (!isError(w) || !works.has(w.id)) works.set(w.id, w);
  }
  const full = start >= 0 ? { file: packs[start].file, date: packs[start].date } : null;
  const partials = inForce.filter(p => p.pack.partial).map(p => p.file);
  const label = [full && full.file, partials.length && partials.length + ' later partial pack' + (partials.length > 1 ? 's' : '')]
    .filter(Boolean).join(' + ');
  return { works, full, partials, label };
}

// Whether a work's entry still answers for it: looked up without a network error, under the title,
// year and IMDb id the record carries today. A genuine miss counts, until one of those changes or
// the next full run. A field the pack does not record (books keep only the title) is not compared.
function onFile(entry, work) {
  if (!entry || isError(entry) || entry.title !== work.title) return false;
  if ('year' in entry && entry.year !== work.year) return false;
  const src = work.metrics && work.metrics.audienceSrc;
  return !('imdb' in entry) || entry.imdb === ((src && src.id) || null);
}

// Which works a run looks up. today is YYYY-MM-DD.
function planRun(works, packs, opts) {
  const age = packs.full ? (Date.parse(opts.today) - Date.parse(packs.full.date)) / 86400000 : Infinity;
  if (opts.full || age > FULL_EVERY_DAYS) {
    return { full: true, works, why: opts.full ? '--full' : packs.full ? 'the last full pack is ' + age + ' days old' : 'no full pack on file' };
  }
  return { full: false, works: works.filter(w => !onFile(packs.works.get(w.id), w)), why: 'full pack ' + packs.full.file + ', ' + age + ' days old' };
}

// Write a pack, one work per line. A partial run onto a pack that already exists (a second run the
// same day) adds to it, keeping what it holds and whether it is full.
function writePack(outFile, head, works, partial) {
  const file = path.resolve(outFile);
  if (partial && fs.existsSync(file)) {
    const old = JSON.parse(fs.readFileSync(file, 'utf8'));
    const merged = new Map(old.works.map(w => [w.id, w]));
    works.forEach(w => { if (!isError(w) || !merged.has(w.id)) merged.set(w.id, w); });
    works = [...merged.values()];
    partial = !!old.partial;
  }
  const pack = Object.assign({}, head, partial ? { partial: true } : {}, { works: [] });
  fs.writeFileSync(file, JSON.stringify(pack, null, 1).replace(/\[\]\n\}$/, '') + '[\n' + works.map(w => JSON.stringify(w)).join(',\n') + '\n]\n}\n');
}

module.exports = { readPacks, onFile, planRun, writePack, FULL_EVERY_DAYS };
