// VIEW 5 · PAN-CREATOR ARCHIVES, extracted out of initApp() in ledger-app.js.
//
// directorsPantheon/authorsPantheon/gamingAuteurs are already globals (data/creators.js, loaded
// before this file), and esc/KM/themeColor are already globals (app/cards.js). The corpus (ALL)
// and the DOM helpers ($/$$) are declared inside initApp(), so worksFor/creatorCard/renderCreators
// take them as explicit parameters instead of closing over them. state is only read by
// renderCreators (for the active tab/search/sort), so it is the one that takes it.
'use strict';

// Creator works are ranked by the personal GOAT Match (gm), the same number as the ring on every
// Controller card, tie-broken exactly like the Controller's GOAT Match sort (SORTS.gm), then year
// and title so the order is stable. creatorTaste is wired to tasteBasis() by initApp(): it says
// whether the number is a real personal match or just the generic score (nothing personal yet).
var creatorTaste=null;
function creatorPersonal(){try{return creatorTaste?!!creatorTaste().personal:true;}catch(e){return true;}}
function matchWordC(){return creatorPersonal()?'Match':'Score';}
function worksFor(name,ALL){return ALL.filter(x=>x.creator.includes(name)).sort((a,b)=>(b.gm-a.gm)||((b.myRating==null?-1:b.myRating)-(a.myRating==null?-1:a.myRating))||((b.gmAlgo||0)-(a.gmAlgo||0))||(b.crit-a.crit)||(b.year-a.year)||a.title.localeCompare(b.title));}
// A creator's headline match: the mean of their top three ledger works (all of them if fewer).
// A plain average over every entry punishes a prolific creator for their weaker films and lets a
// single high-scoring work outrank a deep body of favorites; the top three reads as "how much of
// this person's work do I love". worksFor is already sorted best-first.
function topMatchFor(name,ALL){const t=worksFor(name,ALL).slice(0,3);return t.length?(t.reduce(function(s,w){return s+w.gm;},0)/t.length):-1;}
function creatorCard(c,tab,ALL){const isDir=tab===true||tab==='directors';const isAuthor=tab==='authors';const isAuteur=tab==='auteurs'||tab===false;const works=worksFor(c.name,ALL);const accent=isDir?'#a78bfa':(isAuthor?'#4ade80':'#fbbf24');
 const frontLabel=isDir?'Director · Pantheon':(isAuthor?'Author · Pantheon':'Gaming Auteur');
 const sigField=isAuteur?c.designPhilosophy:c.visualSignature;
 const backSigLabel=isDir?'Visual Signature':(isAuthor?'Prose & Vision':'Design Philosophy');
 const ownedN=works.filter(function(w){return w.owned;}).length;
 const ownedPct=works.length?Math.round(ownedN/works.length*100):0;
  const countNode=works.length
  ?'<div class="text-2xl font-extrabold leading-none goatJump cursor-pointer" data-q="'+esc(c.name)+'" title="View all of '+esc(c.name)+'’s works in the Global Controller" style="color:'+accent+'">'+works.length+'</div>'
  :'<div class="text-2xl font-extrabold leading-none" style="color:'+accent+'">'+works.length+'</div>';
 const front='<div class="flip-face absolute inset-0 panel p-4 flex flex-col">'
  +'<div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="lbl">'+frontLabel+'</div><div class="text-[15px] font-bold text-slate-50 mt-1 leading-tight">'+esc(c.name)+'</div></div>'
  +'<div class="text-right shrink-0">'+countNode+'<div class="lbl mt-1">on ledger</div></div></div>'
  +'<div class="flex flex-wrap gap-1.5 mt-3">'+c.activeEras.map(e=>/Present$/.test(e)?'<span class="chip" title="Active career — still working today"><span style="color:#7dd3fc">●</span> '+esc(e)+'</span>':'<span class="chip" title="Active career">'+esc(e)+'</span>').join('')+careerChip(c)+'</div>'
  +(works.length?'<div class="mt-3" title="'+ownedN+' of '+works.length+' ledger works owned ('+ownedPct+'%)"><div class="flex items-baseline justify-between gap-2 text-[10.5px] leading-none"><span class="tabular-nums text-slate-400"><span class="text-[13px] font-bold" style="color:'+(ownedN?'#34d399':'#64748b')+'">'+ownedN+'</span><span class="text-slate-500">/'+works.length+'</span> owned'+(ownedN===works.length?' <span class="text-emerald-400">◆ complete</span>':'')+'</span><span class="tabular-nums font-semibold text-slate-300">'+ownedPct+'%</span></div><div class="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5"><div style="width:'+ownedPct+'%;height:100%;border-radius:inherit;background:linear-gradient(90deg,'+accent+'99,'+accent+')"></div></div><div class="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-500 min-w-0" title="'+(creatorPersonal()?'Your highest match':'Highest overall score')+' among this creator\u2019s ledger works: '+esc(works[0].title)+' ('+works[0].gm+'/100)"><span class="shrink-0">Best '+matchWordC().toLowerCase()+'</span><span class="goatJump cursor-pointer truncate text-slate-300 hover:text-teal-300 min-w-0" data-q="'+esc(works[0].title)+'">'+esc(works[0].title)+'</span><span class="ml-auto shrink-0 tabular-nums font-semibold" style="color:'+(works[0].goat?'#fbbf24':'#cbd5e1')+'">'+(works[0].goat?'\u2605 ':'')+works[0].gm+'</span></div></div>':'')
  +'<p class="text-[11px] text-slate-400 mt-3 leading-relaxed clamp4">'+esc(sigField)+'</p>'
  +'<div class="mt-auto pt-2 flex items-center justify-between text-[9px] tracking-[.22em] uppercase text-slate-600"><span>Click to flip &#10227;</span>'+(works.length?'<span class="goatJump cursor-pointer hover:text-teal-400 normal-case tracking-normal" data-q="'+esc(c.name)+'" title="View all of '+esc(c.name)+'’s works in the Global Controller">View in Controller →</span>':'')+'</div></div>';
 const back='<div class="flip-face flip-back absolute inset-0 panel p-4 flex flex-col" style="border-color:'+accent+'40">'
  +'<div class="lbl">'+backSigLabel+'</div>'
  +'<p class="text-[10.5px] text-slate-300 mt-1 leading-relaxed">'+esc(sigField)+'</p>'
  +'<div class="lbl mt-2">Core Themes</div><div class="flex flex-wrap gap-1 mt-1">'+c.primaryThemes.slice().sort((a,b)=>a.localeCompare(b)).map(t=>{const tc=themeColor(t);return '<span class="chip" style="color:'+tc+';background:'+tc+'1f;border-color:'+tc+'66;font-weight:600">'+esc(t)+'</span>';}).join('')+'</div>'
  +'<div class="flex items-center justify-between mt-2"><div class="lbl">Ledger Entries ('+works.length+')</div>'+(works.length?'<div class="flex items-center gap-2 pr-1 sgutter-h"><span class="lbl w-7 text-center" title="Critics\u2019 score (an estimate for most works)">Crit</span><span class="lbl w-9 text-center whitespace-nowrap" title="Ranked highest to lowest by '+(creatorPersonal()?'your GOAT Match':'overall score')+'">'+matchWordC()+'</span></div>':'')+'</div>'
  +'<div class="mt-1 flex-1 overflow-y-auto pr-1 space-y-1 sgutter">'+(works.length?works.map(w=>{const k=KM[w.kind];
    return '<div class="flex items-center gap-2 text-[11px] goatJump cursor-pointer hover:bg-slate-800/30 rounded px-1 -mx-1" data-q="'+esc(w.title)+'" title="Open '+esc(w.title)+' in the Global Controller'+(w.owned?' · Owned':'')+'"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span><span class="flex-1 truncate text-slate-200 hover:text-teal-300">'+esc(w.title)+'</span>'+(w.owned?'<span class="text-emerald-400" title="Owned">◆</span>':'')+'<span class="text-slate-500 tabular-nums">'+w.year+'</span><span class="text-slate-600 tabular-nums w-7 text-center" title="Critics\u2019 score ~'+w.crit+'/100 (estimate)">~'+w.crit+'</span><span class="tabular-nums font-semibold w-9 text-center" style="color:'+(w.goat?'#fbbf24':k.c)+'" title="'+(w.goat?'Match '+w.gm+'/100 \u2014 one of your Gold favorites':(creatorPersonal()?'Your match: ':'Overall score: ')+w.gm+'/100')+'">'+(w.goat?'\u2605':'')+w.gm+'</span></div>';}).join(''):'<div class="text-[11px] text-slate-500">No direct credits indexed.</div>')+'</div></div>';
 return '<div class="flip h-[300px] select-none cursor-pointer" role="button" tabindex="0" aria-label="Flip card for '+esc(c.name)+'"><div class="flip-inner">'+front+back+'</div></div>';
}
const CREATOR_TOTAL=directorsPantheon.length+authorsPantheon.length+gamingAuteurs.length;

// ---- Career status ----
// "Working today" reads activeEras (an era ending in "Present"); "In their prime" reads the curated
// peakEra (a peak still running, i.e. ending in "Present"). Prime is a subset of working, so the
// two live in one Career control rather than two checkboxes that could contradict each other.
// "Legacy" is everyone whose career has closed. validate-corpus.js checks both spans.
function eraSpan(s){var m=/^(\d{4})–(\d{4}|Present)$/.exec(s||'');return m?{from:+m[1],to:m[2]==='Present'?Infinity:+m[2]}:null;}
function careerOf(c){
 var eras=(c.activeEras||[]).map(eraSpan).filter(Boolean);
 var working=eras.some(function(e){return e.to===Infinity;});
 var peak=eraSpan(c.peakEra);
 var prime=working&&!!peak&&peak.to===Infinity;
 return {working:working,prime:prime,status:prime?'prime':(working?'working':'legacy'),
  debut:eras.length?Math.min.apply(null,eras.map(function(e){return e.from;})):0,peakEra:c.peakEra||''};
}
const CAREER_RANK={prime:0,working:1,legacy:2};
// The peak-era chip on a card's front: gold "★ In their prime" while the peak is still running,
// a quiet "Peak YYYY–YYYY" otherwise.
function careerChip(c){
 var car=careerOf(c);if(!car.peakEra)return '';
 if(car.prime)return '<span class="chip" style="color:#fbbf24;border-color:#fbbf2466;background:#fbbf241a;font-weight:600" title="In their prime: peak era '+esc(car.peakEra)+', still running">★ In their prime</span>';
 return '<span class="chip" style="color:#94a3b8" title="Peak era: the run of their most acclaimed work">Peak '+esc(car.peakEra)+'</span>';
}

// ---- Per-creator numbers ----
// Every sort and filter reads the same handful of numbers. They are cached per creator for the
// length of one render (renderCreators clears the cache first, so ownership changes made since
// the last render are always picked up), instead of re-filtering the corpus in every comparator.
var creatorStatsCache=new Map();
function creatorStats(c,ALL){
 var hit=creatorStatsCache.get(c);if(hit)return hit;
 var works=worksFor(c.name,ALL);
 var owned=works.filter(function(w){return w.owned;}).length;
 var car=careerOf(c);
 var s={works:works.length,owned:owned,unowned:works.length-owned,pct:works.length?owned/works.length:0,
  top:topMatchFor(c.name,ALL),career:car.status,debut:car.debut};
 creatorStatsCache.set(c,s);return s;
}

// ---- Sorts ----
// Each comparator compares one key, so a primary sort and a "then by" compose cleanly; anything
// still tied falls back to the curated order (Array.prototype.sort is stable).
function hasKey(o,k){return typeof k==='string'&&Object.prototype.hasOwnProperty.call(o,k);}
const CREATOR_SORTS={
 works:function(a,b){return b.works-a.works;},
 owned:function(a,b){return b.owned-a.owned;},
 ownedpct:function(a,b){return b.pct-a.pct;},
 unowned:function(a,b){return b.unowned-a.unowned;},
 rating:function(a,b){return b.top-a.top;},
 career:function(a,b){return CAREER_RANK[a.career]-CAREER_RANK[b.career];},
 recent:function(a,b){return b.debut-a.debut;},
 default:function(){return 0;},
 az:null
};
function sortCreatorPairs(pairs,sortMode,ALL,thenMode){
 var keys=[sortMode,thenMode].filter(function(k,i,arr){return k&&hasKey(CREATOR_SORTS,k)&&arr.indexOf(k)===i;});
 return pairs.slice().sort(function(a,b){
  for(var i=0;i<keys.length;i++){
   var k=keys[i];
   var d=k==='az'?a[0].name.localeCompare(b[0].name):CREATOR_SORTS[k](creatorStats(a[0],ALL),creatorStats(b[0],ALL));
   if(d)return d;
  }
  return 0;
 });
}

// ---- Filters ----
// Career and Collection are independent facets that stack: "In their prime" + "Still to collect",
// sorted by Most owned, is one view. Each facet's option counts are taken with the OTHER facet
// applied, so a count always says how many cards picking that option would show.
const CREATOR_COLLECTION={
 all:{label:'Any collection status',test:function(){return true;}},
 ledger:{label:'Has ledger works',test:function(s){return s.works>0;}},
 some:{label:'◆ Own at least one',test:function(s){return s.owned>0;}},
 none:{label:'Own none yet',test:function(s){return s.works>0&&s.owned===0;}},
 incomplete:{label:'Still to collect',test:function(s){return s.unowned>0;}},
 complete:{label:'◆ Complete set',test:function(s){return s.works>0&&s.unowned===0;}}
};
const CREATOR_CAREER={
 all:function(){return true;},
 working:function(s){return s.career!=='legacy';},
 prime:function(s){return s.career==='prime';},
 legacy:function(s){return s.career==='legacy';}
};
function creatorFacets(state){
 // Unknown values (a hand-edited or stale URL) read as "all" rather than hiding every card.
 return {career:hasKey(CREATOR_CAREER,state.creatorCareer)?state.creatorCareer:'all',own:hasKey(CREATOR_COLLECTION,state.creatorOwn)?state.creatorOwn:'all'};
}
function filterCreatorPairs(pairs,state,ALL,skip){
 var f=creatorFacets(state);
 var career=skip==='career'?'all':f.career,own=skip==='own'?'all':f.own;
 if(career==='all'&&own==='all')return pairs;
 return pairs.filter(function(p){var s=creatorStats(p[0],ALL);return CREATOR_CAREER[career](s)&&CREATOR_COLLECTION[own].test(s);});
}
function creatorFiltersActive(state){var f=creatorFacets(state);return f.career!=='all'||f.own!=='all';}
function creatorViewCustomized(state){
 return creatorFiltersActive(state)||(!!state.creatorThen&&state.creatorThen!=='none')||(!!state.creatorSort&&state.creatorSort!=='works');
}

// Paint the facet controls: per-option counts on the Career buttons and Collection options, the
// per-tab "n/50" on the pantheon tabs while a filter narrows them, and the Reset button.
function paintCreatorControls(state,pool,ALL,$,$$){
 var f=creatorFacets(state);
 var careerPool=filterCreatorPairs(pool,state,ALL,'career').map(function(p){return creatorStats(p[0],ALL);});
 $$('#creatorCareerSeg button').forEach(function(b){
  var k=b.dataset.career,on=k===f.career;
  b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');
  var c=b.querySelector('.crN');if(c&&hasKey(CREATOR_CAREER,k))c.textContent=careerPool.filter(CREATOR_CAREER[k]).length;
 });
 var ownSel=$('#creatorOwnSel');
 if(ownSel){
  var ownPool=filterCreatorPairs(pool,state,ALL,'own').map(function(p){return creatorStats(p[0],ALL);});
  Array.from(ownSel.options).forEach(function(o){var d=hasKey(CREATOR_COLLECTION,o.value)&&CREATOR_COLLECTION[o.value];if(d)o.textContent=d.label+(o.value==='all'?'':' ('+ownPool.filter(d.test).length+')');});
  ownSel.value=f.own;
 }
 var sel=$('#creatorSortSel');if(sel)sel.value=hasKey(CREATOR_SORTS,state.creatorSort)?state.creatorSort:'works';
 var then=$('#creatorThenSel');
 if(then){
  then.value=hasKey(CREATOR_SORTS,state.creatorThen)?state.creatorThen:'none';
  // "Then by" the same key as the primary sort would do nothing, so it is not offered.
  Array.from(then.options).forEach(function(o){o.disabled=o.value!=='none'&&o.value===state.creatorSort;});
 }
 var rb=$('#creatorReset');if(rb)rb.classList.toggle('hidden',!creatorViewCustomized(state));
 var lists={directors:directorsPantheon,authors:authorsPantheon,auteurs:gamingAuteurs};
 var narrowed=creatorFiltersActive(state);
 $$('#creatorSeg button').forEach(function(b){
  var list=lists[b.dataset.tab]||[];
  var c=b.querySelector('.crTabN');if(!c)return;
  c.textContent=narrowed?filterCreatorPairs(list.map(function(x){return [x,b.dataset.tab];}),state,ALL).length+'/'+list.length:String(list.length);
 });
}
function renderCreators(state,ALL,$,$$){const tab=state.creatorTab;
 creatorStatsCache=new Map();
 const q=(state.creatorSearch||'').trim().toLowerCase();
 const scope=state.creatorSearchScope||'all';
 const sortMode=hasKey(CREATOR_SORTS,state.creatorSort)?state.creatorSort:'works';
 const thenMode=hasKey(CREATOR_SORTS,state.creatorThen)?state.creatorThen:null;
 var grid=$('#creatorGrid');
 var cc=$('#creatorSearchCount');
 var pool,emptyMsg,ofWhat;
 if(q){
  // search across ALL pantheons by default, tagging each with its tab type -- optionally scoped
  // to just one pantheon via the search-scope segmented control.
  var all=directorsPantheon.map(c=>[c,'directors']).concat(authorsPantheon.map(c=>[c,'authors'])).concat(gamingAuteurs.map(c=>[c,'auteurs']));
  if(scope!=='all')all=all.filter(function(pair){return pair[1]===scope;});
  pool=all.filter(function(pair){return pair[0].name.toLowerCase().indexOf(q)>=0;});
  ofWhat=(scope==='all'?CREATOR_TOTAL:all.length)+' creators';
  emptyMsg=pool.length?'No creator matching “'+esc(q)+'” fits the current filters.':'No creator matches “'+esc(q)+'”.';
 }else{
  const data=tab==='directors'?directorsPantheon:(tab==='authors'?authorsPantheon:gamingAuteurs);
  pool=data.map(function(c){return [c,tab];});
  ofWhat=data.length+' '+(tab==='directors'?'directors':(tab==='authors'?'authors':'auteurs'));
  emptyMsg='No creators match the current filters.';
 }
 const pairs=sortCreatorPairs(filterCreatorPairs(pool,state,ALL),sortMode,ALL,thenMode);
 grid.innerHTML=pairs.length?pairs.map(function(pair){return creatorCard(pair[0],pair[1],ALL);}).join(''):'<div class="col-span-full text-center text-slate-500 text-sm py-10">'+emptyMsg+(creatorFiltersActive(state)?' <button type="button" class="creatorResetInline underline text-teal-400 hover:text-teal-300">Reset filters</button>':'')+'</div>';
 if(cc)cc.textContent=(q||creatorFiltersActive(state))?pairs.length+' of '+ofWhat:'';
 $$('#creatorSeg button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
 paintCreatorControls(state,pool,ALL,$,$$);
}
