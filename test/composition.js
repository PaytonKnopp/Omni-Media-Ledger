#!/usr/bin/env node
/*
 * The batch-offset detector (scripts/composition.js) behind the corpus consistency gate. The gate
 * is only as good as two properties, so both are checked here against data whose answer is known:
 *
 *   - it does not flag sourced numbers: IMDb's ratings changed with the canon-first selection like
 *     everything else, but nobody scored them in batches, so any run found there is a false alarm;
 *   - it does find a batch scored on its own scale: a known offset planted in real data comes back
 *     with the right edges and the right size, and the calibrator's shift removes it.
 */
'use strict';
const C = require('../scripts/composition.js');

let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log('  ok   - ' + label);
  else { console.log('  FAIL - ' + label); if (detail !== undefined) console.log('     ' + JSON.stringify(detail)); failures++; }
}

const loaded = C.loadSections();

console.log('\n=== composition: no false alarms on sourced data ===');
for (const key of ['movies', 'tvShows']) {
  // flaggedRuns, not the raw segments: the detector will split small drifts (a few points, well under
  // FLAG_MIN_OFFSET) off any real series as it grows, and the gate never acts on those. A false alarm
  // is a run the gate would flag.
  const flagged = C.flaggedRuns(key, loaded[key], 'metrics.audienceScore');
  check(key + ': IMDb\'s ratings contain no flagged batch run', flagged.length === 0, flagged.map(r => r.from + '-' + r.to + ' ' + r.offset));
}

console.log('\n=== composition: a planted batch offset is found and removed ===');
// Plant -10 on ~120 consecutive books' ideaDensity, well inside the file and away from any run
// REVIEWED_RUNS lists, then ask the detector where it is. The window is pinned to the same books
// (b1360-b1479), not to array positions: where a run's edges land depends on the real residuals
// beside it, so a positional window drifted onto different books every time a record was added or
// merged away (retiring 17 duplicate books moved it 8 places and the far edge came back 15 off,
// with the detector itself unchanged).
// Moved 2026-12-02 from b1313-b1432 to b1360-b1479: the old window sat mostly inside b1233-b1395, popular
// and children's fiction (Eragon, Twilight, Nancy Drew) whose idea density is genuinely ~5 under what its
// Fantasy/Sci-Fi tags predict, so the measured size was the plant plus that real offset (-12.4 on master,
// -13.4 once the Authors Pantheon bibliographies refitted the genre controls). Every window b300-b1880 was
// tried; this one, overlapping that stretch least, is measured at -10.2 with edges within 7 ids.
const books = JSON.parse(JSON.stringify(loaded.books));
const sorted = books.slice().sort((a, b) => C.idNum(a) - C.idNum(b));
const lo = sorted.findIndex(x => C.idNum(x) >= 1360), hi = sorted.findIndex(x => C.idNum(x) > 1479);
for (let i = lo; i < hi; i++) sorted[i].craft.ideaDensity = Math.max(0, sorted[i].craft.ideaDensity - 10);
const planted = C.flaggedRuns('books', books, 'craft.ideaDensity');
const hit = planted.find(r => r.to === sorted[hi - 1].id || r.from === sorted[lo].id ||
  (C.idNum({ id: r.from }) <= C.idNum(sorted[lo + 60]) && C.idNum({ id: r.to }) >= C.idNum(sorted[lo + 60])));
check('the planted run is flagged', !!hit, planted.map(r => r.from + '-' + r.to + ' ' + r.offset));
if (hit) {
  check('its edges land within 10 ids of the planted ones', Math.abs(hit.lo - lo) <= 10 && Math.abs(hit.hi - hi) <= 10,
    { found: [hit.from, hit.to], planted: [sorted[lo].id, sorted[hi - 1].id] });
  check('its size is measured within 2.5 points of the planted -10', Math.abs(hit.offset + 10) <= 2.5, hit.offset);
  check('it is not mistaken for a reviewed run', C.reviewFor(hit) === null, C.reviewFor(hit));
  for (let i = hit.lo; i < hit.hi; i++) sorted[i].craft.ideaDensity = Math.max(0, Math.min(100, Math.round(sorted[i].craft.ideaDensity - hit.offset)));
  const after = C.flaggedRuns('books', books, 'craft.ideaDensity').filter(r => !C.reviewFor(r));
  check('shifting it by its measured offset leaves nothing unreviewed flagged', after.length === 0, after.map(r => r.from + '-' + r.to + ' ' + r.offset));
}

console.log('\n=== composition: the review list ===');
check('every reviewed run says why', C.REVIEWED_RUNS.every(v => typeof v.why === 'string' && v.why.length > 20));
check('every verdict is corrected or real', C.REVIEWED_RUNS.every(v => v.verdict === 'corrected' || v.verdict === 'real'));
check('no reception field is ever corrected (RUBRIC.md: sourced, never judged)',
  C.REVIEWED_RUNS.every(v => v.verdict !== 'corrected' || C.JUDGED_FIELDS[v.section].includes(v.field)));

console.log(failures ? '\n' + failures + ' composition check(s) failed.\n' : '\nComposition checks passed.\n');
process.exit(failures ? 1 : 0);
