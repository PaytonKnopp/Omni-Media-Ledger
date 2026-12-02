#!/usr/bin/env node
/*
 * Recommendation quality, measured the way a person would judge it: hide some of their favorites
 * and see whether the engine finds them again.
 *
 * Two kinds of profile are measured, because an engine can be tuned to one person and fail the next:
 *
 *   PK Sample   a real person's profile (data/pk-sample.js): Gold, Silver and Bronze favorites, an
 *               owned shelf, ratings, hand-set boosts. Its favorites are split into 5 folds; each
 *               fold is hidden in turn.
 *   personas    the four cold-start profiles from scripts/cold-start-test.js -- a comedy lover, a
 *               family-drama viewer, a literary-fiction reader, a cosy-games player -- each only
 *               six to eight favorites, the state a stranger is in after onboarding. Each favorite
 *               is hidden in turn (leave-one-out), so the other five to seven must find it.
 *
 *   wider       thirteen more tastes (WIDER, below) -- horror to YA to an owned-only shelf -- tiered
 *               2 Gold / 3 Silver / Bronze the way people actually tier, each favorite hidden in turn,
 *               so the engine is never judged on only the profiles it might have been tuned to.
 *
 * One more profile is measured a different way. The cross-medium persona is a games-only player
 * whose eight favorites are strategy, exploration and RPG games, none of them horror. Their evidence
 * says nothing about atmospheric dread or ontological complexity -- a game's slots for those hold
 * immersion and systems complexity, other constructs (app/scoring.js constructOf) -- so their film
 * and book lists must not drift on those two from what the engine shows with no evidence at all.
 * Drift is the mean within-medium z of the top 50 untried films (books), minus the same for a blank
 * profile. Hidden-favorite tests cannot see this: they look for a favorite in the medium the persona
 * already uses. Before games' immersion was read as its own construct, this persona's films drifted
 * 1.76 SD toward dread and their books 1.15.
 *
 * Hiding a favorite removes every trace of it -- tier, rating, ownership -- and the real
 * scoring pass (recomputeProfileDerived, the same code the app runs) then ranks everything the
 * reduced profile has not tried. A good engine puts the hidden favorites near the top of that list,
 * far above where acclaim alone would put them.
 *
 * The rankers compared on the same candidates:
 *   engine    what the taste model learns from ratings, tiers and ownership alone (for the PK
 *             Sample, hand-set boosts removed -- nothing the person wrote down about the hidden
 *             titles' creators or genres)
 *   profile   the PK Sample as the person actually uses it, hand-set boosts included
 *   baseline  no personal evidence at all: the calibrated critical/audience/craft score, which is
 *             what everyone would see if the match were not personal
 *
 *   npm run rec-quality                     print the report (exits 1 if a check below fails)
 *   node scripts/rec-quality.js --json      print the raw numbers as JSON
 *
 * test/regression.js ("recommendation quality") runs the same measurement and the same CHECKS on
 * every pull request, so a change to the scoring is judged by a number, not by eyeballing one
 * profile's list.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { PROFILES: PERSONAS } = require('./cold-start-test.js');

const ROOT = path.resolve(__dirname, '..');
const FOLDS = 5;
const CASES = [{ name: 'PK Sample', folds: FOLDS }].concat(
  Object.keys(PERSONAS).map(name => ({ name, persona: true, profile: { silverTierIds: PERSONAS[name] } })));
const CROSS_MEDIUM = {
  name: 'immersive-games player, cross-medium',
  games: ['Outer Wilds', 'Factorio', 'Civilization IV', 'Crusader Kings III', 'Europa Universalis IV',
    "Baldur's Gate 3", 'The Witcher 3: Wild Hunt', 'Return of the Obra Dinn'],
  constructs: [['dread', 'atmospheric dread'], ['myst', 'ontological complexity']],
  media: [['movie', 'films'], ['book', 'books']],
  top: 50,
  maxDrift: 0.7,
};
/* Thirteen more tastes, so the engine is judged on more than one real profile and four personas it
   could have been tuned to. Each is eight to ten works a person with that taste would plausibly
   pick first, tiered the way people actually tier (two Gold, three Silver, the rest Bronze), and
   one holds only owned titles -- someone who has marked their shelf and tiered nothing. Several are
   deliberately NOT the acclaimed canon (romantic comedies, YA, airport thrillers), where acclaim
   alone is a poor guide. Leave-one-out, like the personas: each favorite hidden in turn. */
const WIDER = {
  horror: ['m38', 'm72', 'm24', 'm992', 'm763', 'm92', 'g13', 'b759'], // Halloween, The Exorcist, Hereditary, The Conjuring, Scream, It Follows, Silent Hill 2, The Exorcist (novel)
  crime: ['m172', 'm47', 'm175', 'm166', 'm186', 'm167', 't19', 't17'], // Goodfellas, Heat, The Departed, Pulp Fiction, Casino, Reservoir Dogs, The Sopranos, Breaking Bad
  animation: ['m278', 'm59', 'm229', 'm808', 'm236', 'm234', 'm224', 'm238'], // Toy Story, Spirited Away, Up, Finding Nemo, Totoro, Inside Out, Coco, Ratatouille
  'romantic comedy': ['m1272', 'm1273', 'm996', 'm1781', 'm1399', 'm1275', 'm1276', 'm1400'], // When Harry Met Sally, Notting Hill, The Notebook, The Proposal, Love Actually, Sleepless in Seattle, You've Got Mail, Bridget Jones
  'epic fantasy reader': ['b67', 'b69', 'b68', 'b23', 'b579', 'b72', 'b401', 'b19'], // A Game of Thrones, Mistborn, The Way of Kings, The Name of the Wind, The Eye of the World, Locke Lamora, Assassin's Apprentice, The Fellowship of the Ring
  'sci-fi reader': ['b52', 'b53', 'b54', 'b29', 'b55', 'b62', 'b1270', 'b1271'], // Dune, Foundation, Neuromancer, Hyperion, The Left Hand of Darkness, Ender's Game, The Martian, Project Hail Mary
  action: ['m245', 'm87', 'm231', 'm42', 'm88', 'm875', 'm1066', 'm1255'], // Die Hard, Fury Road, T2, Aliens, The Matrix, John Wick, Mission: Impossible, Speed
  'RPG player': ['g104', 'g201', 'g108', 'g83', 'g03', 'g01', 'g109', 'g62'], // Mass Effect, Dragon Age: Origins, Persona 5 Royal, Chrono Trigger, Dark Souls, Elden Ring, FFVII, The Witcher 3
  'prestige TV': ['t20', 't21', 't44', 't22', 't03', 't18', 't13', 't04'], // The Wire, Mad Men, Succession, Fargo, True Detective, Better Call Saul, Chernobyl, The Leftovers
  'YA reader': ['b1280', 'b1238', 'b1067', 'b1030', 'b1069', 'b1068', 'b1234', 'm1082'], // The Hunger Games, Twilight, Divergent, The Fault in Our Stars, Percy Jackson, The Maze Runner, Eragon, The Hunger Games (film)
  'thriller reader': ['b1183', 'b465', 'b829', 'b333', 'b860', 'b831', 'm165', 't195'], // Gone Girl, Dragon Tattoo, The Da Vinci Code, And Then There Were None, Big Little Lies, The Silent Patient, Gone Girl (film), Big Little Lies (series)
  'sci-fi across media': ['m88', 'm41', 'g104', 'b54', 't108', 'b52', 'm231', 'g01'], // The Matrix, Blade Runner, Mass Effect, Neuromancer, Cowboy Bebop, Dune, T2, Elden Ring
  'crime, owned only': { owned: ['m172', 'm47', 'm175', 'm166', 'm186', 'm167', 't19', 't17', 'm243', 't22'] }, // the crime list plus Fargo (film and series), shelved, nothing tiered
};

/* Runs in the page. Mutates the live profile in memory only (never storage) and restores it. */
function evalInPage(opts) {
  const P = window.PERSONAL_PROFILE;
  const byId = window.byId;
  const all = window.ALL;
  const clone = o => JSON.parse(JSON.stringify(o));
  const original = clone(P);
  const setProfile = p => {
    Object.keys(P).forEach(k => { delete P[k]; });
    Object.assign(P, clone(p));
    window.recomputeProfileDerived();
  };
  const BOOSTS = ['creatorBoost', 'bookCreatorBoost', 'genreBoost', 'vibeBoost'];
  const hasBoosts = p => BOOSTS.some(k => p[k] && Object.keys(p[k]).length);
  const noBoosts = p => { const q = clone(p); BOOSTS.forEach(k => { delete q[k]; }); return q; };
  const without = (p, held) => {
    const q = clone(p), h = new Set(held);
    ['declaredGoatIds', 'silverTierIds', 'bronzeTierIds', 'ownedGameIds'].forEach(k => { if (q[k]) q[k] = q[k].filter(id => !h.has(id)); });
    ['ratings', 'ownedMedia', 'ownedBooksExtra'].forEach(k => { if (q[k]) held.forEach(id => { delete q[k][id]; }); });
    return q;
  };
  // The legacy "every book up to this id is owned" rule cannot leave one title out, so it is
  // expanded into explicit entries first -- the same ownership, one id at a time.
  const expandCeiling = p => {
    if (!p.ownedBookIdCeiling) return p;
    p.ownedBooksExtra = p.ownedBooksExtra || {};
    all.forEach(x => {
      if (x.kind === 'book' && parseInt(x.id.slice(1), 10) <= p.ownedBookIdCeiling && !p.ownedBooksExtra[x.id]) p.ownedBooksExtra[x.id] = 'Owned';
    });
    p.ownedBookIdCeiling = 0;
    return p;
  };
  const snapshot = () => new Map(all.map(x => [x.id, x.gm]));
  // A candidate list in the order a recommendation list reads it: match first, then the overall
  // score, then id so the order is deterministic. (Breaking ties on the unrounded score behind the
  // whole number shown instead of on acclaim was measured and scored no better.)
  const ranksOf = (pool, gm, held) => {
    const order = pool.slice().sort((a, b) => (gm.get(b) - gm.get(a)) || (byId.get(b).ovr - byId.get(a).ovr) || (a < b ? -1 : 1));
    const at = new Map(order.map((id, i) => [id, i + 1]));
    return held.map(id => at.get(id));
  };

  const out = [];
  try {
    // With no evidence the score is the same for every case and fold: compute it once.
    setProfile({});
    const baselineGm = snapshot();
    // Cross-medium drift: a games-only persona's film and book lists against a blank profile's.
    const cm = opts.cross, zMean = (list, kind, f) => {
      const v = all.filter(x => x.kind === kind && typeof x[f] === 'number').map(x => x[f]);
      const m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length) || 1;
      return list.reduce((a, x) => a + (x[f] - m) / sd, 0) / list.length;
    };
    const topOf = kind => all.filter(x => x.kind === kind && !x.owned && !x.goat && !x.silver && !x.bronze && x.myRating == null)
      .sort((a, b) => (b.gm - a.gm) || (b.ovr - a.ovr) || (a.id < b.id ? -1 : 1)).slice(0, cm.top);
    const blankTops = Object.fromEntries(cm.media.map(([k]) => [k, topOf(k)]));
    const cmIds = cm.games.map(t => all.find(x => x.kind === 'game' && x.title === t)).filter(Boolean).map(x => x.id);
    setProfile({ silverTierIds: cmIds });
    var cross = { name: cm.name, favorites: cmIds.length, rows: [] };
    cm.media.forEach(([k, label]) => {
      const mine = topOf(k);
      cm.constructs.forEach(([f, cname]) => {
        const b = zMean(blankTops[k], k, f), p = zMean(mine, k, f);
        cross.rows.push({ medium: label, construct: cname, blank: +b.toFixed(3), persona: +p.toFixed(3), drift: +(p - b).toFixed(3) });
      });
    });
    opts.cases.forEach(c => {
      const base = c.profile ? clone(c.profile) : expandCeiling(clone(original));
      const favorites = [].concat(base.declaredGoatIds || [], base.silverTierIds || [], base.bronzeTierIds || [])
        .filter((id, i, a) => byId.get(id) && a.indexOf(id) === i).sort();
      const folds = Math.min(c.folds || favorites.length, favorites.length);
      const names = hasBoosts(base) ? ['engine', 'profile', 'baseline'] : ['engine', 'baseline'];
      const raw = {};
      names.forEach(n => { raw[n] = { ranks: [], pcts: [], ndcg: [] }; });
      let poolTotal = 0;
      for (let f = 0; f < folds; f++) {
        const held = favorites.filter((_, i) => i % folds === f);
        const reduced = without(base, held);
        setProfile(reduced);
        // The candidates: everything the reduced profile has not already tried -- what a
        // recommendation list is drawn from. Fixed per fold, so every ranker faces the same list.
        const pool = all.filter(x => !x.owned && !x.goat && !x.silver && !x.bronze && x.myRating == null).map(x => x.id);
        poolTotal += pool.length;
        const scores = { baseline: baselineGm };
        if (names.includes('profile')) { scores.profile = snapshot(); setProfile(noBoosts(reduced)); }
        scores.engine = snapshot();
        names.forEach(n => {
          const ranks = ranksOf(pool, scores[n], held);
          ranks.forEach(r => { raw[n].ranks.push(r); raw[n].pcts.push(r / pool.length * 100); });
          // Binary-relevance NDCG@100 for this fold: its hidden titles against an ideal list that
          // puts exactly those first.
          const dcg = ranks.filter(r => r <= 100).reduce((s, r) => s + 1 / Math.log2(r + 1), 0);
          let idcg = 0;
          for (let i = 1; i <= Math.min(ranks.length, 100); i++) idcg += 1 / Math.log2(i + 1);
          raw[n].ndcg.push(idcg ? dcg / idcg : 0);
        });
      }
      out.push({ name: c.name, persona: !!c.persona, favorites: favorites.length, folds, candidates: Math.round(poolTotal / folds), raw });
    });
    // The wider tastes: each favorite hidden in turn, the rest tiered 2 Gold / 3 Silver / Bronze
    // (or, for an owned-only list, shelved), the hidden one ranked among everything untried.
    var wider = [];
    Object.keys(opts.wider).forEach(name => {
      const spec = opts.wider[name], ownedOnly = !Array.isArray(spec);
      const ids = (ownedOnly ? spec.owned : spec).filter(id => byId.get(id));
      const raw = { ranks: [], pcts: [], ndcg: [] };
      ids.forEach(held => {
        const keep = ids.filter(id => id !== held), p = {};
        if (ownedOnly) {
          p.ownedMedia = {}; p.ownedGameIds = []; p.ownedBooksExtra = {};
          keep.forEach(id => { const k = byId.get(id).kind; if (k === 'game') p.ownedGameIds.push(id); else if (k === 'book') p.ownedBooksExtra[id] = 'Owned'; else p.ownedMedia[id] = 'Blu-ray'; });
        } else {
          p.declaredGoatIds = keep.slice(0, 2); p.silverTierIds = keep.slice(2, 5); p.bronzeTierIds = keep.slice(5);
        }
        setProfile(p);
        const pool = all.filter(x => !x.owned && !x.goat && !x.silver && !x.bronze && x.myRating == null).map(x => x.id);
        const r = ranksOf(pool, snapshot(), [held])[0];
        raw.ranks.push(r); raw.pcts.push(r / pool.length * 100); raw.ndcg.push(r <= 100 ? 1 / Math.log2(r + 1) : 0);
      });
      wider.push({ name, ownedOnly, favorites: ids.length, raw });
    });
  } finally {
    setProfile(original);
  }
  return { cases: out, cross, wider };
}

function summarize(raw) {
  const r = raw.ranks.slice().sort((a, b) => a - b), n = r.length;
  const hit = k => +(r.filter(x => x <= k).length / n).toFixed(3);
  // The same questions asked as a share of the candidate pool, so a floor means the same thing at
  // 5,000 titles and at 10,000 (see FLOOR_PCT).
  const p = raw.pcts.slice().sort((a, b) => a - b);
  return {
    hitTop2Pct: +(p.filter(x => x <= 2).length / n).toFixed(3),
    medianPct: +p[Math.floor(n / 2)].toFixed(2),
    hidden: n,
    hitAt25: hit(25), hitAt100: hit(100), hitAt250: hit(250),
    medianRank: r[Math.floor(n / 2)],
    meanPercentile: +(raw.pcts.reduce((s, x) => s + x, 0) / n).toFixed(1),
    ndcgAt100: +(raw.ndcg.reduce((s, x) => s + x, 0) / raw.ndcg.length).toFixed(3),
  };
}

/* Every measured case summarized, plus the personas pooled into one row (six to eight hidden titles
   each are too few to judge alone; twenty-eight together are not). */
async function measure(page) {
  const measured = await page.evaluate(evalInPage, { cases: CASES, cross: CROSS_MEDIUM, wider: WIDER });
  const cases = measured.cases, cross = measured.cross;
  const widerPooled = { ranks: [], pcts: [], ndcg: [] };
  measured.wider.forEach(w => ['ranks', 'pcts', 'ndcg'].forEach(k => { widerPooled[k].push.apply(widerPooled[k], w.raw[k]); }));
  const wider = measured.wider.map(w => ({ name: w.name, ownedOnly: w.ownedOnly, favorites: w.favorites, summary: summarize(w.raw) }))
    .concat([{ name: 'wider tastes, pooled', pooled: true, favorites: widerPooled.ranks.length, summary: summarize(widerPooled) }]);
  const pooledRaw = {};
  cases.filter(c => c.persona).forEach(c => {
    Object.keys(c.raw).forEach(n => {
      const p = pooledRaw[n] || (pooledRaw[n] = { ranks: [], pcts: [], ndcg: [] });
      ['ranks', 'pcts', 'ndcg'].forEach(k => { p[k].push.apply(p[k], c.raw[n][k]); });
    });
  });
  const rows = cases.map(c => ({ name: c.name, persona: c.persona, favorites: c.favorites, folds: c.folds, candidates: c.candidates,
    summary: Object.fromEntries(Object.keys(c.raw).map(n => [n, summarize(c.raw[n])])) }));
  rows.push({ name: 'personas, pooled', pooled: true, favorites: cases.filter(c => c.persona).reduce((s, c) => s + c.favorites, 0),
    summary: Object.fromEntries(Object.keys(pooledRaw).map(n => [n, summarize(pooledRaw[n])])) });
  return { cases: rows, cross, wider };
}

/* The floors are shares of the candidate pool, not ranks. A rank floor ("in the top 100") gets
   harder for the same quality as the library grows -- at 10,000 titles the same taste match ranks
   about twice as far down -- so rank floors would start failing from growth alone and invite
   loosening them or retuning to pass. Each was restated at or below its old rank at today's pool
   size (~4,804 candidates for the PK Sample, ~4,990 for the personas), so none is looser today:
     top 100 of ~4,804 / ~4,990   ->  top 2%     (96 / 99.8 titles)
     PK median rank <= 130        ->  2.7%       (129.7)
     persona median rank <= 320   ->  6.4%       (319.3)
   Restated 2026-12-02, persona median 6.4% -> 7.0%: the pantheon filmographies added 628 films,
   some 160 of them comedies (Wilder, Hawks, Allen, Lubitsch-era screwball). The comedy lover's
   median hidden favorite went 5.9% -> 6.7% (rank 298 of 5,042 -> 382 of 5,670), and every new
   title above it is an acclaimed comedy interleaving with the corpus's own at equal standing
   (Love and Death and One, Two, Three at 93 beside Some Like It Hot and Airplane!; Sleeper and
   Bananas at 92 beside His Girl Friday and Duck Soup). That is the 8-title persona limit
   DATA_RUNBOOK.md Phase E2 names -- its modern favorites trail hundreds of well-liked comedies --
   met by more of them, not a ranking defect; the other three personas did not move.
   Tightened 2026-12-02 after the engine itself improved (synonym genres learned once, under-
   represented features halved, learned era and medium, creator weight 13 -> 17): the PK Sample's
   median went 2.24% -> 1.41% and its top-2% share 48% -> 56%, the comedy lover's median 6.4% ->
   5.2%. PK median floor 2.7% -> 2.0%, persona median 7.0% -> 6.0% (below the 6.4% it was loosened
   from), and the wider tastes below got floors of their own.
   Tightened again 2026-12-02 for fine tags (data/fine-tags.js, NOTES.md Phase 56): the PK Sample's
   top-2% share 56% -> 61% and median 1.41% -> 1.26%; the wider tastes' top-2% share 81% -> 85% and
   mean 2.1% -> 1.8%, the YA reader's median 4.6% -> 1.2%. PK top-2% floor 50% -> 55%, wider top-2%
   75% -> 80%, wider mean 2.6% -> 2.2%, every wider median 6% -> 3%. The comedy lover gave back
   5.2% -> 5.7%, inside its floor: TMDB's mood keywords ("hilarious", "cheerful") lift every comedy
   alike, and its eight favorites cannot tell them apart. */
const FLOOR_PCT = { top: 2, pkMedian: 2.0, personaMedian: 6.0, widerMedian: 3.0 };

/* What "the engine works" means, as checks. Floors sit a little under what the engine measures
   today (see the report), so a deliberate tuning change has room to move but a regression that
   loses a real share of the hidden favorites fails. Lower mean percentile is better: 5% means the
   average hidden favorite was in the top twentieth of everything untried. */
const CHECKS = [
  ['PK Sample: the engine finds at least 55% of hidden favorites in the top 2% of what is untried (baseline 18%)',
    m => row(m, 'PK Sample').engine.hitTop2Pct >= 0.55],
  ['PK Sample: the engine\'s median hidden favorite ranks in the top 2% of what is untried (baseline ~10%)',
    m => row(m, 'PK Sample').engine.medianPct <= FLOOR_PCT.pkMedian],
  ['PK Sample: hand-set boosts, used as the person uses them, do not make the ranking worse',
    m => row(m, 'PK Sample').profile.meanPercentile <= row(m, 'PK Sample').engine.meanPercentile],
  ['personas: from their other five to seven favorites, at least 58% of hidden ones land in the top 2% (baseline 18%)',
    m => row(m, 'personas, pooled').engine.hitTop2Pct >= 0.58],
  ['personas: the average hidden favorite lands in the top 3% of ~6,000 untried titles (baseline 23%)',
    m => row(m, 'personas, pooled').engine.meanPercentile <= 3],
  ['every persona: the typical hidden favorite ranks in the top 6% of what is untried (the comedy lover, the hardest, was ~9% before closeness and acclaim weighting)',
    m => m.cases.filter(c => c.persona).every(c => c.summary.engine.medianPct <= FLOOR_PCT.personaMedian)],
  ['every profile: the engine ranks hidden favorites far above acclaim alone (mean percentile at most half the baseline\'s)',
    m => m.cases.every(c => c.summary.engine.meanPercentile <= c.summary.baseline.meanPercentile / 2)],
  ['wider tastes: from the rest of their list, at least 80% of thirteen tastes\' hidden favorites land in the top 2% of what is untried',
    m => wrow(m, 'wider tastes, pooled').hitTop2Pct >= 0.80],
  ['wider tastes: the average hidden favorite lands in the top 2.2% of what is untried',
    m => wrow(m, 'wider tastes, pooled').meanPercentile <= 2.2],
  ['every wider taste, the owned-only shelf included: the typical hidden favorite ranks in the top ' + FLOOR_PCT.widerMedian + '% of what is untried',
    m => m.wider.filter(w => !w.pooled).every(w => w.summary.medianPct <= FLOOR_PCT.widerMedian)],
  ['cross-medium: a games-only player\'s films and books drift no more than ' + CROSS_MEDIUM.maxDrift +
    ' SD from a blank profile\'s on atmospheric dread and ontological complexity, which their evidence says nothing about',
    m => m.cross.favorites === CROSS_MEDIUM.games.length && m.cross.rows.length === 4 && m.cross.rows.every(r => Math.abs(r.drift) <= CROSS_MEDIUM.maxDrift)],
];
function row(m, name) { return m.cases.find(c => c.name === name).summary; }
function wrow(m, name) { return m.wider.find(w => w.name === name).summary; }
function verdicts(m) { return CHECKS.map(([label, ok]) => ({ label, ok: !!ok(m) })); }

function report(m, opts) {
  const lines = ['Recommendation quality -- favorites hidden and looked for among everything untried', ''];
  lines.push('profile / ranker              hidden  hit@25  hit@100  hit@250  median rank  mean pctile  ndcg@100  top 2%  med pctile');
  m.cases.forEach(c => {
    const head = c.pooled ? c.name : c.name + ' (' + c.favorites + ' favorites, ' + (c.folds === c.favorites ? 'leave-one-out' : c.folds + ' folds') + ', ~' + c.candidates + ' candidates)';
    lines.push(head);
    Object.keys(c.summary).forEach(k => {
      const s = c.summary[k];
      lines.push(('  ' + k).padEnd(30) + String(s.hidden).padStart(7) + String(s.hitAt25).padStart(8) + String(s.hitAt100).padStart(9) +
        String(s.hitAt250).padStart(9) + String(s.medianRank).padStart(13) + (s.meanPercentile + '%').padStart(13) + String(s.ndcgAt100).padStart(10) +
        String(s.hitTop2Pct).padStart(8) + (s.medianPct + '%').padStart(12));
    });
  });
  lines.push('');
  lines.push('wider tastes, engine only (leave-one-out; 2 Gold / 3 Silver / Bronze, or shelved)');
  m.wider.forEach(w => {
    const sm = w.summary;
    lines.push(('  ' + w.name + (w.pooled ? '' : ' (' + w.favorites + ')')).padEnd(30) + String(sm.hidden).padStart(7) + String(sm.hitAt25).padStart(8) + String(sm.hitAt100).padStart(9) +
      String(sm.hitAt250).padStart(9) + String(sm.medianRank).padStart(13) + (sm.meanPercentile + '%').padStart(13) + String(sm.ndcgAt100).padStart(10) +
      String(sm.hitTop2Pct).padStart(8) + (sm.medianPct + '%').padStart(12));
  });
  lines.push('');
  lines.push(m.cross.name + ' (' + m.cross.favorites + ' favorites): top ' + CROSS_MEDIUM.top + ' untried, mean within-medium z');
  lines.push('  list / construct                         blank  persona    drift');
  m.cross.rows.forEach(r => lines.push(('  ' + r.medium + ' / ' + r.construct).padEnd(38) + String(r.blank).padStart(9) +
    String(r.persona).padStart(9) + String(r.drift).padStart(9)));
  if (!(opts && opts.table)) {
    lines.push('');
    verdicts(m).forEach(v => lines.push((v.ok ? '  ok   - ' : '  FAIL - ') + v.label));
  }
  return lines.join('\n');
}

module.exports = { measure, report, verdicts, CASES };

if (require.main === module) {
  (async () => {
    const { chromium } = require('playwright-core');
    const candidates = ['/opt/pw-browsers', path.join(require('os').homedir(), '.cache', 'ms-playwright')];
    let executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
    for (const b of candidates) {
      if (executablePath || !fs.existsSync(b)) continue;
      for (const d of fs.readdirSync(b)) {
        const p = path.join(b, d, 'chrome-linux', 'chrome');
        if (d.startsWith('chromium') && fs.existsSync(p)) { executablePath = p; break; }
      }
    }
    const browser = await chromium.launch(executablePath ? { executablePath } : {});
    let failed;
    try {
      const page = await browser.newPage();
      // Local-only: never talk to a real cloud project from a measurement script.
      await page.route('**/supabase-js*/**', r => r.abort());
      await page.goto('file://' + path.join(ROOT, 'index.html'));
      await page.waitForSelector('#onboardSample', { state: 'visible', timeout: 60000 });
      await page.click('#onboardSample');
      await page.waitForFunction(() => window.ALL && window.recomputeProfileDerived && document.querySelector('.cardHead[data-id]'), null, { timeout: 60000 });
      const t0 = Date.now();
      const m = await measure(page);
      failed = verdicts(m).some(v => !v.ok);
      console.log(process.argv.includes('--json') ? JSON.stringify(m, null, 2) : report(m) + '\n\n(' + ((Date.now() - t0) / 1000).toFixed(1) + 's)');
    } finally {
      await browser.close();
    }
    process.exit(failed ? 1 : 0);
  })().catch(e => { console.error(e); process.exit(1); });
}
