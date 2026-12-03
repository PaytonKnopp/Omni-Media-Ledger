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
// creatorTried is wired to !isUntried(): a work you have rated, tiered, finished or own.
var creatorTaste=null;
var creatorTried=null;
function creatorPersonal(){try{return creatorTaste?!!creatorTaste().personal:true;}catch(e){return true;}}
function matchWordC(){return creatorPersonal()?'Match':'Score';}
function workTried(w){
 if(creatorTried){try{return !!creatorTried(w);}catch(e){/* fall through to the flags */}}
 return !!(w.owned||w.goat||w.silver||w.bronze||w.myRating!=null);
}
// The app's "very strong match for your taste" line (ledger-app.js fit text) starts at 85.
const CREATOR_LOVE_AT=85;
// A pantheon member's credit spellings: the name, plus any aliases a work may be credited under
// (Joel Coen's solo Tragedy of Macbeth belongs on the "Joel & Ethan Coen" card). Built once.
var PANTHEON_SPELLINGS=null;
function creatorSpellings(name){
 if(!PANTHEON_SPELLINGS){
  PANTHEON_SPELLINGS=new Map();
  [directorsPantheon,authorsPantheon,gamingAuteurs].forEach(function(list){(list||[]).forEach(function(c){PANTHEON_SPELLINGS.set(c.name,[c.name].concat(c.aliases||[]));});});
 }
 return PANTHEON_SPELLINGS.get(name)||[name];
}
// Does a work's credit (or a release's creative lead) name this creator, under any spelling?
function creditMatches(credit,name){
 if(!credit)return false;
 var n=creatorSpellings(name);
 for(var i=0;i<n.length;i++)if(credit.indexOf(n[i])>=0)return true;
 return false;
}
function worksFor(name,ALL){return ALL.filter(x=>creditMatches(x.creator,name)).sort((a,b)=>(b.gm-a.gm)||((b.myRating==null?-1:b.myRating)-(a.myRating==null?-1:a.myRating))||((b.gmAlgo||0)-(a.gmAlgo||0))||(b.crit-a.crit)||(b.year-a.year)||a.title.localeCompare(b.title));}
// A creator's GOAT Match: the mean of their top three ledger works (all of them if fewer).
// A plain average over every entry punishes a prolific creator for their weaker films and lets a
// single high-scoring work outrank a deep body of favorites; the top three reads as "how much of
// this person's work do I love". worksFor is already sorted best-first. The card shows those three
// works under the number, so the headline is never a mystery.
function topMatchFor(name,ALL){const t=worksFor(name,ALL).slice(0,3);return t.length?(t.reduce(function(s,w){return s+w.gm;},0)/t.length):-1;}
function tabKey(tab){return tab===true?'directors':(tab===false?'auteurs':tab);}
const PANTHEON_TABS=['directors','authors','auteurs'];
function pantheonList(tab){return tab==='directors'?directorsPantheon:(tab==='authors'?authorsPantheon:gamingAuteurs);}
// [creator, tab] pairs for one pantheon, or for all three ('all').
function pantheonPairs(tab){
 var tabs=tab==='all'?PANTHEON_TABS:[PANTHEON_TABS.indexOf(tab)>=0?tab:'directors'];
 var out=[];tabs.forEach(function(t){(pantheonList(t)||[]).forEach(function(c){out.push([c,t]);});});
 return out;
}
function dossierBtn(c,tab,accent){
 return '<button type="button" class="crDossierBtn text-[10.5px] font-semibold rounded-md px-2 py-0.5 border hover:brightness-125" style="color:'+accent+';border-color:'+accent+'55;background:'+accent+'14" data-name="'+esc(c.name)+'" data-tab="'+tabKey(tab)+'" title="Open '+esc(c.name)+'’s dossier: career chart, stats and the full filmography">Dossier ⤢</button>';
}
// Every pantheon carries a date its catalogue was last confirmed on the ledger: a director's complete
// feature filmography, an author's essential bibliography, an auteur's essential games.
function completeness(c,tab){
 tab=tabKey(tab);
 if(tab==='directors'&&c.filmographyChecked)return {label:'Complete filmography',date:c.filmographyChecked,what:'Every feature film '+c.name+' is credited with directing is on the ledger'};
 if(tab==='authors'&&c.worksChecked)return {label:'Essential bibliography',date:c.worksChecked,what:'Every book of '+c.name+'’s worth having is on the ledger: the novels, major collections and key non-fiction'};
 if(tab==='auteurs'&&c.worksChecked)return {label:'Essential games',date:c.worksChecked,what:'Every game '+c.name+' directed, designed or led is on the ledger'};
 return null;
}
// The catalogue-confirmed chip is a quiet check mark on the card (the full label is its tooltip and
// the dossier's), so the chip row stays on one line and the numbers below it keep their room.
function filmographyChip(c,tab){
 var k=completeness(c,tab);if(!k)return '';
 return '<span class="chip crComplete" style="color:#34d399;border-color:#34d39955;background:#34d39914;font-weight:600" title="'+esc(k.label)+': '+esc(k.what)+' (confirmed '+esc(k.date)+')" aria-label="'+esc(k.label)+'">✓ '+(tabKey(tab)==='directors'?'Complete':'Essentials')+'</span>';
}
// A one-line strip of a creator's whole career on the card front: one tick per work at its year,
// taller for a higher match, green when owned, gold for a Gold favorite, over a faint band for the
// curated peak era (the dossier chart shades the same span).
function careerStrip(c,works,accent,sortMode){
 if(works.length<2)return '';
 var ys=works.map(function(w){return w.year;}),y0=Math.min.apply(null,ys),y1=Math.max.apply(null,ys),yMax=y1;if(y1===y0)y1=y0+1;
 var W=240,H=26,P=3,X=function(y){return P+(y-y0)/(y1-y0)*(W-2*P);};
 var band='',pk=eraSpan(c.peakEra);
 if(pk){var a=Math.max(pk.from,y0),b=Math.min(pk.to===Infinity?yMax:pk.to,yMax);if(b>=a){var bx=(X(a)-1.5).toFixed(1),bw=Math.max(3,X(b)-X(a)+3).toFixed(1);band='<rect x="'+bx+'" y="0" width="'+bw+'" height="'+H+'" fill="#fbbf24" fill-opacity=".03"/><rect x="'+bx+'" y="'+(H-1.5)+'" width="'+bw+'" height="1.5" rx=".75" fill="#fbbf24" fill-opacity=".55"/>';}}
 var ticks=works.slice().sort(function(a,b){return a.gm-b.gm;}).map(function(w){
  var x=X(w.year).toFixed(1),h=Math.max(3,Math.round((Math.max(40,w.gm)-35)/65*(H-2)));
  var col=w.goat?'#fbbf24':(w.owned?'#34d399':accent);
  return '<rect x="'+x+'" y="'+(H-h)+'" width="2" height="'+h+'" rx="1" fill="'+col+'" fill-opacity="'+(w.owned||w.goat?1:.55)+'"/>';}).join('');
 var worksLbl='<span class="crWorks goatJump cursor-pointer hover:text-teal-300'+(sortMode==='works'?' font-semibold':'')+'" data-q="'+esc(c.name)+'" style="'+(sortMode==='works'?'color:'+accent:'')+'" title="View all '+works.length+' of '+esc(c.name)+'’s works in the Global Controller">'+works.length+' works</span>';
 return '<div class="mt-2.5" title="Every ledger work by year; taller is a higher '+matchWordC().toLowerCase()+', green is owned, gold a Gold favorite'+(band?'; the gold underline is their peak era, '+esc(c.peakEra):'')+'"><svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none" class="w-full block" style="height:26px">'+band+ticks+'</svg><div class="flex justify-between text-[9.5px] tabular-nums text-slate-600 mt-0.5"><span>'+y0+'</span>'+worksLbl+'<span>'+yMax+'</span></div></div>';
}
// One work as a line on the card front: title (a link into the Controller), owned/Gold marks, match.
// ---- The four creator scores ----
// A creator is scored on the same four per-work numbers the Global Controller ranks works by:
// GOAT Match (gm: your personal match), Best Overall (ovr: critics, audience and craft), Critical
// Score (crit) and Audience Score (aud), the last two already put on one 0-100 scale per medium by
// normalizeReceptionByKind(). Each creator score is a weighted average over EVERY ledger work by
// that creator, best first: their best work counts fully and each next one 85% as much as the one
// before. So a deep, consistent catalogue scores high, three masterpieces among twenty weaker works
// score well below three masterpieces alone, and the number keeps its meaning: how good this
// creator's work is by that measure, out of 100. (Measured on the PK Sample: a top-three average
// put Coppola at 95 and Nolan at 100; across every work they read 83 and 96. A plain average,
// 71 for Coppola, punishes a long career for its minor entries instead.)
const CREATOR_DECAY=0.85;
const CREATOR_METRICS={
 gm:{name:function(){return creatorPersonal()?'GOAT Match':'Score';},short:function(){return creatorPersonal()?'Match':'Score';},of:function(w){return w.gm;}},
 overall:{name:function(){return 'Best Overall';},short:function(){return 'Overall';},of:function(w){return w.ovr;}},
 crit:{name:function(){return 'Critical Score';},short:function(){return 'Critics';},of:function(w){return w.crit;}},
 aud:{name:function(){return 'Audience Score';},short:function(){return 'Audience';},of:function(w){return w.aud;}}
};
function weightedBestFirst(vals){var n=0,d=0,wt=1;for(var i=0;i<vals.length;i++){n+=wt*vals[i];d+=wt;wt*=CREATOR_DECAY;}return d?n/d:-1;}
// works: a creator's ledger works (worksFor() hands them over best-first by GOAT Match, which is
// kept as is so the card and the dossier list ties alike). For each metric: the works ranked by
// it, the creator's weighted score, the plain mean (for context) and the best work not owned yet.
function creatorScores(works){
 var out={};
 Object.keys(CREATOR_METRICS).forEach(function(k){
  var of=CREATOR_METRICS[k].of;
  var list=k==='gm'&&works.every(function(w,i){return !i||works[i-1].gm>=w.gm;})?works:works.slice().sort(function(a,b){return (of(b)-of(a))||(b.gm-a.gm)||(b.crit-a.crit)||a.title.localeCompare(b.title);});
  var vals=list.map(of);
  out[k]={list:list,score:weightedBestFirst(vals),mean:vals.length?vals.reduce(function(t,v){return t+v;},0)/vals.length:-1,
   next:list.find(function(w){return !w.owned;})||null};
 });
 return out;
}
// The tooltip that says exactly where a creator score comes from.
function scoreExplain(c,k,sc,n){
 var m=CREATOR_METRICS[k],top=sc.list.slice(0,3).map(function(w){return w.title+' '+Math.round(m.of(w));}).join(', ');
 return m.name()+' for '+c.name+': '+Math.round(sc.score)+'/100, a weighted average across all '+n+' of their ledger works, best first: their best counts fully, each next one 85% as much as the one before. Plain average: '+Math.round(sc.mean)+'. Best: '+top+'.';
}
function creatorLead(sortMode){return hasKey(CREATOR_METRICS,sortMode)?sortMode:'gm';}
// One work as a line on the card front: title (a link into the Controller), owned/Gold marks, and
// its number on the card's lead measure. The tooltip carries all four.
function cardWorkLine(w,label,accent,opts){
 opts=opts||{};
 var k=opts.metric||'gm',v=Math.round(CREATOR_METRICS[k].of(w));
 return '<div class="flex items-center gap-1.5 text-[10.5px] min-w-0 '+(opts.cls||'')+'"'+(opts.style?' style="'+opts.style+'"':'')+'>'
  +(label?'<span class="shrink-0 text-slate-500 w-[5.6rem]">'+label+'</span>':'')
  +'<span class="goatJump cursor-pointer truncate min-w-0 text-slate-300 hover:text-teal-300" data-q="'+esc(w.title)+'" title="'+esc(w.title)+' ('+w.year+')'+(w.owned?' · Owned':' · Not owned yet')+(w.goat?' · Gold favorite':'')+' · '+matchWordC()+' '+w.gm+' · Overall '+Math.round(w.ovr)+' · Critics '+Math.round(w.crit)+' · Audience '+Math.round(w.aud)+'">'+esc(w.title)+'</span>'
  +(w.owned?'<span class="shrink-0 text-emerald-400 text-[9px]" title="Owned">◆</span>':'')
  +'<span class="ml-auto shrink-0 tabular-nums font-semibold" style="color:'+(w.goat?'#fbbf24':(opts.color||'#cbd5e1'))+'">'+(w.goat?'★':'')+v+'</span></div>';
}
function creatorCard(c,tab,ALL,sortMode){const isDir=tab===true||tab==='directors';const isAuthor=tab==='authors';const isAuteur=tab==='auteurs'||tab===false;const accent=isDir?'#a78bfa':(isAuthor?'#4ade80':'#fbbf24');
 const s=creatorStats(c,ALL),works=s.list,personal=creatorPersonal(),mw=matchWordC();
 const frontLabel=isDir?'Director · Pantheon':(isAuthor?'Author · Pantheon':'Gaming Auteur');
 const sigField=isAuteur?c.designPhilosophy:c.visualSignature;
 const backSigLabel=isDir?'Visual Signature':(isAuthor?'Prose & Vision':'Design Philosophy');
 const ownedPct=Math.round(s.pct*100);
 // The big number is the creator's score on the measure the grid is sorted by (GOAT Match for the
 // sorts that are not a score); the row under the chips shows all four, the lead one highlighted.
 const lead=creatorLead(sortMode),L=s.sc[lead];
 const head=works.length
  ?'<div class="text-right shrink-0" title="'+esc(scoreExplain(c,lead,L,works.length))+'"><div class="crLead text-2xl font-extrabold leading-none tabular-nums" style="color:'+accent+'">'+Math.round(L.score)+'</div><div class="lbl mt-1">'+CREATOR_METRICS[lead].name()+'</div></div>'
  :'<div class="text-right shrink-0"><div class="crLead text-2xl font-extrabold leading-none text-slate-600">–</div><div class="lbl mt-1">no works yet</div></div>';
 const SCORE_CLS={gm:'crMatch',overall:'crOverall',crit:'crCrit',aud:'crAud'};
 const scoreRow=works.length?'<div class="crScores mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[10.5px] text-slate-500">'+['gm','overall','crit','aud'].map(function(k){
   var on=k===lead;
   return '<span title="'+esc(scoreExplain(c,k,s.sc[k],works.length))+'"'+(on?' style="color:'+accent+'"':'')+'>'+(k==='gm'&&personal?'🎯 ':'')+CREATOR_METRICS[k].short()+' <b class="'+SCORE_CLS[k]+' tabular-nums '+(on?'':'text-slate-300')+'">'+Math.round(s.sc[k].score)+'</b></span>';}).join('')+'</div>':'';
 // The stats line under the owned bar: what you have done with this creator, and what is left to love.
 const on=function(k){return sortMode===k;};
 // The stat the active sort orders by is drawn in the card's accent, so the order reads at a glance.
 const stat=function(cls,sortKey,html,title){return '<span class="'+cls+(on(sortKey)?' font-semibold':'')+'"'+(on(sortKey)?' style="color:'+accent+'"':'')+' title="'+esc(title)+'">'+html+'</span>';};
 const stats=works.length?'<div class="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] text-slate-400 tabular-nums">'
   +stat('crLoved','loved','<span class="text-slate-200 font-semibold">'+s.loved+'</span> at '+CREATOR_LOVE_AT+'+',s.loved+' of '+works.length+' works '+(personal?'you’d love: a '+mw.toLowerCase()+' of '+CREATOR_LOVE_AT+' or more':'score '+CREATOR_LOVE_AT+' or more')+(s.lovedToGet?' · '+s.lovedToGet+' of them not owned yet':''))
   +stat('crTried','tried','<span class="text-slate-200 font-semibold">'+s.tried+'</span> tried','You have tried '+s.tried+' of '+works.length+': rated, tiered, finished or own'+(s.rated?' ('+s.rated+' rated)':''))
   +(s.gold?'<span class="crGold" style="color:#fbbf24" title="'+s.gold+' of your Gold favorites are by '+esc(c.name)+'">★ '+s.gold+' Gold</span>':'')
   +'</div>':'';
 const ownedBlock=works.length?'<div class="mt-2.5" title="'+s.owned+' of '+works.length+' ledger works owned ('+ownedPct+'%)"><div class="flex items-baseline justify-between gap-2 text-[10.5px] leading-none"><span class="crOwned tabular-nums text-slate-400"><span class="text-[13px] font-bold" style="color:'+(s.owned?'#34d399':'#64748b')+'">'+s.owned+'</span><span class="text-slate-500">/'+works.length+'</span> owned'+(s.owned===works.length?' <span class="text-emerald-400">◆ complete</span>':'')+'</span><span class="tabular-nums font-semibold text-slate-300">'+ownedPct+'%</span></div><div class="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5"><div style="width:'+ownedPct+'%;height:100%;border-radius:inherit;background:linear-gradient(90deg,'+accent+'99,'+accent+')"></div></div></div>':'';
 // Their three best works by the lead measure, then the best one by it you do not own yet.
 const TOP_LBL={gm:personal?'Your best matches':'Top scores',overall:'Best overall',crit:'Critics’ favorites',aud:'Audience favorites'};
 const next=L.next;
 const topBlock=works.length?'<div class="mt-2.5"><div class="lbl mb-1">'+TOP_LBL[lead]+'</div><div class="crTop space-y-0.5">'+L.list.slice(0,3).map(function(w){return cardWorkLine(w,'',accent,{metric:lead});}).join('')+'</div>'
   +(next
     ?cardWorkLine(next,'Next to collect',accent,{metric:lead,cls:'crNext mt-1 rounded px-1 -mx-1'+(on('next')?' font-semibold':''),style:on('next')?'background:'+accent+'1a':'',color:'#5eead4'})
     :'<div class="crNext mt-1 text-[10.5px] text-emerald-400" title="Every one of '+esc(c.name)+'’s ledger works is in your collection">◆ Complete set: you own every one</div>')
   +'</div>':'';
 const front='<div class="flip-face absolute inset-0 panel p-4 flex flex-col">'
  +'<div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="lbl">'+frontLabel+'</div><div class="text-[15px] font-bold text-slate-50 mt-1 leading-tight">'+esc(c.name)+'</div></div>'+head+'</div>'
  +'<div class="flex flex-wrap gap-1.5 mt-2.5">'+c.activeEras.map(e=>/Present$/.test(e)?'<span class="chip" title="Active career — still working today"><span style="color:#7dd3fc">●</span> '+esc(e)+'</span>':'<span class="chip" title="Active career">'+esc(e)+'</span>').join('')+careerChip(c)+filmographyChip(c,tab)+'</div>'
  +scoreRow+ownedBlock+stats+topBlock
  +careerStrip(c,works,accent,sortMode)
  +'<p class="text-[10.5px] text-slate-500 mt-2 leading-snug truncate" title="'+esc(sigField)+'">'+esc(sigField)+'</p>'
  +'<div class="mt-auto pt-2 flex items-center justify-between gap-2 text-[9px] tracking-[.22em] uppercase text-slate-600"><span>Click to flip &#10227;</span><span class="flex items-center gap-2.5 normal-case tracking-normal">'+(works.length?dossierBtn(c,tab,accent):'')+(works.length?'<span class="goatJump cursor-pointer hover:text-teal-400" data-q="'+esc(c.name)+'" title="View all of '+esc(c.name)+'’s works in the Global Controller">Controller →</span>':'')+'</span></div></div>';
 const back='<div class="flip-face flip-back absolute inset-0 panel p-4 flex flex-col" style="border-color:'+accent+'40">'
  +'<div class="lbl">'+backSigLabel+'</div>'
  +'<p class="text-[10.5px] text-slate-300 mt-1 leading-relaxed">'+esc(sigField)+'</p>'
  +'<div class="lbl mt-2">Core Themes</div><div class="flex flex-wrap gap-1 mt-1">'+c.primaryThemes.slice().sort((a,b)=>a.localeCompare(b)).map(t=>{const tc=themeColor(t);return '<span class="chip" style="color:'+tc+';background:'+tc+'1f;border-color:'+tc+'66;font-weight:600">'+esc(t)+'</span>';}).join('')+'</div>'
  +'<div class="flex items-center justify-between mt-2"><div class="flex items-center gap-2 min-w-0"><div class="lbl">Ledger Entries ('+works.length+')</div>'+(works.length?dossierBtn(c,tab,accent):'')+'</div>'+(works.length?'<div class="flex items-center gap-2 pr-1 sgutter-h"><span class="lbl w-7 text-center" title="Critics’ score (an estimate for most works)">Crit</span><span class="lbl w-9 text-center whitespace-nowrap" title="Ranked highest to lowest by '+(personal?'your GOAT Match':'overall score')+'">'+mw+'</span></div>':'')+'</div>'
  +'<div class="mt-1 flex-1 overflow-y-auto pr-1 space-y-1 sgutter">'+(works.length?works.map(w=>{const k=KM[w.kind];
    return '<div class="flex items-center gap-2 text-[11px] goatJump cursor-pointer hover:bg-slate-800/30 rounded px-1 -mx-1" data-q="'+esc(w.title)+'" title="Open '+esc(w.title)+' in the Global Controller'+(w.owned?' · Owned':'')+(typeof w.myRating==='number'?' · You rated it '+w.myRating.toFixed(1):'')+'"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span><span class="flex-1 truncate text-slate-200 hover:text-teal-300">'+esc(w.title)+'</span>'+(w.owned?'<span class="text-emerald-400" title="Owned">◆</span>':'')+'<span class="text-slate-500 tabular-nums">'+w.year+'</span><span class="text-slate-600 tabular-nums w-7 text-center" title="Critics’ score ~'+w.crit+'/100 (estimate)">~'+w.crit+'</span><span class="tabular-nums font-semibold w-9 text-center" style="color:'+(w.goat?'#fbbf24':k.c)+'" title="'+(w.goat?'Match '+w.gm+'/100 — one of your Gold favorites':(personal?'Your match: ':'Overall score: ')+w.gm+'/100')+'">'+(w.goat?'★':'')+w.gm+'</span></div>';}).join(''):'<div class="text-[11px] text-slate-500">No direct credits indexed.</div>')+'</div></div>';
 return '<div class="flip h-[390px] select-none cursor-pointer" role="button" tabindex="0" aria-label="Flip card for '+esc(c.name)+'"><div class="flip-inner">'+front+back+'</div></div>';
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
// Every sort, filter and card reads the same handful of numbers. They are cached per creator for
// the length of one render (renderCreators clears the cache first, so ownership, ratings and match
// changes made since the last render are always picked up), instead of re-filtering the corpus in
// every comparator.
var creatorStatsCache=new Map();
function creatorStats(c,ALL){
 var hit=creatorStatsCache.get(c);if(hit)return hit;
 var works=worksFor(c.name,ALL);
 var owned=0,gold=0,rated=0,tried=0,loved=0,lovedToGet=0,next=null;
 works.forEach(function(w){
  var love=w.gm>=CREATOR_LOVE_AT;
  if(w.owned)owned++;
  else{if(!next)next=w;if(love)lovedToGet++;}
  if(w.goat)gold++;
  if(w.myRating!=null)rated++;
  if(workTried(w))tried++;
  if(love)loved++;
 });
 var sc=creatorScores(works);
 var car=careerOf(c);
 var s={list:works,works:works.length,owned:owned,unowned:works.length-owned,pct:works.length?owned/works.length:0,
  sc:sc,gm:sc.gm.score,ovr:sc.overall.score,crit:sc.crit.score,aud:sc.aud.score,
  loved:loved,lovedToGet:lovedToGet,gold:gold,rated:rated,tried:tried,
  next:next,nextGm:next?next.gm:-1,career:car.status,debut:car.debut};
 creatorStatsCache.set(c,s);return s;
}

// ---- Sorts ----
// Each comparator compares one key, so a primary sort and a "then by" compose cleanly. Whatever is
// still tied after both falls through GOAT Match, Best Overall, most works, then A–Z, so the order is always
// meaningful and never depends on where a creator happens to sit in the data file.
function hasKey(o,k){return typeof k==='string'&&Object.prototype.hasOwnProperty.call(o,k);}
const CREATOR_SORTS={
 overall:function(a,b){return b.ovr-a.ovr;},
 gm:function(a,b){return b.gm-a.gm;},
 crit:function(a,b){return b.crit-a.crit;},
 aud:function(a,b){return b.aud-a.aud;},
 loved:function(a,b){return b.loved-a.loved;},
 next:function(a,b){return b.nextGm-a.nextGm;},
 works:function(a,b){return b.works-a.works;},
 tried:function(a,b){return b.tried-a.tried;},
 owned:function(a,b){return b.owned-a.owned;},
 ownedpct:function(a,b){return b.pct-a.pct;},
 career:function(a,b){return CAREER_RANK[a.career]-CAREER_RANK[b.career];},
 recent:function(a,b){return b.debut-a.debut;},
 az:null
};
// Sorts that were retired or renamed: old links and saved URLs land on their replacement.
// Best Overall is the default, as in the Global Controller (the old Curated order lands there too).
const CREATOR_SORT_ALIASES={rating:'gm',unowned:'next',default:'overall'};
function creatorSortKey(k){k=hasKey(CREATOR_SORT_ALIASES,k)?CREATOR_SORT_ALIASES[k]:k;return hasKey(CREATOR_SORTS,k)?k:'overall';}
// "then" also has 'none' (Auto): no explicit tie-break, so ties fall through to the automatic chain.
function creatorThenKey(k){if(k==='default')return 'none';k=hasKey(CREATOR_SORT_ALIASES,k)?CREATOR_SORT_ALIASES[k]:k;return hasKey(CREATOR_SORTS,k)?k:'none';}
function sortCreatorPairs(pairs,sortMode,ALL,thenMode){
 var keys=[sortMode,thenMode,'gm','overall','works','az'].filter(function(k,i,arr){return k&&hasKey(CREATOR_SORTS,k)&&arr.indexOf(k)===i;});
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
// Three independent facets that stack: Career, You (what you have done with a creator) and Match.
// "In their prime" + "Untried" + "85+", sorted by GOAT Match, is one view: the working creators you
// would love and have never touched. Each facet's option counts are taken with the OTHER facets
// applied, so a count always says how many cards picking that option would show.
const CREATOR_COLLECTION={
 all:{label:'Anything',test:function(){return true;}},
 gold:{label:'★ Has a Gold favorite',test:function(s){return s.gold>0;}},
 tried:{label:'Tried some',test:function(s){return s.tried>0;}},
 untried:{label:'✦ Untried',test:function(s){return s.works>0&&s.tried===0;}},
 some:{label:'◆ Own some',test:function(s){return s.owned>0;}},
 none:{label:'Own none yet',test:function(s){return s.works>0&&s.owned===0;}},
 complete:{label:'◆ Complete set',test:function(s){return s.works>0&&s.unowned===0;}}
};
// Collection options that were retired: every creator has ledger works, and "still to collect" was
// nearly everyone, so both now read as no filter.
const CREATOR_COLLECTION_ALIASES={ledger:'all',incomplete:'all'};
const CREATOR_CAREER={
 all:function(){return true;},
 working:function(s){return s.career!=='legacy';},
 prime:function(s){return s.career==='prime';},
 legacy:function(s){return s.career==='legacy';}
};
// Score filters: one slider each for the creator's GOAT Match, Critical Score and Audience Score
// (the same numbers as the card), at or above a threshold. The far left (50) reads as Any: almost
// every creator sits between 50 and 100, so the track spends its length there. State and the URL
// hold each threshold as a number ('all' when off; old crMatch=80/85/90 links still read).
const CREATOR_MATCH_FLOOR=50;
const CREATOR_SLIDERS=[
 {key:'match',state:'creatorMatch',field:'gm',el:'creatorMatch',color:'#fbbf24'},
 {key:'crit',state:'creatorCrit',field:'crit',el:'creatorCrit',color:'#94a3b8'},
 {key:'aud',state:'creatorAud',field:'aud',el:'creatorAud',color:'#4ade80'}
];
function creatorMatchMin(v){var n=parseInt(v,10);return n>CREATOR_MATCH_FLOOR&&n<=100?n:0;}
function creatorMinTest(field,k){var t=creatorMatchMin(k);return function(s){return !t||s[field]>=t;};}
function creatorFacets(state){
 // Unknown values (a hand-edited or stale URL) read as "all" rather than hiding every card.
 var own=hasKey(CREATOR_COLLECTION_ALIASES,state.creatorOwn)?CREATOR_COLLECTION_ALIASES[state.creatorOwn]:state.creatorOwn;
 return {career:hasKey(CREATOR_CAREER,state.creatorCareer)?state.creatorCareer:'all',
  own:hasKey(CREATOR_COLLECTION,own)?own:'all',
  match:creatorMatchMin(state.creatorMatch)?String(creatorMatchMin(state.creatorMatch)):'all',
  crit:creatorMatchMin(state.creatorCrit)?String(creatorMatchMin(state.creatorCrit)):'all',
  aud:creatorMatchMin(state.creatorAud)?String(creatorMatchMin(state.creatorAud)):'all'};
}
function filterCreatorPairs(pairs,state,ALL,skip){
 var f=creatorFacets(state);
 if(skip)f[skip]='all';
 if(f.career==='all'&&f.own==='all'&&f.match==='all'&&f.crit==='all'&&f.aud==='all')return pairs;
 var tests=CREATOR_SLIDERS.map(function(d){return creatorMinTest(d.field,f[d.key]);});
 return pairs.filter(function(p){var s=creatorStats(p[0],ALL);return CREATOR_CAREER[f.career](s)&&CREATOR_COLLECTION[f.own].test(s)&&tests.every(function(t){return t(s);});});
}
function creatorFiltersActive(state){var f=creatorFacets(state);return f.career!=='all'||f.own!=='all'||f.match!=='all'||f.crit!=='all'||f.aud!=='all';}
function creatorViewCustomized(state){
 return creatorFiltersActive(state)||creatorThenKey(state.creatorThen)!=='none'||creatorSortKey(state.creatorSort)!=='overall';
}

// Paint the facet controls: per-option counts on the Career and Match buttons and the You options,
// the per-tab "n/50" on the pantheon tabs while a filter narrows them, the sort selects, and Reset.
function paintCreatorControls(state,pool,ALL,$,$$){
 var f=creatorFacets(state);
 var statsOf=function(skip){return filterCreatorPairs(pool,state,ALL,skip).map(function(p){return creatorStats(p[0],ALL);});};
 var careerPool=statsOf('career');
 $$('#creatorCareerSeg button').forEach(function(b){
  var k=b.dataset.career,on=k===f.career;
  b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');
  var c=b.querySelector('.crN');if(c&&hasKey(CREATOR_CAREER,k))c.textContent=careerPool.filter(CREATOR_CAREER[k]).length;
 });
 // The score sliders: each one's value, a filled track up to the thumb, and how many creators it
 // would leave with the other filters applied.
 CREATOR_SLIDERS.forEach(function(d){
  var m=creatorMatchMin(f[d.key]),rng=$('#'+d.el+'Range');
  if(rng){
   if(+rng.value!==(m||CREATOR_MATCH_FLOOR))rng.value=m||CREATOR_MATCH_FLOOR;
   var pct=((m||CREATOR_MATCH_FLOOR)-CREATOR_MATCH_FLOOR)/(100-CREATOR_MATCH_FLOOR)*100;
   rng.style.background='linear-gradient(90deg,'+d.color+' 0%,'+d.color+' '+pct+'%,var(--range-track) '+pct+'%)';
   rng.setAttribute('aria-valuetext',m?m+' or higher':'Any');
  }
  var mv=$('#'+d.el+'V');if(mv)mv.textContent=m?m+'+':'Any';
  var mn=$('#'+d.el+'N');if(mn){var mc=statsOf(d.key).filter(creatorMinTest(d.field,f[d.key])).length;mn.textContent='\u00b7 '+mc;mn.title=mc+' '+(mc===1?'creator':'creators')+' with the other filters applied';}
 });
 var ml=$('#creatorMatchLbl');if(ml)ml.textContent=(creatorPersonal()?'\ud83c\udfaf GOAT Match':'Score')+' \u2265';
 var ownSel=$('#creatorOwnSel');
 if(ownSel){
  var ownPool=statsOf('own');
  Array.from(ownSel.options).forEach(function(o){var d=hasKey(CREATOR_COLLECTION,o.value)&&CREATOR_COLLECTION[o.value];if(d)o.textContent=d.label+(o.value==='all'?'':' ('+ownPool.filter(d.test).length+')');});
  ownSel.value=f.own;
 }
 var sortKey=creatorSortKey(state.creatorSort);
 var sel=$('#creatorSortSel');if(sel)sel.value=sortKey;
 var then=$('#creatorThenSel');
 if(then){
  then.value=creatorThenKey(state.creatorThen);
  // "Then by" the same key as the primary sort would do nothing, so it is not offered; and Auto
  // names what it falls through to (GOAT Match, or Best Overall when GOAT Match is the primary).
  Array.from(then.options).forEach(function(o){
   o.disabled=o.value!=='none'&&o.value===sortKey;
   if(o.value==='none'){o.textContent='Auto ('+(sortKey==='gm'?'Overall':'Match')+')';o.title='Ties fall back to '+(sortKey==='gm'?'Best Overall':'GOAT Match')+', then most works, then A–Z';}
  });
 }
 var rb=$('#creatorReset');if(rb)rb.classList.toggle('hidden',!creatorViewCustomized(state));
 var narrowed=creatorFiltersActive(state);
 $$('#creatorSeg button').forEach(function(b){
  var list=pantheonPairs(b.dataset.tab);
  var c=b.querySelector('.crTabN');if(!c)return;
  c.textContent=narrowed?filterCreatorPairs(list,state,ALL).length+'/'+list.length:String(list.length);
 });
}
function renderCreators(state,ALL,$,$$){
 const tab=state.creatorTab==='all'||PANTHEON_TABS.indexOf(state.creatorTab)>=0?state.creatorTab:'directors';
 creatorStatsCache=new Map();
 const q=(state.creatorSearch||'').trim().toLowerCase();
 const scope=state.creatorSearchScope||'all';
 const sortMode=creatorSortKey(state.creatorSort);
 const thenMode=creatorThenKey(state.creatorThen);
 var grid=$('#creatorGrid');
 var cc=$('#creatorSearchCount');
 var pool,emptyMsg,ofWhat;
 // The search-scope buttons only mean anything while there is a search, so they only show then.
 var scopeSeg=$('#creatorSearchScope');if(scopeSeg)scopeSeg.classList.toggle('hidden',!q);
 if(q){
  // search across ALL pantheons by default, tagging each with its tab type -- optionally scoped
  // to just one pantheon via the search-scope segmented control.
  var all=pantheonPairs(scope==='all'||PANTHEON_TABS.indexOf(scope)<0?'all':scope);
  pool=all.filter(function(pair){return pair[0].name.toLowerCase().indexOf(q)>=0;});
  ofWhat=(scope==='all'?CREATOR_TOTAL:all.length)+' creators';
  emptyMsg=pool.length?'No creator matching “'+esc(q)+'” fits the current filters.':'No creator matches “'+esc(q)+'”.';
 }else{
  pool=pantheonPairs(tab);
  ofWhat=pool.length+' '+(tab==='all'?'creators':(tab==='directors'?'directors':(tab==='authors'?'authors':'auteurs')));
  emptyMsg='No creators match the current filters.';
 }
 const pairs=sortCreatorPairs(filterCreatorPairs(pool,state,ALL),sortMode,ALL,thenMode);
 grid.innerHTML=pairs.length?pairs.map(function(pair){return creatorCard(pair[0],pair[1],ALL,sortMode);}).join(''):'<div class="col-span-full text-center text-slate-500 text-sm py-10">'+emptyMsg+(creatorFiltersActive(state)?' <button type="button" class="creatorResetInline underline text-teal-400 hover:text-teal-300">Reset filters</button>':'')+'</div>';
 if(cc)cc.textContent=(q||creatorFiltersActive(state))?pairs.length+' of '+ofWhat:'';
 paintCreatorSummary(pairs,ALL,$);
 $$('#creatorSeg button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
 paintCreatorControls(state,pool,ALL,$,$$);
}

// ---- Creator dossier ----
// One creator, all of their ledger works, in a full-height panel: the headline numbers, a career
// chart (every work by year against your match, the peak era shaded, a running five-work average),
// and the complete list, chronological by decade or ranked, filterable to what you own or still
// need. The flip card's back stays the quick glance; this is where a 70-film career is readable.
var dossierState={name:null,tab:'directors',sort:'year',show:'all'};
const DOSSIER_SORTS={
 year:{label:'Chronological',fn:function(a,b){return (a.year-b.year)||a.title.localeCompare(b.title);}},
 gm:{label:'Match',fn:null},
 crit:{label:'Critics',fn:function(a,b){return (b.crit-a.crit)||(b.gm-a.gm);}},
 aud:{label:'Audience',fn:function(a,b){return (audOf(b)-audOf(a))||(b.gm-a.gm);}}
};
const DOSSIER_SHOW={
 all:{label:'All',test:function(){return true;}},
 owned:{label:'◆ Owned',test:function(w){return !!w.owned;}},
 missing:{label:'Not owned',test:function(w){return !w.owned;}}
};
function findCreator(name){
 var lists={directors:directorsPantheon,authors:authorsPantheon,auteurs:gamingAuteurs};
 for(var k in lists){var c=(lists[k]||[]).find(function(x){return x.name===name;});if(c)return [c,k];}
 return null;
}
function audOf(w){return w.audSrc&&w.audSrc.src==='IMDb'?w.audRaw:(w.aud||0);}
function audLabel(w){return w.audSrc&&w.audSrc.src==='IMDb'?(w.audRaw/10).toFixed(1):'~'+w.aud;}
function audTitle(w){return w.audSrc&&w.audSrc.src==='IMDb'?'IMDb user rating '+(w.audRaw/10).toFixed(1)+'/10':'Audience score ~'+w.aud+'/100 (estimate)';}
function meanOf(arr,f){return arr.length?arr.reduce(function(s,x){return s+f(x);},0)/arr.length:0;}
function dossierAccent(tab){return tab==='directors'?'#a78bfa':(tab==='authors'?'#4ade80':'#fbbf24');}

function dossierStats(c,tab,works){
 var owned=works.filter(function(w){return w.owned;}).length;
 var pct=works.length?Math.round(owned/works.length*100):0;
 var years=works.map(function(w){return w.year;});
 var first=Math.min.apply(null,years),last=Math.max.apply(null,years);
 var imdb=works.filter(function(w){return w.audSrc&&w.audSrc.src==='IMDb';});
 var mins=works.reduce(function(s,w){return s+(w.mins||0);},0);
 var g={};works.forEach(function(w){(w.genres||[]).forEach(function(x){g[x]=(g[x]||0)+1;});});
 var topG=Object.keys(g).sort(function(a,b){return (g[b]-g[a])||a.localeCompare(b);}).slice(0,4);
 var best=works[0];
 var tile=function(label,value,sub,title,color){return '<div class="rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2.5 min-w-0"'+(title?' title="'+esc(title)+'"':'')+'><div class="lbl">'+label+'</div><div class="text-xl font-extrabold leading-tight mt-0.5 tabular-nums truncate" style="color:'+(color||'#e2e8f0')+'">'+value+'</div>'+(sub?'<div class="text-[10.5px] text-slate-500 mt-0.5 truncate">'+sub+'</div>':'')+'</div>';};
 var noun=tab==='directors'?'Films':(tab==='authors'?'Books':'Games');
 var sc=creatorScores(works),k=completeness(c,tab);
 var span=(first===last?String(first):first+'–'+last)+(mins?' · '+Math.round(mins/60)+' h':'');
 // The four creator scores, exactly as on the card: weighted across every work, best first.
 var scoreTile=function(key,color){var m=CREATOR_METRICS[key],x=sc[key];
  return tile(m.name(),Math.round(x.score),'best '+Math.round(m.of(x.list[0]))+' · plain avg '+Math.round(x.mean),scoreExplain(c,key,x,works.length),color);};
 var html='<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">'
  +tile(noun+' on ledger',works.length,k?'<span class="text-emerald-400">✓ '+k.label.toLowerCase()+'</span>':span,(k?k.what+' (confirmed '+k.date+'). ':'')+span+(mins?' · '+mins.toLocaleString()+' minutes back to back':''),dossierAccent(tab))
  +tile('Owned',owned+'<span class="text-sm text-slate-500">/'+works.length+'</span>',pct+'% of the set',owned+' of '+works.length+' owned',owned?'#34d399':'#64748b')
  +scoreTile('gm',best.goat?'#fbbf24':'#e2e8f0')
  +scoreTile('overall')
  +scoreTile('crit')
  +scoreTile('aud','#86efac')
  +'</div>'
  +(imdb.length?'<div class="text-[10.5px] text-slate-500 mt-1.5">IMDb users average '+(meanOf(imdb,function(w){return w.audRaw;})/10).toFixed(1)+'/10 across '+imdb.length+' rated '+(imdb.length===1?'work':'works')+'.</div>':'');
 if(topG.length)html+='<div class="flex flex-wrap items-center gap-1.5 mt-2.5"><span class="lbl mr-1">Most common</span>'+topG.map(function(x){return '<span class="chip">'+esc(x)+' <span class="text-slate-500 tabular-nums">'+g[x]+'</span></span>';}).join('')+'</div>';
 return html;
}

// Every work as a dot at (year, match). Owned works are filled green, Gold favorites ringed gold;
// the shaded band is the curated peak era and the line a running mean of five works in release
// order, so the shape of the career reads at a glance. Dots are links into the Controller.
function dossierChart(c,tab,works){
 if(works.length<2)return '';
 var accent=dossierAccent(tab);
 var W=760,H=210,L=34,R=12,T=14,B=26;
 var byYear=works.slice().sort(function(a,b){return (a.year-b.year)||a.title.localeCompare(b.title);});
 var y0=byYear[0].year,y1=byYear[byYear.length-1].year;
 if(y1-y0<4){y0-=2;y1+=2;}
 var lo=Math.min.apply(null,works.map(function(w){return w.gm;}));
 lo=Math.max(0,Math.min(40,Math.floor((lo-5)/10)*10));
 var X=function(y){return L+(y-y0+0.5)/(y1-y0+1)*(W-L-R);};
 var Y=function(v){return T+(1-(v-lo)/(100-lo))*(H-T-B);};
 var svg='<svg viewBox="0 0 '+W+' '+H+'" class="w-full h-auto" role="img" aria-label="'+esc(c.name)+': every work by year against '+(creatorPersonal()?'your match':'its score')+'">';
 var car=careerOf(c),pk=eraSpan(c.peakEra);
 if(pk){var a=Math.max(pk.from,y0),b=Math.min(pk.to===Infinity?y1:pk.to,y1);if(b>=a)svg+='<rect x="'+X(a-0.5).toFixed(1)+'" y="'+T+'" width="'+(X(b+0.5)-X(a-0.5)).toFixed(1)+'" height="'+(H-T-B)+'" fill="#fbbf24" fill-opacity=".08"><title>Peak era '+esc(c.peakEra)+'</title></rect><text x="'+(X(a-0.5)+4).toFixed(1)+'" y="'+(T+10)+'" font-size="9" fill="#fbbf24" fill-opacity=".7" letter-spacing="1.5">PEAK'+(car.prime?' · NOW':'')+'</text>';}
 for(var v=lo;v<=100;v+=10){svg+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" stroke="#334155" stroke-opacity="'+(v%20?'.25':'.5')+'" stroke-width="1"/>';if(v%20===0)svg+='<text x="'+(L-6)+'" y="'+(Y(v)+3).toFixed(1)+'" font-size="9" fill="#64748b" text-anchor="end">'+v+'</text>';}
 var step=(y1-y0)>60?20:((y1-y0)>25?10:((y1-y0)>10?5:2));
 for(var d=Math.ceil(y0/step)*step;d<=y1;d+=step)svg+='<line x1="'+X(d).toFixed(1)+'" x2="'+X(d).toFixed(1)+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#334155" stroke-opacity=".3"/><text x="'+X(d).toFixed(1)+'" y="'+(H-B+14)+'" font-size="9.5" fill="#64748b" text-anchor="middle">'+d+'</text>';
 if(byYear.length>=5){
  var pts=byYear.map(function(w,i){var s=byYear.slice(Math.max(0,i-2),Math.min(byYear.length,i+3));return X(w.year).toFixed(1)+','+Y(meanOf(s,function(x){return x.gm;})).toFixed(1);});
  svg+='<polyline points="'+pts.join(' ')+'" fill="none" stroke="'+accent+'" stroke-opacity=".55" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><title>Running average of five works</title></polyline>';
 }
 // Works released the same year fan out sideways a little so none hides another.
 var seen={};
 byYear.forEach(function(w){
  var k=w.year,n=seen[k]=(seen[k]||0)+1;
  var dx=(n-1)*4*(n%2?1:-1);
  var cx=(X(w.year)+dx).toFixed(1),cy=Y(w.gm).toFixed(1);
  var fill=w.owned?'#34d399':accent;
  svg+='<g class="goatJump crDot" data-q="'+esc(w.title)+'" style="cursor:pointer"><title>'+esc(w.title)+' ('+w.year+') · '+matchWordC()+' '+w.gm+' · Critics ~'+w.crit+' · '+esc(audTitle(w))+(w.owned?' · Owned':'')+(w.goat?' · Gold favorite':'')+'</title>'
   +'<circle cx="'+cx+'" cy="'+cy+'" r="9" fill="transparent"/>'
   +'<circle cx="'+cx+'" cy="'+cy+'" r="'+(w.goat?5.5:4.5)+'" fill="'+fill+'" fill-opacity="'+(w.owned?1:.8)+'" stroke="'+(w.goat?'#fbbf24':'#0f172a')+'" stroke-width="'+(w.goat?2:1.2)+'"/></g>';
 });
 svg+='</svg>';
 var legend='<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-slate-500 mt-1"><span><span class="inline-block w-2 h-2 rounded-full align-middle mr-1" style="background:'+accent+'"></span>On ledger</span><span><span class="inline-block w-2 h-2 rounded-full align-middle mr-1" style="background:#34d399"></span>Owned</span><span><span class="inline-block w-2 h-2 rounded-full align-middle mr-1" style="border:2px solid #fbbf24"></span>Gold favorite</span>'+(byYear.length>=5?'<span><span class="inline-block w-4 align-middle mr-1" style="border-top:2px solid '+accent+';opacity:.6"></span>5-work average</span>':'')+(pk?'<span><span class="inline-block w-3 h-2 align-middle mr-1" style="background:#fbbf2420"></span>Peak era</span>':'')+'<span class="ml-auto">Click a dot to open it</span></div>';
 return '<div class="mt-4 rounded-lg border border-slate-800 bg-slate-950/40 p-3"><div class="flex items-baseline justify-between gap-2"><div class="lbl">Career · '+(creatorPersonal()?'your match':'score')+' by year</div></div><div class="overflow-x-auto"><div style="min-width:560px">'+svg+'</div></div>'+legend+'</div>';
}

function dossierRow(w,rank,tab){
 var k=KM[w.kind];
 return '<div class="crRow flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-slate-800/40 goatJump cursor-pointer" data-q="'+esc(w.title)+'" title="Open '+esc(w.title)+' in the Global Controller">'
  +(rank?'<span class="w-6 text-right text-[11px] tabular-nums text-slate-600 shrink-0">'+rank+'</span>':'')
  +'<span class="w-10 text-[11px] tabular-nums text-slate-500 shrink-0">'+w.year+'</span>'
  +'<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'" title="'+esc(k.label)+'"></span>'
  +'<span class="flex-1 min-w-0"><span class="text-[13px] text-slate-100 truncate block">'+esc(w.title)+(w.owned?' <span class="text-emerald-400 text-[11px]" title="Owned">◆</span>':'')+(typeof w.myRating==='number'?' <span class="text-teal-300 text-[10.5px] tabular-nums" title="Your rating">★'+w.myRating.toFixed(1)+'</span>':'')+'</span>'
  +'<span class="text-[10.5px] text-slate-500 truncate block hidden sm:block">'+esc((w.genres||[]).slice(0,3).join(' · '))+(w.span?' · '+esc(w.span):'')+'</span></span>'
  +'<span class="w-9 text-center text-[11px] tabular-nums text-slate-500 shrink-0" title="Critics’ score ~'+w.crit+'/100 (estimate)">~'+w.crit+'</span>'
  +'<span class="w-9 text-center text-[11px] tabular-nums text-slate-400 shrink-0 hidden sm:inline" title="'+esc(audTitle(w))+'">'+audLabel(w)+'</span>'
  +'<span class="w-10 text-center text-[12px] tabular-nums font-bold shrink-0 rounded" style="color:'+(w.goat?'#fbbf24':dossierAccent(tab))+';background:'+(w.goat?'#fbbf2414':dossierAccent(tab)+'14')+'" title="'+(w.goat?'One of your Gold favorites · ':'')+(creatorPersonal()?'Your match':'Overall score')+' '+w.gm+'/100">'+(w.goat?'★':'')+w.gm+'</span>'
  +'</div>';
}

function dossierList(works,tab){
 var sortKey=hasKey(DOSSIER_SORTS,dossierState.sort)?dossierState.sort:'year';
 var showKey=hasKey(DOSSIER_SHOW,dossierState.show)?dossierState.show:'all';
 var shown=works.filter(DOSSIER_SHOW[showKey].test);
 var counts={};Object.keys(DOSSIER_SHOW).forEach(function(k){counts[k]=works.filter(DOSSIER_SHOW[k].test).length;});
 var seg=function(id,defs,cur,extra){return '<div class="seg" id="'+id+'" role="group" style="flex:0 0 auto">'+Object.keys(defs).map(function(k){return '<button type="button" data-v="'+k+'" class="'+(k===cur?'on':'')+'" aria-pressed="'+(k===cur)+'">'+defs[k].label+(extra?' <span class="text-slate-500">'+extra[k]+'</span>':'')+'</button>';}).join('')+'</div>';};
 var head='<div class="flex flex-wrap items-center gap-x-4 gap-y-2 mt-4 mb-2"><div class="flex items-center gap-2"><span class="lbl">Order</span>'+seg('crDosSort',DOSSIER_SORTS,sortKey)+'</div><div class="flex items-center gap-2"><span class="lbl">Show</span>'+seg('crDosShow',DOSSIER_SHOW,showKey,counts)+'</div>'
  +'<div class="ml-auto hidden sm:flex items-center gap-2.5 text-[10px] tracking-wider uppercase text-slate-600 pr-2"><span class="w-9 text-center">Crit</span><span class="w-9 text-center">Aud</span><span class="w-10 text-center">'+matchWordC()+'</span></div></div>';
 if(!shown.length)return head+'<div class="text-center text-slate-500 text-sm py-8">'+(showKey==='owned'?'You don’t own any of these yet.':'You own every one of these. ◆ Complete set.')+'</div>';
 var body;
 if(sortKey==='year'){
  var groups={};shown.slice().sort(DOSSIER_SORTS.year.fn).forEach(function(w){var d=Math.floor(w.year/10)*10;(groups[d]=groups[d]||[]).push(w);});
  body=Object.keys(groups).sort().map(function(d){var g=groups[d];var own=g.filter(function(w){return w.owned;}).length;
   return '<div class="mt-2"><div class="flex items-baseline gap-2 px-2 py-1 sticky z-[1] border-b border-slate-800/70" style="top:-1rem;padding-top:.5rem;background:var(--dosBg,#0b1120)"><span class="text-[13px] font-bold text-slate-200">'+d+'s</span><span class="text-[10.5px] text-slate-500">'+g.length+' '+(g.length===1?'work':'works')+(own?' · '+own+' owned':'')+' · avg '+matchWordC().toLowerCase()+' '+Math.round(meanOf(g,function(w){return w.gm;}))+'</span></div>'+g.map(function(w){return dossierRow(w,0,tab);}).join('')+'</div>';}).join('');
 }else{
  var ranked=sortKey==='gm'?shown.slice():shown.slice().sort(DOSSIER_SORTS[sortKey].fn);
  body=ranked.map(function(w,i){return dossierRow(w,i+1,tab);}).join('');
 }
 return head+'<div class="crDosList">'+body+'</div>';
}

function renderCreatorDossier(ALL,$){
 var el=$('#creatorDossier');if(!el||!dossierState.name)return;
 var hit=findCreator(dossierState.name);if(!hit)return;
 var c=hit[0],tab=hit[1],accent=dossierAccent(tab);
 var works=worksFor(c.name,ALL);
 var label=tab==='directors'?'Director · Pantheon':(tab==='authors'?'Author · Pantheon':'Gaming Auteur');
 var sig=tab==='auteurs'?c.designPhilosophy:c.visualSignature;
 $('#crDosHead').innerHTML='<div class="lbl" style="color:'+accent+'">'+label+'</div>'
  +'<h2 id="crDosName" class="text-2xl font-extrabold text-slate-50 leading-tight mt-1">'+esc(c.name)+'</h2>'
  +'<div class="flex flex-wrap gap-1.5 mt-2">'+c.activeEras.map(function(e){return /Present$/.test(e)?'<span class="chip"><span style="color:#7dd3fc">●</span> '+esc(e)+'</span>':'<span class="chip">'+esc(e)+'</span>';}).join('')+careerChip(c)+filmographyChip(c,tab)+'</div>';
 $('#crDosBody').innerHTML=(sig?'<p class="text-[12.5px] text-slate-300 leading-relaxed max-w-3xl">'+esc(sig)+'</p>':'')
  +'<div class="flex flex-wrap gap-1.5 mt-2.5">'+c.primaryThemes.slice().sort(function(a,b){return a.localeCompare(b);}).map(function(t){var tc=themeColor(t);return '<span class="chip" style="color:'+tc+';background:'+tc+'1f;border-color:'+tc+'66;font-weight:600">'+esc(t)+'</span>';}).join('')+'</div>'
  +'<div class="mt-4">'+(works.length?dossierStats(c,tab,works):'<div class="text-slate-500 text-sm">No works on the ledger yet.</div>')+'</div>'
  +(works.length?dossierChart(c,tab,works)+dossierList(works,tab):'');
 $('#crDosFoot').innerHTML=works.length?'<span class="goatJump cursor-pointer text-[12px] text-teal-400 hover:text-teal-300" data-q="'+esc(c.name)+'">View all '+works.length+' in the Global Controller →</span>':'';
}
var dossierReturnFocus=null;
function openCreatorDossier(name,ALL,$){
 var el=$('#creatorDossier');if(!el||!findCreator(name))return;
 if(dossierState.name!==name){dossierState.sort='year';dossierState.show='all';}
 dossierState.name=name;
 dossierReturnFocus=document.activeElement;
 renderCreatorDossier(ALL,$);
 el.classList.remove('hidden');
 document.body.classList.add('overflow-hidden');
 var sc=$('#crDosScroll');if(sc)sc.scrollTop=0;
 var cl=$('#crDosClose');if(cl)cl.focus();
}
function closeCreatorDossier($){
 var el=$('#creatorDossier');if(!el||el.classList.contains('hidden'))return;
 el.classList.add('hidden');
 document.body.classList.remove('overflow-hidden');
 dossierState.name=null;
 if(dossierReturnFocus&&document.contains(dossierReturnFocus))dossierReturnFocus.focus();
 dossierReturnFocus=null;
}

// One line over the grid: what the cards on screen add up to, counting a work once even when two
// cards share it, and ending on what is most worth acting on: the works you would love but do not own.
function paintCreatorSummary(pairs,ALL,$){
 var el=$('#creatorSummary');if(!el)return;
 if(!pairs.length){el.innerHTML='';return;}
 var works=0,owned=0,tried=0,gold=0,loveToGet=0,seen=new Set();
 pairs.forEach(function(p){creatorStats(p[0],ALL).list.forEach(function(w){if(seen.has(w.id))return;seen.add(w.id);works++;if(w.owned)owned++;if(workTried(w))tried++;if(w.goat)gold++;if(!w.owned&&w.gm>=CREATOR_LOVE_AT)loveToGet++;});});
 var stat=function(n,l,c,title){return '<span'+(title?' title="'+esc(title)+'"':'')+'><span class="font-bold tabular-nums" style="color:'+(c||'#e2e8f0')+'">'+n.toLocaleString()+'</span> '+l+'</span>';};
 var personal=creatorPersonal();
 el.innerHTML=stat(pairs.length,pairs.length===1?'creator':'creators')
  +stat(works,'works on the ledger','#a5b4fc')
  +stat(owned,'owned ('+(works?Math.round(owned/works*100):0)+'%)','#34d399')
  +stat(tried,'tried','#e2e8f0','Works you have rated, tiered, finished or own')
  +(gold?stat(gold,'Gold favorites','#fbbf24'):'')
  +stat(loveToGet,'at '+CREATOR_LOVE_AT+'+ not owned yet','#5eead4',(personal?'Works you would love (a match of ':'Works scoring ')+CREATOR_LOVE_AT+' or more) that are not in your collection: sort by Best next to collect to see whose come first');
}
