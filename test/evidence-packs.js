#!/usr/bin/env node
/*
 * scripts/evidence-packs.js: a full pack plus later partial packs must read as one, and a run must
 * look up what is missing and nothing else. No network.
 */

'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readPacks, onFile, planRun, writePack, FULL_EVERY_DAYS } = require('../scripts/evidence-packs.js');

let failures = 0;
function check(label, cond) {
  console.log((cond ? '  ok   - ' : '  FAIL - ') + label);
  if (!cond) failures++;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-packs-'));
const at = f => path.join(dir, f);
const entry = (id, extra) => Object.assign({ id, title: 'T' + id, year: 2000, imdb: 'tt' + id }, extra);
const work = (id, extra) => Object.assign({ id, title: 'T' + id, year: 2000, metrics: { audienceSrc: { id: 'tt' + id } } }, extra);
const head = { generated: 'x' };

console.log('\n=== evidence packs: full + partial ===');
check('no packs at all plans a full run', planRun([work('1')], readPacks('p', dir), { today: '2026-01-01' }).full);

writePack(at('p-2026-01-01.json'), head, [entry('9', { lang: 'xx' })], false);
writePack(at('p-2026-02-01.json'), head, [entry('1', { lang: 'en' }), entry('2', { lang: 'fr' }), entry('3', { missed: 'error: HTTP 500' }), entry('4', { missed: 'not on TMDB' })], false);
writePack(at('p-2026-02-10.json'), head, [entry('5', { lang: 'ja' }), entry('2', { missed: 'error: HTTP 500' })], true);
writePack(at('p-2026-02-20.json'), head, [entry('1', { lang: 'de' })], true);
const packs = readPacks('p', dir);
check('the newest full pack is the base, and older packs are ignored', packs.full.file === 'p-2026-02-01.json' && !packs.works.has('9'));
check('a later partial pack adds works and wins over earlier answers', packs.works.get('5').lang === 'ja' && packs.works.get('1').lang === 'de');
check('a failed lookup never hides an answer already on file', packs.works.get('2').lang === 'fr');
check('the label names the full pack and counts the partial ones', packs.label === 'p-2026-02-01.json + 2 later partial packs');

const plan = planRun(['1', '2', '3', '4', '5', '6'].map(i => work(i)), packs, { today: '2026-03-01' });
check('only a new work and a failed lookup are looked up', !plan.full && plan.works.map(w => w.id).join() === '3,6');
check('a work whose IMDb id, title or year changed is looked up again',
  !onFile(packs.works.get('1'), work('1', { metrics: { audienceSrc: { id: 'tt99' } } })) &&
  !onFile(packs.works.get('1'), work('1', { title: 'New' })) && !onFile(packs.works.get('1'), work('1', { year: 1999 })));
check('a book entry, which records only a title, is on file', onFile({ id: 'b1', title: 'Tb1' }, { id: 'b1', title: 'Tb1', year: 1900 }));
check('--full looks everything up', planRun([work('1')], packs, { today: '2026-03-01', full: true }).full);
const day = n => new Date(Date.parse('2026-02-01') + n * 86400000).toISOString().slice(0, 10);
check('a full pack over ' + FULL_EVERY_DAYS + ' days old triggers a full run by itself, counted from the full pack',
  !planRun([], packs, { today: day(FULL_EVERY_DAYS) }).full && planRun([], packs, { today: day(FULL_EVERY_DAYS + 1) }).full);

writePack(at('p-2026-02-20.json'), head, [entry('6', { lang: 'ko' })], true);
writePack(at('p-2026-02-01.json'), head, [entry('7', { lang: 'es' })], true);
const again = readPacks('p', dir);
check('a second partial run the same day adds to the file', again.works.get('6').lang === 'ko' && again.works.get('1').lang === 'de');
check('a partial run onto a full pack leaves it full', again.full.file === 'p-2026-02-01.json' && again.works.get('7').lang === 'es' && again.works.get('2').lang === 'fr');

fs.rmSync(dir, { recursive: true });
if (failures) { console.error('\n' + failures + ' evidence-pack check(s) failed.'); process.exit(1); }
console.log('\nEvidence-pack checks passed.');
