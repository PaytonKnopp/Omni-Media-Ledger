// VIEW 4 · REFERENCE MATRICES, extracted out of initApp() in ledger-app.js.
//
// matrixRow/slugify (app/cards.js) and esc/KM (also app/cards.js) are already pure and global.
// $ and $$ are declared inside initApp() (they close over `document`, nothing else), so
// renderMatrixNav/renderMatrices take them as explicit parameters rather than assuming a global
// that does not exist at this file's load time.
//
// MATRIX_TITLES/matrixOwn/matrixNavQ used to be `var`s local to initApp(); moving their
// declarations here with the functions that read/write them keeps that the same single copy:
// initApp() is only ever called once (see ARCHITECTURE.md "Boot sequence"), so a `var` at the top
// level of a classic <script> is as global as one declared inside initApp() used to be, and every
// other place in ledger-app.js that reads or sets matrixOwn/matrixNavQ (the ownership/search
// handlers, scheduleURLSync, paramsToState, applyStateToStaticControls) keeps working unchanged.
//
// matrixMedium (the medium buttons) works the same way: ledger-app.js's click handler, URL sync
// (mxMed) and restore read and set this file's single copy.
//
// renderMatrices() also reads the corpus, so it takes `ALL` as a parameter rather than closing
// over it.
'use strict';

// MATRIX_TITLES was being collected every render and never read anywhere -- the quick-jump nav
// below is what that collection was clearly meant to drive; with 20 independently-scrolling
// panels on one page there was previously no way to reach e.g. "Scariest" without scrolling past
// 19 others first.
var MATRIX_TITLES=[];
// Ownership filter: one button that cycles All -> Owned only -> Not owned -> All, the Global
// Controller's "◆ Owned only" and "○ Not owned" in one control. 'all' | 'owned' | 'unowned'.
var matrixOwn='all';
var MATRIX_OWN_NEXT={all:'owned',owned:'unowned',unowned:'all'};
function matrixOwnValid(v){return v==='all'||v==='owned'||v==='unowned';}
function matrixOwnOk(x){return matrixOwn==='all'||(matrixOwn==='owned'?!!x.owned:!x.owned);}
var matrixNavQ='';
// Medium filter (the All / Movies / TV / Games / Books buttons above the brackets). Like "Owned
// only", it narrows every bracket at once and leaves each bracket's own bar and order untouched, so
// "Movies" shows the best films of each bracket, ranked 01, 02, ... among films. It is applied
// before a bracket's row cap (Western and War show their top 24), so a medium still gets its own
// top 24 rather than whatever of it survived the all-media top 24.
var matrixMedium='all';
var MATRIX_MEDIA={movie:['film','films'],tv:['TV series','TV series'],game:['game','games'],book:['book','books']};
function matrixMediumValid(m){return m==='all'||Object.prototype.hasOwnProperty.call(MATRIX_MEDIA,m);}
// Who a bracket's rows can be: a bracket with `kinds` only ranks those media, and says so when the
// medium filter asks for another one, instead of showing an empty panel as if nothing qualified.
// `ignoreOwn` gives the rows before the ownership filter, to tell "you own all of these" apart from
// "nothing of this medium reaches the bar" when a bracket comes up empty.
function matrixPool(b,ignoreOwn){
 return b.arr.filter(function(x){
  return (!b.kinds||b.kinds.indexOf(x.kind)>=0)&&(matrixMedium==='all'||x.kind===matrixMedium)&&(ignoreOwn||matrixOwnOk(x));});
}
function matrixApplies(b){return matrixMedium==='all'||!b.kinds||b.kinds.indexOf(matrixMedium)>=0;}
function matrixBlock(b){
 var title=b.title;
 if(MATRIX_TITLES.indexOf(title)<0)MATRIX_TITLES.push(title);
 var applies=matrixApplies(b);
 var pool=applies?matrixPool(b):[];
 var shown=b.cap?pool.slice(0,b.cap):pool;
 b.empty=!shown.length;
 var med=matrixMedium==='all'?null:MATRIX_MEDIA[matrixMedium];
 var ownWord=matrixOwn==='owned'?'owned':matrixOwn==='unowned'?(med?'unowned':'not owned'):'';
 var noun=ownWord+(med?(ownWord?' ':'')+med[shown.length===1&&pool.length===1?0:1]:'');
 var num=pool.length>shown.length?shown.length+' of '+pool.length:String(shown.length);
 var countLabel=!applies?'n/a':num+' '+(noun||'qualify');
 // The jump-to pills repeat the count; with a medium picked the note above already names it, so a
 // pill carries just the number ("24 of 64"), which keeps the longest bracket names on one line.
 var navLabel=!applies?'n/a':med?num:countLabel;
 var empty;
 if(!applies)empty='Doesn’t apply to '+med[1]+' — '+b.na+'.';
 else if(matrixOwn!=='all'&&matrixPool(b,true).length){
  empty=matrixOwn==='owned'?(med?'None of your owned '+med[1]+' are in this bracket yet.':'None of these are in your collection yet.')
   :(med?'You own every '+med[0]+' in this bracket.':'You own everything in this bracket.');
 }else{
  empty='No '+(med?med[1]:'works')+' reach this bracket’s bar yet.';
  // Say how close the medium gets, so an empty bracket explains itself: books' scores on several
  // indices top out below bars that were set across every medium (Performance peaks near 81).
  if(med&&b.min){
   var key=b.min[0],best=0;
   b.corpus.forEach(function(x){if(x.kind===matrixMedium&&x[key]>best)best=x[key];});
   if(best>0)empty='No '+med[1]+' clear this bracket’s bar of '+b.min[1]+' yet — the closest scores '+best+'.';
  }
 }
 return '<div class="panel overflow-hidden fade-in'+(shown.length?'':' mxEmpty')+'" id="mx-'+slugify(title)+'" data-count="'+shown.length+'" data-nav="'+navLabel+'"><div class="px-4 pt-4 pb-3 border-b border-slate-800/70">'
 +'<div class="flex items-baseline justify-between gap-2"><h3 class="text-[12px] font-bold tracking-[.14em] text-slate-100 uppercase">'+title+'</h3><span class="chip'+(med&&shown.length?' mxMedChip':'')+'"'+(med&&shown.length?' style="--mc:'+KM[matrixMedium].c+'"':'')+'>'+countLabel+'</span></div>'
 +'<p class="text-[11px] text-slate-500 mt-1.5 leading-relaxed">'+b.sub+'</p>'
 +(shown.length?'<div class="flex flex-wrap justify-end gap-2 sm:gap-2.5 mt-2.5">'+b.heads.map(h=>'<span class="lbl w-14 sm:w-24 text-right">'+h+'</span>').join('')+'</div>':'')+'</div>'
 +(shown.length?'<div class="matrixScroll max-h-[460px] overflow-y-auto">'+(function(){var rk=matrixRanks(b,shown);return shown.map((it,i)=>matrixRow(it,rk[i].n-1,b.cols(it),rk[i].tie)).join('');})()+'</div>':'<div class="mxEmptyMsg px-4 py-5 text-center text-slate-500 text-[12px]">'+empty+'</div>')+'</div>';
}
// One fixed order for every bracket, so a ranking never depends on where a work happens to sit in
// the data files: the bracket's own index (or `key`, e.g. 4K Reference's transfer + audio + cinema
// total) first, then each column it shows, then overall score, critic score and title. Works level on
// the index were previously left in file order, which put e.g. a 2026 addition after older works
// it ties with for no reason.
function matrixCompare(b,x,y){
 var kx=b.key?b.key(x):b.cols(x)[0][0],ky=b.key?b.key(y):b.cols(y)[0][0];
 if(ky!==kx)return ky-kx;
 var cx=b.cols(x),cy=b.cols(y);
 for(var i=0;i<cx.length;i++){if(cy[i][0]!==cx[i][0])return cy[i][0]-cx[i][0];}
 return (y.ovr-x.ovr)||(y.crit-x.crit)||String(x.title).localeCompare(String(y.title))||String(x.id).localeCompare(String(y.id));
}
// Ranks as shown: works level on the index and on every column shown share a rank (standard
// competition ranking, 1 2 2 4), marked "=" so a tie on screen is never presented as an order.
function matrixRanks(b,shown){
 var sig=function(x){return (b.key?b.key(x):'')+'|'+b.cols(x).map(function(c){return c[0];}).join('|');};
 var out=[],prev=null,rank=0;
 shown.forEach(function(x,i){var s=sig(x);if(s!==prev){rank=i+1;prev=s;}out.push({n:rank,tie:false,s:s});});
 out.forEach(function(r,i){r.tie=(i>0&&out[i-1].s===r.s)||(i<out.length-1&&out[i+1].s===r.s);});
 return out;
}
function renderMatrixNav($){
 var el=$('#matrixNav');if(!el)return;
 var q=(matrixNavQ||'').trim().toLowerCase();
 var titles=q?MATRIX_TITLES.filter(function(t){return t.toLowerCase().indexOf(q)>=0;}):MATRIX_TITLES;
 var tint=matrixMedium!=='all'?KM[matrixMedium].c:matrixOwn==='owned'?'#34d399':matrixOwn==='unowned'?'#fca5a5':'';
 el.innerHTML=titles.length?titles.map(function(t){var label=t.replace(/&amp;/g,'&').replace(/&ge;/g,'≥').replace(/&le;/g,'≤');
  var slug=slugify(t);var panel=document.getElementById('mx-'+slug);var countLabel=panel?panel.dataset.nav||'':'';
  var none=panel&&panel.dataset.count==='0';
  return '<a href="#mx-'+slug+'" class="matrixNavLink'+(none?' mxNavNone':'')+' text-[10.5px] px-2.5 py-1 rounded-lg border border-slate-700 text-slate-400 hover:border-indigo-500 hover:text-indigo-300 transition-colors whitespace-nowrap flex items-center gap-1.5" data-anchor="mx-'+slug+'">'+label+(countLabel?'<span class="text-slate-600">·</span><span class="tabular-nums"'+(tint&&!none?' style="color:'+tint+'"':'')+'>'+countLabel+'</span>':'')+'</a>';}).join('')
  :'<div class="text-[11px] text-slate-500 px-1 py-1">No brackets match “'+esc(q)+'”.</div>';
}
// The medium buttons are static markup (index.html); each render re-marks the active one and
// refreshes its count: how many different works of that medium make at least one bracket, under
// the current ownership setting -- so a medium with nothing to show reads 0 before it is picked.
function syncMatrixMediumSeg($,$$,brackets){
 var seen={all:new Set(),movie:new Set(),tv:new Set(),game:new Set(),book:new Set()};
 brackets.forEach(function(b){b.arr.forEach(function(x){
  if(b.kinds&&b.kinds.indexOf(x.kind)<0)return;if(!matrixOwnOk(x))return;
  if(seen[x.kind])seen[x.kind].add(x.id);seen.all.add(x.id);});});
 $$('#matrixMedSeg button[data-mx]').forEach(function(btn){
  var m=btn.dataset.mx,on=m===matrixMedium,n=seen[m]?seen[m].size:0;
  btn.classList.toggle('on',on);btn.setAttribute('aria-pressed',on?'true':'false');
  var c=btn.querySelector('.mxMedCount');if(c)c.textContent=n.toLocaleString();
  var what=m==='all'?(n===1?'work':'works'):MATRIX_MEDIA[m][n===1?0:1];
  btn.title=n.toLocaleString()+' '+(matrixOwn==='owned'?'owned ':matrixOwn==='unowned'?'unowned ':'')+what+' in at least one bracket';
 });
}
// The ownership button shows where it is in its cycle: its box (empty / ✓ / −), its label, and
// three step dots; its tooltip and accessible name say what the next click does.
var MATRIX_OWN_TEXT={all:'Owned only',owned:'Owned only',unowned:'Not owned'};
var MATRIX_OWN_SAYS={all:'showing every work',owned:'showing only works you own',unowned:'showing only works you don’t own'};
var MATRIX_OWN_CLICK={all:'show only works you own',owned:'show only works you don’t own',unowned:'show every work again'};
function syncMatrixOwnBtn($){
 var btn=$('#matrixOwnBtn');if(!btn)return;
 btn.dataset.own=matrixOwn;
 btn.setAttribute('aria-pressed',matrixOwn==='all'?'false':'true');
 var l=btn.querySelector('.mxOwnLbl');if(l)l.textContent=MATRIX_OWN_TEXT[matrixOwn];
 var say='Ownership: '+MATRIX_OWN_SAYS[matrixOwn]+'. Click to '+MATRIX_OWN_CLICK[matrixOwn]+'.';
 btn.title=say;btn.setAttribute('aria-label',say);
}
function renderMatrices(ALL,$,$$){
 MATRIX_TITLES=[];
 if(!matrixMediumValid(matrixMedium))matrixMedium='all';
 if(!matrixOwnValid(matrixOwn))matrixOwn='all';
 // One bracket: its rows (every work over the bar, best first), the bars each row shows, and
 // optionally `cap` (rows shown, after the medium/owned filters), `kinds` + `na` (the media it
 // ranks, and why it does not apply to the rest) and `min` (its index and bar, for the empty note).
 function D(title,sub,arr,cols,heads,opts){
  var b=Object.assign({title:title,sub:sub,cols:cols,heads:heads,corpus:ALL},opts||{});
  b.arr=arr.slice().sort(function(x,y){return matrixCompare(b,x,y);});
  return b;
 }
 // Films & series only, as its subtitle says: a book's fid slots hold prose craft and idea density,
 // and a game's engine and art direction, so neither is a disc transfer or an object-audio mix.
 const ref=ALL.filter(x=>(x.kind==='movie'||x.kind==='tv')&&x.fid[0][1]>=94&&x.fid[1][1]>=90).sort((a,b)=>(b.fid[0][1]+b.fid[1][1]+b.fid[2][1])-(a.fid[0][1]+a.fid[1][1]+a.fid[2][1]));
 const dread=ALL.filter(x=>x.dread>=90).sort((a,b)=>b.dread-a.dread);
 const myst=ALL.filter(x=>x.myst>=90).sort((a,b)=>b.myst-a.myst);
 const eldritch=ALL.filter(x=>x.ch>=78).sort((a,b)=>(b.ch-a.ch)||(b.dread-a.dread));
 // Western and War rank by overall score (critics, audience and craft), not GOAT match: match is
 // personal, and these brackets are the same for everyone (personal rankings live on GOAT Profile).
 const western=ALL.filter(x=>x.fam.indexOf('Western')>=0);
 const war=ALL.filter(x=>x.fam.indexOf('War')>=0);
 const brackets=[
  // Reference Matrices' brackets are listed alphabetically by title (icon/emoji ignored) so
  // they're easy to scan in order, both in this DOM/nav-building sequence and in the jump-to-
  // bracket pill nav that reads MATRIX_TITLES in this same push order (see matrixBlock/renderMatrixNav).
  D('📀 4K Physical UHD Reference Tier','Disc-pushing transfers and object-audio mixes for calibrated HDR rigs. Films &amp; series with Transfer &ge; 94 and Audio &ge; 90, ranked by all three scores combined.',ref,it=>[[it.fid[0][1],'#818cf8'],[it.fid[1][1],'#7dd3fc'],[it.fid[2][1],'#c4b5fd']],['Transfer','Audio','Cinema'],{key:it=>it.fid[0][1]+it.fid[1][1]+it.fid[2][1],kinds:['movie','tv'],na:'it ranks disc transfers and object-audio mixes, which only films and series have'})
  ,D('🎨 Aesthetic Beauty','Sheer visual/production beauty — the works most striking to simply look at. Beauty index ≥ 84.',ALL.filter(x=>x.beauty>=84).sort((a,b)=>(b.beauty-a.beauty)||(b.crit-a.crit)),it=>[[it.beauty,'#fda4af'],[it.crit,'#94a3b8']],['Beauty','Critic'],{min:['beauty',84]})
  ,D('🕳 Atmospheric Isolation &amp; Cosmic Dread','High-tension slow-burns across every medium. Dread / Immersion Index &ge; 90.',dread,it=>[[it.dread,'#fb7185'],[it.tech,'#818cf8']],['Dread','Tech'],{min:['dread',90]})
  ,D('🤠 Best Western &amp; Frontier','Gunfighters, open ranges, dark Americana and the closing of the frontier. Western family, ranked by overall score (critics, audience &amp; craft).',western,it=>[[it.ovr,'#d97706'],[it.crit,'#94a3b8']],['Overall','Critic'],{cap:24})
  ,D('🎭 Bravura Performances','Career-defining acting and voice work — the roles that carry their whole piece. Performance index ≥ 88.',ALL.filter(x=>x.perf>=88).sort((a,b)=>b.perf-a.perf),it=>[[it.perf,'#f472b6'],[it.crit,'#94a3b8']],['Perf','Critic'],{min:['perf',88]})
  ,D('😴 Comfort &amp; Warmth','Rainy-Sunday companions — the cozy, humane, restorative works to return to. Comfort index ≥ 74.',ALL.filter(x=>x.cozy>=74).sort((a,b)=>b.cozy-a.cozy),it=>[[it.cozy,'#fbbf24'],[it.aud,'#94a3b8']],['Comfort','Audience'],{min:['cozy',74]})
  ,D('🌌 Cosmic Awe &amp; Sense of Wonder','Vastness, transcendence, the sublime — works that make you feel small before something immense. Awe index ≥ 88.',ALL.filter(x=>x.awe>=88).sort((a,b)=>b.awe-a.awe),it=>[[it.awe,'#38bdf8'],[it.myst,'#34d399']],['Awe','Mind'],{min:['awe',88]})
  ,D('◉ Eldritch Cosmic Horror Canon','The void looks back: indifferent universes, unknowable entities, sanity under siege. Cosmic Horror Index &ge; 78 — anchored to your declared canon.',eldritch,it=>[[it.ch,'#c084fc'],[it.dread,'#fb7185']],['Cosmic','Dread'],{min:['ch',78]})
  ,D('🔁 Endlessly Rewatchable','Comfort-food favorites you would happily return to any night — low-friction, high-reward. Rewatchability index ≥ 78.',ALL.filter(x=>x.rewatch>=78).sort((a,b)=>(b.rewatch-a.rewatch)||(b.aud-a.aud)),it=>[[it.rewatch,'#5eead4'],[it.aud,'#94a3b8']],['Rewatch','Audience'],{min:['rewatch',78]})
  ,D('⚡ Genuine Shock &amp; The Twist','Gut-punch reveals and moments that rewrite everything before them. Shock index ≥ 80.',ALL.filter(x=>x.shock>=80).sort((a,b)=>b.shock-a.shock),it=>[[it.shock,'#fb923c'],[it.crit,'#94a3b8']],['Shock','Critic'],{min:['shock',80]})
  ,D('🫂 Genuine Warmth &amp; Humanity','The tender, generous, deeply humane works — kindness rendered with real craft. Warmth index ≥ 78.',ALL.filter(x=>x.warmth>=78).sort((a,b)=>(b.warmth-a.warmth)||(b.aud-a.aud)),it=>[[it.warmth,'#fdba74'],[it.aud,'#94a3b8']],['Warmth','Audience'],{min:['warmth',78]})
  ,D('🌍 Grounded &amp; Realistic','Life as it is, not stylized — plausible situations and real-world stakes, no genre gloss. Realism index ≥ 80.',ALL.filter(x=>x.real>=80).sort((a,b)=>(b.real-a.real)||(b.crit-a.crit)),it=>[[it.real,'#d4d4d8'],[it.crit,'#94a3b8']],['Real','Critic'],{min:['real',80]})
  ,D('⚛ Hard Science &amp; Big Ideas','Rigorous, idea-dense works — physics, cosmology, deep systems, real intellectual heft. Scientific index ≥ 80.',ALL.filter(x=>x.sci>=80).sort((a,b)=>b.sci-a.sci),it=>[[it.sci,'#22d3ee'],[it.myst,'#34d399']],['Science','Mind'],{min:['sci',80]})
  ,D('🏛 Historical Weight &amp; True Stories','Meticulously grounded history — the real events, rendered with rigor. Historical-accuracy index ≥ 72.',ALL.filter(x=>x.hist>=72).sort((a,b)=>b.hist-a.hist),it=>[[it.hist,'#a3e635'],[it.real,'#86efac']],['History','Real'],{min:['hist',72]})
  ,D('🗿 Iconic &amp; Culture-Defining','The landmarks — works that shaped the medium and lodged in the collective memory. Iconic index ≥ 84.',ALL.filter(x=>x.icon>=84).sort((a,b)=>(b.icon-a.icon)||(b.crit-a.crit)),it=>[[it.icon,'#fcd34d'],[it.crit,'#94a3b8']],['Iconic','Critic'],{min:['icon',84]})
  ,D('🧩 Mind-Bending Puzzles &amp; Ontological Mysteries','Structural labyrinths, recursive timelines, bottomless systems. Complexity &ge; 90.',myst,it=>[[it.myst,'#34d399'],[it.crit,'#94a3b8']],['Mind','Critic'],{min:['myst',90]})
  ,D('🌀 Reality-Bending &amp; Surreal','Dream logic, unreliable realities, the floor dropping out — works that warp perception. Reality-warp index ≥ 82.',ALL.filter(x=>x.reality>=82).sort((a,b)=>b.reality-a.reality),it=>[[it.reality,'#a78bfa'],[it.myst,'#34d399']],['Warp','Mind'],{min:['reality',82]})
  ,D('💀 Scariest — Pure Horror','Dread made physical — the works that get under your skin and stay there. Scare index ≥ 82.',ALL.filter(x=>x.scary>=82).sort((a,b)=>b.scary-a.scary),it=>[[it.scary,'#f87171'],[it.dread,'#fb7185']],['Scare','Dread'],{min:['scary',82]})
  ,D('♫ Soundtrack &amp; Audio Hall','Reference scores and sound design — the works that justify the speakers. Soundtrack index &ge; 90.',ALL.filter(x=>x.snd>=90&&idxApplies(x,'snd')).sort((a,b)=>b.snd-a.snd),it=>[[it.snd,'#7dd3fc'],[it.ref,'#818cf8']],['Audio','4K'],{kinds:['movie','tv','game'],na:'a book has no score or sound mix to rank',min:['snd',90]})
  ,D('💧 Tearjerker &amp; Emotional Gut-Punch','Bring tissues — the most devastating, moving works across every medium. Emotional index ≥ 86.',ALL.filter(x=>x.emo>=86).sort((a,b)=>b.emo-a.emo),it=>[[it.emo,'#f0abfc'],[it.crit,'#94a3b8']],['Emotion','Critic'],{min:['emo',86]})
  ,D('⚔ War &amp; Valor','The chaos, cost and brotherhood of combat — from the trenches to the beaches. War family, ranked by overall score (critics, audience &amp; craft).',war,it=>[[it.ovr,'#a3a3a3'],[it.real,'#86efac']],['Overall','Real'],{cap:24})
  ,D('😀 Wit &amp; Comedy Peak','The sharpest, funniest works across every medium — satire, farce, and perfect timing. Comedy index ≥ 74.',ALL.filter(x=>x.funny>=74).sort((a,b)=>b.funny-a.funny),it=>[[it.funny,'#fde047'],[it.aud,'#94a3b8']],['Funny','Audience'],{min:['funny',74]})];
 // Brackets with nothing to show under the current filters (4K Reference for books, say) go after
 // the ones that do, still alphabetical within each group, so a medium's results are never broken up
 // by "none here" panels. The jump-to nav keeps the alphabetical order, with those pills dimmed.
 var html=brackets.map(function(b){return {h:matrixBlock(b),empty:b.empty};});
 $('#matrixWrap').innerHTML=html.filter(function(o){return !o.empty;}).concat(html.filter(function(o){return o.empty;})).map(function(o){return o.h;}).join('');
 syncMatrixMediumSeg($,$$,brackets);
 syncMatrixOwnBtn($);
 var note=$('#matrixMedNote');
 if(note){
  if(matrixMedium==='all'&&matrixOwn==='all')note.innerHTML='';
  else{
   var withAny=brackets.filter(function(b){return matrixApplies(b)&&matrixPool(b).length>0;}).length;
   var medP=matrixMedium==='all'?null:MATRIX_MEDIA[matrixMedium][1];
   var what=matrixOwn==='owned'?(medP?'Each bracket ranked among your owned <b>'+medP+'</b> only':'Showing only works <b>you own</b>')
    :matrixOwn==='unowned'?(medP?'Each bracket ranked among <b>'+medP+'</b> you don’t own yet':'Showing only works <b>you don’t own</b> yet')
    :'Each bracket ranked among <b>'+medP+'</b> only';
   note.innerHTML=what+' · '+(withAny===brackets.length?'all '+brackets.length+' brackets have some':withAny+' of '+brackets.length+' brackets have some');
  }
 }
 renderMatrixNav($);
 var q=(matrixNavQ||'').trim().toLowerCase();
 if(q){$$('#matrixWrap > .panel').forEach(function(p){var h3=p.querySelector('h3');var match=h3&&h3.textContent.toLowerCase().indexOf(q)>=0;p.classList.toggle('hidden',!match);});}
}
