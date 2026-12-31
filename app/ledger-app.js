// The Omni-Media Ledger application.
//
// Everything here used to live inside index.html as a <script type="text/plain"> block that was
// read out and injected at runtime. That trick existed for one reason: the app reads the signed-in
// person's profile from localStorage as it initialises, so it must not run until the account has
// been resolved. The cost was steep -- no syntax highlighting, no breakpoints, no usable stack
// traces, and 3,000+ lines wedged into the middle of an HTML file.
//
// Wrapping the same code in initApp() removes the need for that entirely. This loads as an
// ordinary script (so editors and devtools treat it as real JavaScript), defines initApp, and does
// nothing else until account-sync calls it at exactly the moment the injection used to happen.
// Same code, same order, same timing -- just somewhere you can actually work on it.
'use strict';
function initApp(){

/* ===================== PERSONAL PROFILE (swap this to onboard a new person) =====================
   Everything above (movies/tvShows/videoGames/books/contenders) is shared reference data — the same
   for everyone who opens this file. Everything gathered onto PERSONAL_PROFILE below is the one
   person's layer: their owned collection, declared favorites, watchlist order, and the taste-engine
   weightings the scoring code reads. It's populated incrementally at each point downstream code
   needs it (so declaration order elsewhere in the file doesn't have to change), but every key here
   is independently safe to clear back to {} / [] / an empty Set to start a blank profile for someone
   new — the engine below runs fine against an empty profile, it just stops personalizing.
   NOT included yet: goatProfile.recs (the hand-written recommendation blurbs a few hundred lines
   down). Those are prose authored against Payton's specific declared canon, not a mechanical lookup,
   so making them regenerate per person is recommendation-engine work (see NOTES.md Phase 4), not a
   data move — folding them in here would just be moving text, not making it swappable. */
/* Loaded profile (from Export/Import below) takes over completely -- once someone has saved a
   profile to this browser, the hardcoded defaults below never re-apply, even for fields the saved
   profile leaves out. That's what makes "Reset to Blank" actually blank rather than falling back
   to Payton's canon. A fresh browser with nothing saved yet still boots from the defaults below,
   which today are Payton's own profile -- that's the "sample profile" until Phase 3 ships a real
   blank-first-run flow for new copies. */
// Which specialized index sliders show pinned to the main filter row (alongside the one genuinely
// fixed slider, ★ GOAT Match -- a personal-taste score with no equivalent elsewhere) for a profile
// that's never touched pinning itself. Technical Craft and Cosmic Horror are pinned by default here
// so a fresh profile's main row looks exactly like it always has -- but both are genuine members of
// the same pinnable pool as the other specialized indices, not permanently-fixed sliders, so either
// can be unpinned/re-pinned the same way any of them can. Declared this early since
// PERSONAL_PROFILE's own default-fallback construction below needs it.
const DEFAULT_PINNED_IDX=['tech','ref','snd','ch'];
// esc/KM live in app/cards.js (pure, closure-independent) now, loaded before this file.
let PROFILE_FROM_STORAGE=false;
const PERSONAL_PROFILE=(function(){
 try{const raw=localStorage.getItem('omniLedgerProfile');if(raw!==null){PROFILE_FROM_STORAGE=true;return JSON.parse(raw)||{};}}catch(e){console.warn('omniLedgerProfile failed',e);}
 return {};
})();
/* One-time migration: bookAffinity (books-only, a 0-100 match-score floor) is retired in favor of
   `ratings` (all four media kinds, a genuine personal 0-10 score to one decimal) -- ported straight
   across (/10) the first time a saved profile carrying the old field is loaded, then the old field
   is dropped and the migration is flagged done so a rating cleared afterward doesn't reappear on
   the next load. Written straight back to localStorage here, not through mutateProfile (which
   doesn't exist yet at this point in boot), so this only ever runs once per browser. */
if(PROFILE_FROM_STORAGE&&PERSONAL_PROFILE.bookAffinity&&!PERSONAL_PROFILE.ratingsMigratedFromBookAffinity){
 PERSONAL_PROFILE.ratings=PERSONAL_PROFILE.ratings||{};
 Object.keys(PERSONAL_PROFILE.bookAffinity).forEach(function(id){
  if(PERSONAL_PROFILE.ratings[id]===undefined)PERSONAL_PROFILE.ratings[id]=Math.round(PERSONAL_PROFILE.bookAffinity[id]/10*10)/10;
 });
 delete PERSONAL_PROFILE.bookAffinity;
 PERSONAL_PROFILE.ratingsMigratedFromBookAffinity=true;
 try{localStorage.setItem('omniLedgerProfile',JSON.stringify(PERSONAL_PROFILE));}catch(e){console.warn('omniLedgerProfile failed',e);}
}
/* Ten duplicate records were merged (RETIRED_WORK_IDS in app/format.js): a saved profile that
   rated, tiered or owned a retired id carries that onto the record that was kept, and ownership
   nobody has (DROPPED_OWNED_IDS) is removed. Runs every boot
   (it is a no-op once nothing retired remains), writes back only when something moved, and sends
   the matching media_status changes -- the retired id's row deleted, the kept one's upserted -- so
   the normalized table cannot resurrect a retired id through rebuildProfileFromMediaStatus. The
   profile blob itself syncs through the ordinary localStorage write. The watchlist is remapped
   where it is read, below. */
if(PROFILE_FROM_STORAGE){
 const remapped=remapRetiredIds(PERSONAL_PROFILE,null);
 if(remapped.changed){
  const beforeRemap=JSON.parse(JSON.stringify(PERSONAL_PROFILE));
  Object.keys(PERSONAL_PROFILE).forEach(function(k){delete PERSONAL_PROFILE[k];});
  Object.assign(PERSONAL_PROFILE,remapped.profile);
  try{localStorage.setItem('omniLedgerProfile',JSON.stringify(PERSONAL_PROFILE));}catch(e){console.warn('omniLedgerProfile failed',e);}
  try{if(typeof window.__omniSyncAfterChange==='function')window.__omniSyncAfterChange(diffMediaStatus(beforeRemap,PERSONAL_PROFILE));}catch(e){console.warn('media_status sync for retired ids failed',e);}
 }
}
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.watchlist={c78:1,c79:2,c80:3,c81:4,c82:5,c83:6,c97:7};
/* The contender watchlist: profile.watchlist maps a contender id to the order it was added in. Each
   contender is flagged onWatchlist for the view; a released one keeps its saved entry (it shows in
   the Your Watchlist area's "Out now" line until the quarterly refresh clears it from the file).
   Re-run on every profile change (recomputeProfileDerived), since the ♡ on a card edits the list. */
function applyContenderWatchlist(){
 const wl=PERSONAL_PROFILE.watchlist||{};
 contenders.forEach(c=>{c.onWatchlist=!!wl[c.id];});
}
applyContenderWatchlist();

/* ===================== UNIFIED ADAPTER LAYER ===================== */
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.ownedBooksExtra={'b01':'Paperback','b02':'Hardcover','b03':'Hardcover','b04':'Hardcover','b05':'Hardcover','b06':'Paperback','b07':'Paperback','b08':'Hardcover','b09':'Hardcover','b10':'Hardcover','b11':'Hardcover','b12':'Hardcover','b13':'Hardcover','b14':'Hardcover','b15':'Hardcover','b16':'Hardcover','b17':'Paperback','b18':'Hardcover','b19':'Hardcover','b20':'Hardcover','b21':'Hardcover','b22':'Hardcover','b23':'Hardcover','b24':'Hardcover','b25':'Hardcover','b26':'Hardcover','b27':'Hardcover','b28':'Hardcover','b29':'Paperback','b30':'Hardcover','b31':'Hardcover','b32':'Hardcover','b33':'Hardcover','b34':'Paperback','b35':'Hardcover','b36':'Hardcover','b37':'Hardcover','b38':'Hardcover','b39':'Hardcover','b40':'Hardcover','b41':'Hardcover','b42':'Hardcover','b43':'Hardcover','b44':'Hardcover','b45':'Paperback','b46':'Hardcover','b47':'Hardcover','b48':'Paperback','b49':'Hardcover','b50':'Paperback','b51':'Hardcover','b508':'Hardcover','b59':'Paperback','b60':'Paperback','b58':'Paperback','b71':'Paperback','b53':'Paperback','b96':'Hardcover','b100':'Hardcover','b88':'Hardcover','b56':'Paperback','b148':'Paperback','b74':'Paperback','b79':'Hardcover','b151':'Paperback','b152':'Paperback','b153':'Box Set','b154':'Box Set','b155':'Paperback','b156':'Paperback','b157':'Paperback','b158':'Hardcover','b159':'Paperback','b160':'Paperback','b168':'Hardcover','b161':'Hardcover','b162':'Hardcover','b163':'Hardcover','b164':'Hardcover','b165':'Hardcover','b166':'Hardcover','b167':'Hardcover','b169':'Hardcover','b170':'Hardcover','b171':'Hardcover'};
let OWNED_BOOKS_EXTRA=PERSONAL_PROFILE.ownedBooksExtra||{};
const OB=id=>OWNED_BOOKS_EXTRA[id]!==undefined;
/* Ownership is now stated per book, in ownedBooksExtra above -- the old "id<=51 is owned by
   convention" rule made a personal shelf fact a property of the corpus's numbering. The ceiling
   is kept at 0 so a profile saved before that change still loads with its books owned. */
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.ownedBookIdCeiling=0;
let OWNED_BOOK_ID_CEILING=PERSONAL_PROFILE.ownedBookIdCeiling||0;
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.ownedGameIds=['g45'];
const ALL=[
 ...movies.map(m=>({kind:'movie',id:m.id,title:m.title,year:m.year,creator:m.creator,org:m.studio,span:m.runtime+' min',mins:m.runtime,genres:m.genres,crit:m.metrics.criticalScore,aud:m.metrics.audienceScore,audRaw:m.metrics.audienceScore,audSrc:m.metrics.audienceSrc||null,
  tech:Math.round((m.physicalMediaFidelity.transferFidelity+m.physicalMediaFidelity.audioSoundscape+m.physicalMediaFidelity.cinematographyScore)/3),
  dread:m.atmosphericDreadIndex,myst:m.ontologicalComplexity,warmth:m.emotionalWarmth,comedy:m.comicIntent,beauty:m.aestheticBeauty,format:m.contextTags.formatType,vibe:m.contextTags.vibeTime,just:m.contextTags.justification,
  fid:[['4K Transfer',m.physicalMediaFidelity.transferFidelity],['Audio Soundscape',m.physicalMediaFidelity.audioSoundscape],['Cinematography',m.physicalMediaFidelity.cinematographyScore]],
  plats:[m.studio],provRaw:m.prov,owned:!!m.owned,physFormat:m.physFormat||(m.owned?'4K':null)})),
 ...tvShows.map(t=>({kind:'tv',id:t.id,title:t.title,year:t.year,creator:t.creator,org:t.networkStreamer,span:t.totalSeasons+(t.totalSeasons===1?' season':' seasons'),genres:t.genres,crit:t.metrics.criticalScore,aud:t.metrics.audienceScore,audRaw:t.metrics.audienceScore,audSrc:t.metrics.audienceSrc||null,
  tech:Math.round((t.physicalMediaFidelity.transferFidelity+t.physicalMediaFidelity.audioSoundscape+t.physicalMediaFidelity.cinematographyScore)/3),
  dread:t.atmosphericDreadIndex,myst:t.ontologicalComplexity,warmth:t.emotionalWarmth,comedy:t.comicIntent,beauty:t.aestheticBeauty,format:t.formats.structuralType,vibe:t.contextTags.vibeTime,just:t.contextTags.justification,
  fid:[['Master Transfer',t.physicalMediaFidelity.transferFidelity],['Audio Soundscape',t.physicalMediaFidelity.audioSoundscape],['Cinematography',t.physicalMediaFidelity.cinematographyScore]],
  plats:[t.networkStreamer],provRaw:t.prov,owned:!!t.owned,physFormat:t.physFormat||(t.owned?'Box Set':null)})),
 ...videoGames.map(g=>({kind:'game',id:g.id,title:g.title,year:g.year,creator:g.creator,org:g.platformAvailability.join(' · '),span:'~'+g.averagePlaytime+' hrs',genres:g.genres,crit:g.metrics.criticalScore,aud:g.metrics.audienceScore,audRaw:g.metrics.audienceScore,audSrc:null,
  tech:Math.round((g.engineeringFidelity.engineGraphicsPerformance+g.engineeringFidelity.artDirection)/2),
  dread:g.immersionTensionIndex,myst:g.systemsComplexity,warmth:g.emotionalWarmth,comedy:g.comicIntent,beauty:g.aestheticBeauty,format:'Interactive',vibe:g.contextTags.vibeTime,just:g.contextTags.justification,
  fid:[['Engine & Performance',g.engineeringFidelity.engineGraphicsPerformance],['Art Direction',g.engineeringFidelity.artDirection]],
  plats:g.platformAvailability.slice(),provRaw:g.prov,owned:PERSONAL_PROFILE.ownedGameIds&&PERSONAL_PROFILE.ownedGameIds.includes(g.id),physFormat:null})),
 ...books.map(bk=>({kind:'book',id:bk.id,title:bk.title,year:bk.year,creator:bk.creator,org:bk.publisher,span:bk.pages+' pages',genres:bk.genres,crit:bk.metrics.criticalScore,aud:bk.metrics.audienceScore,audRaw:bk.metrics.audienceScore,audSrc:null,
  tech:Math.round((bk.craft.proseCraft+bk.craft.ideaDensity)/2),
  dread:bk.atmosphericDreadIndex,myst:bk.ontologicalComplexity,warmth:bk.emotionalWarmth,comedy:bk.comicIntent,beauty:bk.aestheticBeauty,format:bk.contextTags.formatType,vibe:bk.contextTags.vibeTime,just:bk.contextTags.justification,
  fid:[['Prose Craft',bk.craft.proseCraft],['Idea Density',bk.craft.ideaDensity],['Edition Quality',bk.format==='Deluxe'?95:bk.format==='Hardcover'?85:75]],
  plats:[bk.publisher],bookFmt:bk.format,provRaw:bk.prov,owned:(parseInt(bk.id.slice(1))<=OWNED_BOOK_ID_CEILING||OB(bk.id)),physFormat:(parseInt(bk.id.slice(1))<=OWNED_BOOK_ID_CEILING?bk.format:(OB(bk.id)?OWNED_BOOKS_EXTRA[bk.id]:null))}))
];
const byId=new Map(ALL.map(x=>[x.id,x]));
// normalizeReceptionByKind() lives in app/scoring.js (pure, closure-independent), loaded before
// this file. Run once, here, before x.ovr/x.gm or anything else derives from x.crit/x.aud -- see
// its own comment for why raw RT/Metacritic/estimated numbers can't be combined as one scale.
normalizeReceptionByKind(ALL,'crit');
normalizeReceptionByKind(ALL,'aud');
/* The data-file baseline for ownership, captured once before any profile overlay is applied.
   Everything else about owning something comes from PERSONAL_PROFILE, and the profile can change
   while the app is running (see applyOwnershipFromProfile / recomputeProfileDerived below), so the
   overlay has to be re-appliable from a clean starting point rather than layered onto whatever the
   last toggle left behind. Films and series are the only kinds the corpus itself marks as owned;
   games and books are entirely profile-driven. */
ALL.forEach(x=>{const fromCorpus=(x.kind==='movie'||x.kind==='tv');x._baseOwned=fromCorpus&&!!x.owned;x._basePhys=fromCorpus?(x.physFormat||null):null;});
ALL.forEach(x=>{x.ovr=Math.round(((x.crit+x.aud+x.tech)/3)*10)/10;});
// provStampOf() lives in app/format.js (pure, closure-independent) now, loaded before this file.
ALL.forEach(x=>{const s=provStampOf(x.provRaw);delete x.provRaw;x.provStamp=s;x.prov=s.facts==='sourced'?'verified':'estimated';});
/* Owned physical collection, reconciled against the master shelf ledger (film/TV + books). */
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.ownedMedia={"m120":"4K","m106":"4K","m444":"4K","m384":"4K","m2035":"Blu-ray","m116":"Blu-ray","m89":"Blu-ray","m66":"4K","m117":"4K","m65":"4K","m118":"4K","m119":"4K","m01":"4K","m121":"4K","m103":"4K","m122":"4K","m39":"Blu-ray","m158":"Blu-ray","m37":"4K","m40":"4K","m63":"4K","m20":"4K","m81":"Blu-ray","m02":"4K","m84":"4K","m114":"4K","m64":"4K","m14":"4K","m108":"4K","m159":"4K","m06":"4K","m105":"Blu-ray","m07":"4K","m88":"4K","m56":"4K","m12":"4K","m123":"Blu-ray","m54":"4K","m10":"Blu-ray","m124":"4K","m125":"4K","m107":"Blu-ray","m104":"4K","m126":"Blu-ray","m127":"4K","m128":"Blu-ray","m101":"Blu-ray","m110":"Blu-ray","m129":"Blu-ray","m130":"4K","m131":"Blu-ray","m132":"Blu-ray","m133":"Blu-ray","m134":"4K","m135":"Blu-ray","m09":"4K","m109":"4K","m102":"Blu-ray","m136":"4K","m113":"Blu-ray","m137":"Blu-ray","m138":"Blu-ray","m139":"Blu-ray","m140":"Blu-ray","m141":"Blu-ray","m142":"Blu-ray","m143":"Blu-ray","m144":"4K","m115":"Blu-ray","m145":"Blu-ray","m146":"Blu-ray","m147":"4K","m148":"Blu-ray","m149":"4K","m150":"4K","m151":"Blu-ray","m152":"4K","m160":"4K","m111":"Blu-ray","m154":"Blu-ray","m155":"Blu-ray","m156":"4K","m157":"4K","m86":"4K","m112":"Blu-ray","t17":"Box Set","t97":"Box Set","t03":"Box Set","t10":"Box Set","t47":"Box Set","t13":"Box Set","t28":"Box Set","t101":"Box Set"};
let OWNED_MEDIA=PERSONAL_PROFILE.ownedMedia||{};
/* One canonical vocabulary for physical editions, applied once at load so every downstream
   reader (Collection groups, the per-item picker, the Upgrade Audit, Series cards, export)
   sees the same spellings no matter which era of the profile format wrote them:
     Softcover  -> Paperback   (the word actually meant)
     Boxed Set  -> Box Set
     BD/DVD     -> Blu-ray     (there is no combo edition; a combo pack is a Blu-ray)
     Deluxe     -> Hardcover on a book, Box Set on a disc (retired as an edition of its own)
   The default profile below no longer writes any of these -- not BD/DVD, Deluxe, Boxed Set or
   Softcover -- so a fresh account never picks one up; the aliases exist purely for profiles
   saved before this change. Normalizing on read rather
   than rewriting stored profiles keeps old exports and cloud rows loading correctly forever.
   PHYS_FORMAT_ALIASES/normPhysFormat() now live in app/format.js (pure, closure-independent),
   loaded before this file. */
/* Re-derives every item's owned flag and edition from the current PERSONAL_PROFILE, starting from
   the corpus baseline each time so it is safe to call again after the profile changes (marking
   something owned, setting an edition, importing a profile). Format normalization runs at the end
   of the same pass, so a profile written in an older vocabulary is canonicalized here too. */
// Bumped every time owned flags or match scores are re-derived (here and at the end of
// recomputeTasteScores), so anything memoized from them -- see derivedLookups() -- knows it is
// stale. A `var`, not a `let`: applyOwnershipFromProfile runs immediately below, before any later
// declaration would have left its temporal dead zone.
var _derivEpoch=0;
function applyOwnershipFromProfile(){
 OWNED_MEDIA=PERSONAL_PROFILE.ownedMedia||{};
 OWNED_BOOKS_EXTRA=PERSONAL_PROFILE.ownedBooksExtra||{};
 OWNED_BOOK_ID_CEILING=PERSONAL_PROFILE.ownedBookIdCeiling||0;
 const ownedGames=PERSONAL_PROFILE.ownedGameIds||[];
 ALL.forEach(x=>{
  x.owned=x._baseOwned;x.physFormat=x._basePhys;
  if(x.kind==='game')x.owned=ownedGames.indexOf(x.id)>=0;
  if(x.kind==='book'){
   if(parseInt(x.id.slice(1),10)<=OWNED_BOOK_ID_CEILING){x.owned=true;x.physFormat=x.bookFmt;}
   if(OB(x.id)){x.owned=true;x.physFormat=OWNED_BOOKS_EXTRA[x.id];}
  }
  if(OWNED_MEDIA[x.id]){x.owned=true;x.physFormat=OWNED_MEDIA[x.id];}
  x.physFormat=normPhysFormat(x.kind,x.physFormat);
 });
 _derivEpoch++;
}
applyOwnershipFromProfile();
let WL={};
try{const raw=localStorage.getItem('omniLedgerWatchlist');if(raw)WL=JSON.parse(raw)||{};}catch(e){WL={};}
// Retired duplicate ids (see the profile remap near the top): move a saved/completed entry onto the kept record.
{const r=remapRetiredIds(null,WL);if(r.changed){WL=r.watchlist;try{localStorage.setItem('omniLedgerWatchlist',JSON.stringify(WL));}catch(e){console.warn('omniLedgerWatchlist failed',e);}}}
// The stored profile and watchlist strings this tab last read or wrote -- see adoptStoredState.
let _profileRawSeen=null,_wlRawSeen=null;
/* The watchlist saves on the same path as every other edit you make. It used to be the odd one
   out: the localStorage write alone scheduled the slower, incidental-write sync, so a heart click
   took noticeably longer to reach the cloud than tiering the same title did. It carries no
   media_status rows of its own (only tier/owned state is normalized per title), but the snapshot
   that goes up holds the whole watchlist either way. */
function wlSave(){
 try{const written=JSON.stringify(WL);localStorage.setItem('omniLedgerWatchlist',written);_wlRawSeen=written;}catch(e){console.warn('omniLedgerWatchlist failed',e);}
 if(typeof window.__omniSyncAfterChange==='function')window.__omniSyncAfterChange([]);
}
function wlHas(id){return !!WL[id];}
// Watchlist edits start from the newest stored copy too (see adoptStoredState).
function wlToggle(id){syncFromStorage();if(WL[id])delete WL[id];else WL[id]={watched:false,added:Date.now()};wlSave();}
/* Completed -- watched, read or played -- lives on the watchlist entry, where it always did (the
   Watchlist tab's "Mark completed"). What changed is that it no longer needs the title to have been
   saved first: marking something done from any card creates an entry already in the Completed
   section, flagged `logOnly` so undoing it removes the entry again instead of leaving behind an
   "Up Next" item the person never asked for. Undoing a title that WAS queued first puts it back
   in Up Next. `doneAt` (epoch ms) is when it was finished -- stamped on completion, editable from
   the Watchlist tab; entries completed before it existed simply have none.

   Kept in omniLedgerWatchlist rather than the profile on purpose: that key already syncs, exports
   and imports as-is, and completion is a record of what you have done, not a taste signal, so it
   has no business re-running the scoring pass. */
function wlDone(id){const e=WL[id];return !!(e&&e.watched);}
function wlSetDone(id,v){
 syncFromStorage();
 const e=WL[id];
 if(v){
  if(!e)WL[id]={watched:true,added:Date.now(),doneAt:Date.now(),logOnly:true};
  else if(!e.watched){e.watched=true;e.doneAt=Date.now();}
  else return;
 }else{
  if(!e||!e.watched)return;
  // A log-only entry was never saved, so undoing it forgets it -- unless it is on To Buy, which keeps
  // it as a plain To Buy entry (no longer "log only": it is now something you saved on purpose).
  if(e.logOnly&&!e.buy)delete WL[id];
  else{e.watched=false;delete e.doneAt;delete e.logOnly;}
 }
 wlSave();
}
function wlSetDoneDate(id,ms){syncFromStorage();const e=WL[id];if(!e||!e.watched)return;if(ms)e.doneAt=ms;else delete e.doneAt;wlSave();}
/* To Buy is a second shelf inside the Watchlist tab and nowhere else: a saved title can be flagged
   `buy:true`, which moves it out of Up Next into its own list until it is moved back. It is a flag on
   the same entry (not a separate store), so it syncs, exports and merges title by title with
   everything else on the watchlist, and it never touches the taste profile or the scoring pass.
   It is independent of Completed: you can watch something and still want to own it, so finishing a
   title leaves it on To Buy, and a title can be both. Only a title on the watchlist can carry it. */
function wlBuying(id){const e=WL[id];return !!(e&&e.buy);}
function wlQueued(id){const e=WL[id];return !!(e&&!e.watched&&!e.buy);}
function wlSetBuy(id,v){
 syncFromStorage();
 const e=WL[id];
 if(!e)return false;
 if(v){if(e.buy)return false;e.buy=true;}
 else{if(!e.buy)return false;delete e.buy;}
 wlSave();
 return true;
}
const DONE_VERB={movie:'Watched',tv:'Watched',game:'Played',book:'Read'};
function doneVerb(it){return DONE_VERB[it&&it.kind]||'Completed';}

/* ===================== STATE & HELPERS ===================== */
const state={view:'controller',q:'',types:[],struct:'all',plats:[],minGoat:0,minMyRating:0,ratedOnly:false,unratedOnly:false,genres:[],genresExclude:[],ownedOnly:false,notOwnedOnly:false,doneOnly:false,notDoneOnly:false,franchiseOnly:false,standaloneOnly:false,limit:100,idx:{snd:0,ref:0,ch:0,emo:0,awe:0,cozy:0,perf:0,icon:0,scary:0,real:0,reality:0,shock:0,sci:0,funny:0,hist:0,vibe2:0,crit:0,aud:0,tech:0,dread:0,myst:0,warmth:0,comedy:0,beauty:0,runtime:0},ratings:[],tierFilter:[],tierFilterExclude:[],yearMin:null,yearMax:null,combine:false,sort:'overall',creatorTab:'directors',creatorSearch:'',creatorCareer:'all',creatorOwn:'all',creatorMatch:'all',creatorCrit:'all',creatorAud:'all',creatorThen:'none',goatType:'all',goatTierFilter:'all',goatSort:'match',goatDeclaredQ:'',portraitScope:'all',collSearchQ:'',collSort:'az',wlFilter:'todo',wlType:'all',wlSort:'added',wlSearchQ:'',creatorSearchScope:'all',creatorSort:'overall'};
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const on=(sel,ev,fn)=>{const el=$(sel);if(el)el.addEventListener(ev,fn);else console.warn('missing element:',sel);};
// esc/themeColor(+THEME_PALETTE) live in app/cards.js (pure, closure-independent) now.
/* `match` ranks by _m -- how well a work answers the filters currently pulled, blended with its
   standing (see computeMatch in app/match.js). computeMatch() has always run, on the filtered list,
   immediately before this sort is applied; until now nothing ever read the number it produced, so
   pulling "Scariest" to 80 narrowed the results correctly and then ordered them by overall critical
   standing -- the one thing the person had just said was not the question. */
/* `gm` breaks exact ties by your own rating, then by gmAlgo (the taste estimate before any tier or
   rating override), and only then by critics: every Gold sits at exactly 100, so without this the
   Gold block was ordered by critical score instead of by you. */
const SORTS={match:(a,b)=>((b._m||0)-(a._m||0))||(b.gm-a.gm)||(b.ovr-a.ovr),overall:(a,b)=>(b.ovr-a.ovr)||(b.crit-a.crit),gm:(a,b)=>(b.gm-a.gm)||((b.myRating==null?-1:b.myRating)-(a.myRating==null?-1:a.myRating))||((b.gmAlgo||0)-(a.gmAlgo||0))||(b.crit-a.crit),myrating:(a,b)=>((b.myRating==null?-1:b.myRating)-(a.myRating==null?-1:a.myRating))||a.title.localeCompare(b.title),cosmic:(a,b)=>(b.ch-a.ch)||(b.dread-a.dread),sound:(a,b)=>(idxApplies(b,'snd')-idxApplies(a,'snd'))||(b.snd-a.snd)||(b.crit-a.crit),ref4k:(a,b)=>(idxApplies(b,'ref')-idxApplies(a,'ref'))||(b.ref-a.ref)||(b.crit-a.crit),emotion:(a,b)=>(b.emo-a.emo)||(b.crit-a.crit),awe:(a,b)=>(b.awe-a.awe)||(b.crit-a.crit),comfort:(a,b)=>(b.cozy-a.cozy)||(b.aud-a.aud),perf:(a,b)=>(b.perf-a.perf)||(b.crit-a.crit),icon:(a,b)=>(b.icon-a.icon)||(b.crit-a.crit),scary:(a,b)=>(b.scary-a.scary)||(b.dread-a.dread),real:(a,b)=>(b.real-a.real)||(b.crit-a.crit),reality:(a,b)=>(b.reality-a.reality)||(b.myst-a.myst),shock:(a,b)=>(b.shock-a.shock)||(b.dread-a.dread),sci:(a,b)=>(b.sci-a.sci)||(b.myst-a.myst),funny:(a,b)=>(b.funny-a.funny)||(b.aud-a.aud),hist:(a,b)=>(b.hist-a.hist)||(b.crit-a.crit),vibe2:(a,b)=>(b.vibe2-a.vibe2)||(b.tech-a.tech),crit:(a,b)=>b.crit-a.crit,aud:(a,b)=>b.aud-a.aud,tech:(a,b)=>b.tech-a.tech,dread:(a,b)=>b.dread-a.dread,myst:(a,b)=>b.myst-a.myst,warmth:(a,b)=>(b.warmth||0)-(a.warmth||0)||(b.crit-a.crit),comedy:(a,b)=>(b.comedy||0)-(a.comedy||0)||(b.aud-a.aud),beauty:(a,b)=>(b.beauty||0)-(a.beauty||0)||(b.crit-a.crit),yearNew:(a,b)=>b.year-a.year,yearOld:(a,b)=>a.year-b.year,title:(a,b)=>a.title.localeCompare(b.title),
// Groups by tier first (unchanged), but within a tier now breaks ties by your own rating before
// falling back to title -- "My Tiers" is the one sort whose entire point is ranking by YOUR
// taste, so a Gold pick you rated 10 belongs above a Gold pick you rated 7 or never rated at all,
// not ordered by the algorithm's estimate. Unrated (null) sorts as -1, below any real rating but
// still inside its own tier group, and ties (including the unrated group itself) settle
// alphabetically rather than by GOAT Match, so an unrated pile reads as a browsable A-Z list
// instead of another algorithmic ranking.
tier:(a,b)=>(tierRank(b)-tierRank(a))||((b.myRating==null?-1:b.myRating)-(a.myRating==null?-1:a.myRating))||a.title.localeCompare(b.title)};

// Every filter is a question, and "Best Overall" -- the app-wide default -- answers a different
// one (what does the algorithm rate highest overall) than any of them asked. Filtering to "Rated
// by me only" or to a tier is a request to browse a small personal slice; pulling an index slider
// is a request for the works that best express that index. So switch to the sort that actually
// answers what was asked: the tier ladder plus your rating for a tier filter, your rating alone
// for "Rated by me only", and Best Match to Filters the moment any threshold slider is pulled --
// otherwise narrowing to Scariest >= 80 correctly finds 300 horror works and then hands them back
// ordered by critical consensus, which is the one thing the person just said was not the question.
// Only ever from that untouched default, though: once someone has deliberately picked a sort,
// leave it alone rather than yanking their choice out from under them on every slider nudge.
function maybeAutoSort(){
 if(state.sort!=='overall')return;
 var want=state.tierFilter.length?'tier':(state.ratedOnly?'myrating':(activeDims(state).length?'match':null));
 if(!want)return;
 state.sort=want;var ss=$('#sortSel');if(ss)ss.value=want;
}

const IDX_KEYS=['snd','ref','ch','emo','awe','cozy','perf','icon','scary','real','reality','shock','sci','funny','hist','vibe2','crit','aud','tech','dread','myst','warmth','comedy','beauty'];
// `skip` lets a caller ask "what would be in scope if this ONE facet's own selection were ignored,
// every other active filter left exactly as-is" -- that's the pool a facet chip's count should be
// computed against (so a genre chip shows how many results picking it would add to/from the REST of
// your filters, not how many exist in the untouched full corpus). filtered() itself is just this
// with nothing skipped. Keeping one predicate for both means a new filter added here automatically
// gets correct contextual counts everywhere, instead of a second hand-maintained copy drifting out
// of sync.
/* Omni-Search is app/search.js (accents and punctuation folded, every word matched in any order and
   any field, typos forgiven, a relevance bucket per hit); this is the corpus side of it. The index
   is built the first time anything is searched -- every field it reads is fixed once the adapter
   pass has run -- and each query's answer is cached, so re-filtering costs one Map lookup per work. */
let _searchIx=null;
const _searchIdMaps=new WeakMap();
function searchFieldsOf(x){
 return {title:x.title,creator:x.creator,other:[x.org,(x.plats||[]).join(' '),(x.genres||[]).join(' '),(x.fam||[]).join(' '),x.vibe,x.rating||'',String(x.year),(x.tags||[]).join(' '),x.lang&&x.lang!=='en'?languageName(x.lang):'']};
}
// Work id -> relevance bucket (lower is better) for everything matching `q`; null for no search.
function worksMatching(q){
 if(!_searchIx)_searchIx=buildSearchIndex(ALL,searchFieldsOf);
 const byIdx=searchQuery(_searchIx,q||'');
 if(!byIdx)return null;
 let m=_searchIdMaps.get(byIdx);
 if(!m){m=new Map();byIdx.forEach(function(b,i){m.set(ALL[i].id,b);});_searchIdMaps.set(byIdx,m);}
 return m;
}
// Best search match first, the list's own order inside each relevance bucket.
function bySearchThen(matches,cmp){return function(a,b){return (matches.get(a.id)-matches.get(b.id))||cmp(a,b);};}
function filteredSkipping(skip){
 const matches=worksMatching(state.q.trim());
 return ALL.filter(it=>{
  if(state.types.length&&!state.types.includes(it.kind))return false;
  if(it.kind==='tv'){
   if(state.struct==='limited'&&it.format!=='Limited/Mini-Series')return false;
   if(state.struct==='multi'&&it.format!=='Multi-Season Epic')return false;
  }
  if(state.plats.length&&!state.plats.some(p=>it.plats.includes(p)))return false;
  if(state.idx.runtime>0&&it.kind==='movie'&&it.mins&&it.mins>state.idx.runtime)return false;
  if(it.tech<state.idx.tech||it.gm<state.minGoat)return false;
  if(state.minMyRating>0&&(it.myRating==null||it.myRating<state.minMyRating))return false;
  if(state.ratedOnly&&it.myRating==null)return false;
  if(state.unratedOnly&&it.myRating!=null)return false;
  if(!skip||!skip.has('genre')){
   if((state.genres.length||state.genresExclude.length)&&!genreFacetPasses(it))return false;
  }
  if((!skip||!skip.has('rating'))&&state.ratings.length&&!state.ratings.includes(it.rating))return false;
  if(state.ownedOnly&&!it.owned)return false;
  if(state.notOwnedOnly&&it.owned)return false;
  if(state.doneOnly&&!wlDone(it.id))return false;
  if(state.notDoneOnly&&wlDone(it.id))return false;
  if(state.franchiseOnly&&!inFranchise(it))return false;
  if(state.standaloneOnly&&inFranchise(it))return false;
  if(!skip||!skip.has('tier')){
   if(state.tierFilter.length&&!state.tierFilter.some(t=>(t==='gold'&&it.goat)||(t==='silver'&&it.silver)||(t==='bronze'&&it.bronze)))return false;
   if(state.tierFilterExclude.length&&state.tierFilterExclude.some(t=>(t==='gold'&&it.goat)||(t==='silver'&&it.silver)||(t==='bronze'&&it.bronze)))return false;
  }
  // it[k]===undefined (a construct genuinely unscored for this work -- flagged, not guessed at,
  // per the rubric) must FAIL a minimum-threshold filter, not silently pass it: undefined<N is
  // false in JS, so a naive threshold check would let an unscored work through every "≥ N" filter
  // as if it had already cleared the bar. Every pre-existing IDX_KEYS entry always had a real
  // value, so this never came up before emotionalWarmth/comicIntent/aestheticBeauty, which can be
  // legitimately absent for a work RUBRIC.md's own evidence gate couldn't score.
  for(const k of IDX_KEYS){if(state.idx[k]>0&&(it[k]===undefined||it[k]<state.idx[k]||!idxApplies(it,k)))return false;}
  if(state.yearMin!=null&&it.year<state.yearMin)return false;
  if(state.yearMax!=null&&it.year>state.yearMax)return false;
  if(matches&&!matches.has(it.id))return false;
  return true;
 });
}
function filtered(){return filteredSkipping(null);}
// activeDims/computeMatch live in app/match.js (read only `state`, passed in) now.

// ring/microBar/frontBars/scoreRowHTML live in app/cards.js (pure, closure-independent) now.

/* ===================== VIEW 1 · GLOBAL CONTROLLER ===================== */
function summaryTraits(it){
 let dims=[['emotional depth',it.emo],['awe & spectacle',it.awe],['comfort',it.cozy],['iconic status',it.icon],['scares',it.scary],['reality-bending',it.reality],['shock',it.shock],['scientific rigor',it.sci],['humor',it.funny],['historical weight',it.hist],['atmosphere',it.vibe2],['cosmic dread',it.ch]];
 if(it.kind!=='book'){dims.push(['soundtrack',it.snd]);dims.push(['performances',it.perf]);}
 if(it.kind==='book'){dims.push(['prose & ideas',it.tech]);}
 dims.push(['realism',it.real]);
 return dims.filter(d=>d[1]>=80).sort((a,b)=>b[1]-a[1]).slice(0,3).map(d=>d[0]);
}
// Picks the best "anchor" work to cite as the reason for a recommendation, out of a candidate
// pool -- ranked Gold > Silver > Bronze > merely-owned first, then by match score within that tier,
// so the reasoning cites your strongest taste signal, not just whatever's owned.
// A rating is a taste signal as strong as a tier, so a work you rated highly is a reason worth
// citing even if you never tiered or bought it -- and a work you rated low is never cited as the
// reason for anything, owned or not ("because you own X" about something you scored a 3 is the
// opposite of true).
const ANCHOR_MIN_RATING=7;
function isTasteAnchor(x){
 if(x.goat||x.silver||x.bronze)return true;
 if(x.myRating!=null)return x.myRating>=ANCHOR_MIN_RATING;
 return !!x.owned;
}
function anchorRank(x){return x.goat?4:x.silver?3:x.bronze?2:x.myRating!=null?1:0;}
function bestAnchor(candidates){
 if(!candidates.length)return null;
 return candidates.slice().sort((a,b)=>(anchorRank(b)-anchorRank(a))||(b.gm-a.gm))[0];
}
function anchorPhrase(ex){
 return ex.goat?('one of your Gold favorites, '+esc(ex.title)):ex.silver?('your Silver favorite '+esc(ex.title)):ex.bronze?('your Bronze pick '+esc(ex.title)):ex.myRating!=null?('you rated '+esc(ex.title)+' '+(+ex.myRating.toFixed(1))+'/10'):('you own '+esc(ex.title));
}
// Already rated, tiered or finished: a companion suggestion ("cross over to...") pointing at one of
// these points somewhere the person has already been. Owned-but-unfinished still qualifies.
function isExperienced(x){return x.goat||x.silver||x.bronze||x.myRating!=null||wlDone(x.id);}
/* Per-card corpus lookups, memoized per scoring pass.

   whyRecommended and crossThread run for every card drawn, and each used to filter and sort the
   whole corpus from scratch -- at ~5,000 works and 100 cards that was most of what a tier click
   cost (a profile of the click path put these scans at well over half of it). Everything they rank
   by (owned/tier flags, gm, ovr) only changes when _derivEpoch does, so the pools and sort orders
   are built once per pass and shared by every card.

   The answers are identical, not approximately so: Array.prototype.sort is stable, and a stable
   sort commutes with a filter (sorting then filtering keeps the same relative order as filtering
   then sorting), so "first match in the pre-sorted list" is exactly "first element after filter +
   sort". The regression suite checks this against the original implementations across the corpus. */
var _lookupEpoch=-1,_lookups=null;
function derivedLookups(){
 if(_lookupEpoch!==_derivEpoch||!_lookups){
  _lookupEpoch=_derivEpoch;
  const byGm=ALL.slice().sort((a,b)=>b.gm-a.gm);
  // The same gm order, split by creator and by vibe, so a lookup for either walks only the works
  // that share it instead of the whole corpus (most creators have no work in another medium, and
  // the old scan paid for all ~5,000 entries to find that out).
  const byCreator=new Map(),byVibe=new Map();
  byGm.forEach(x=>{
   if(x.creator){let a=byCreator.get(x.creator);if(!a)byCreator.set(x.creator,a=[]);a.push(x);}
   if(x.vibe){let a=byVibe.get(x.vibe);if(!a)byVibe.set(x.vibe,a=[]);a.push(x);}
  });
  _lookups={
   signal:ALL.filter(isTasteAnchor),
   byGm:byGm,byCreator:byCreator,byVibe:byVibe,
   byGmOvr:ALL.slice().sort((a,b)=>(b.gm+b.ovr)-(a.gm+a.ovr))
  };
 }
 return _lookups;
}
function whyRecommended(it){
 // Only meaningful for discoveries: not for something you own, tiered, rated or have finished.
 // Same predicate as every other "what next" surface (isUntried), so a title marked watched stops
 // being explained as a recommendation the moment it leaves the lists.
 if(!isUntried(it)) return '';
 const signal=derivedLookups().signal;
 /* A "Because" is a claim about why the score is what it is, so it may only cite something the score
    actually used: a creator this work earns a positive creator weight for, a genre family one of its
    positively weighted genres belongs to, a vibe it earns a positive vibe weight for. Choosing the
    anchor by shared metadata alone once told the PK Sample that Blood Meridian "shares your taste for
    Literary & Poetry" while its own model weighted Literary, Literary Fiction and Fiction below zero. */
 const pos=(it.gmBoosts||[]).filter(b=>b[2]>0);
 const tax=(typeof GENRE_TAXONOMY!=='undefined')?GENRE_TAXONOMY:{};
 const boostedKeys=new Set(pos.filter(b=>b[0]==='genre').map(b=>String(b[1]).toLowerCase()));
 const backedFam=new Set();
 (it.genres||[]).forEach(tag=>{
  if(!(tax[tag]||[tag]).some(k=>boostedKeys.has(String(k).toLowerCase())))return;
  ((typeof GENRE_FAMILY_OF!=='undefined'&&GENRE_FAMILY_OF[tag])||[]).forEach(f=>backedFam.add(f));
 });
 // (a) Same creator as a taste signal (strongest): Gold/Silver/Bronze favorites first, owned items
 // as a fallback signal, all considered together and ranked by tier.
 if(it.creator&&pos.some(b=>b[0]==='creator'||b[0]==='author')){
  const sameCreator=signal.filter(x=>x.creator&&x.creator===it.creator&&x.id!==it.id);
  const ex=bestAnchor(sameCreator);
  if(ex){
   const noun=it.kind==='book'?'author':(it.kind==='game'?'studio':'director');
   return 'Because '+anchorPhrase(ex)+' \u2014 same '+noun+'.';
  }
 }
 // (b) Shared genre-family with a taste signal (tiered favorites ranked above merely-owned).
 const fams=(it.fam||[]).filter(f=>backedFam.has(f));
 if(fams.length){
  const sameKind=signal.filter(x=>x.kind===it.kind&&(x.fam||[]).some(f=>fams.includes(f)));
  const exSame=bestAnchor(sameKind);
  if(exSame){
   const sharedFam=fams.find(f=>(exSame.fam||[]).includes(f))||fams[0];
   return 'Because '+anchorPhrase(exSame)+' \u2014 shares your taste for '+esc(sharedFam)+'.';
  }
  // cross-medium fallback: same family, any medium
  const anyKind=signal.filter(x=>(x.fam||[]).some(f=>fams.includes(f)));
  const exAny=bestAnchor(anyKind);
  if(exAny){
   const sharedFam=fams.find(f=>(exAny.fam||[]).includes(f))||fams[0];
   return 'Matches your '+esc(sharedFam)+' taste ('+anchorPhrase(exAny)+').';
  }
 }
 // (c) Shared vibe with a taste signal.
 if(it.vibe&&pos.some(b=>b[0]==='vibe')){
  const sameVibe=signal.filter(x=>x.vibe===it.vibe);
  const ex=bestAnchor(sameVibe);
  if(ex){
   return 'Same mood as '+esc(ex.title)+' ('+esc(it.vibe)+').';
  }
 }
 return '';
}
function suggestedFormat(it){
 // Recommends the ideal edition to buy for THIS specific work, from its own quality profile.
 if(it.kind==='movie'||it.kind==='tv'){
  const cine=(it.fid&&it.fid[2])?it.fid[2][1]:it.tech;      // cinematography
  const trans=(it.fid&&it.fid[0])?it.fid[0][1]:it.tech;     // transfer
  const spectacle=Math.max(cine,trans,it.awe||0);
  if(spectacle>=88) return {fmt:'4K UHD',why:'reference-grade visuals \u2014 the premium disc is worth it'};
  if(spectacle>=80) return {fmt:'4K UHD',why:'strong visual craft rewards the upgrade'};
  return {fmt:'Blu-ray / DVD',why:'a standard disc captures it fully \u2014 4K adds little'};
 }
 if(it.kind==='book'){
  const prose=(it.fid&&it.fid[0])?it.fid[0][1]:it.tech;
  const idea=(it.fid&&it.fid[1])?it.fid[1][1]:it.tech;
  const stature=Math.max(it.crit||0,it.aud||0);
  const illustr=(it.fam||[]).some(f=>/Myth|Fantasy|Poetry|Cosmic|Literary/.test(f));
  if(stature>=92&&illustr) return {fmt:'Hardcover',why:'a canonical work worth a durable illustrated hardcover'};
  if(prose>=86||stature>=90) return {fmt:'Hardcover',why:'prose and stature justify a durable hardcover'};
  return {fmt:'Paperback',why:'a reading copy serves it well'};
 }
 if(it.kind==='game'){
  const plat=(it.plats&&it.plats.length)?it.plats[0]:'current-gen';
  return {fmt:plat,why:'best experienced on '+esc(plat)};
 }
 return null;
}
function crossThread(it){
 // Finds the strongest companion in a DIFFERENT medium: shared creator > shared family+high match > shared vibe.
 // Each step takes the first qualifying work from a pre-sorted corpus order (see derivedLookups).
 const L=derivedLookups();
 const other=x=>x.kind!==it.kind&&x.id!==it.id&&!isExperienced(x);
 // (a) same creator across media (rare but powerful, e.g. author who also directs)
 if(it.creator){
  var e=(L.byCreator.get(it.creator)||[]).find(other);
  if(e)return {it:e,reason:'also by '+esc(it.creator)};
 }
 // (b) shared genre-family, strongest taste match -- prefer a canonical/high-match companion
 var fams=(it.fam||[]);
 if(fams.length){
  var companion=L.byGmOvr.find(x=>other(x)&&(x.fam||[]).some(f=>fams.includes(f)));
  if(companion){
   var fam=fams.find(f=>(companion.fam||[]).includes(f))||fams[0];
   return {it:companion,reason:'shares your '+esc(fam)+' thread'};
  }
 }
 // (c) shared vibe
 if(it.vibe){
  var sv=(L.byVibe.get(it.vibe)||[]).find(other);
  if(sv)return {it:sv,reason:'same mood ('+esc(it.vibe)+')'};
 }
 return null;
}
function buildRabbitHole(startId,steps,opts){
 // Chains cross-medium threads into a themed journey, rotating media and avoiding repeats.
 steps=steps||5;opts=opts||{};
 var start=byId.get(startId);if(!start)return [];
 var chain=[{it:start,reason:'your starting point'}];
 var used={};used[start.id]=1;
 var cur=start;
 function passes(x){
  if(opts.mood&&x.vibe!==opts.mood)return false;
  if(opts.era){var d=Math.floor((x.year||0)/10)*10;if(d!==opts.era)return false;}
  return true;
 }
 for(var i=1;i<steps;i++){
  var last=(i===steps-1);
  // Gather candidate companions across media, prefer a medium not used recently.
  var recentKinds=chain.slice(-2).map(c=>c.it.kind);
  var cands=[];
  // shared creator
  if(cur.creator)ALL.forEach(x=>{if(!used[x.id]&&x.creator===cur.creator&&x.id!==cur.id)cands.push({it:x,reason:'also by '+esc(cur.creator),score:x.gm+30+(x.kind!==cur.kind?15:0)});});
  // shared family
  var fams=(cur.fam||[]);
  ALL.forEach(x=>{if(used[x.id]||x.id===cur.id)return;var shared=(x.fam||[]).filter(f=>fams.includes(f));if(shared.length){var bonus=(x.kind!==cur.kind?22:-14)+(recentKinds.indexOf(x.kind)<0?10:0);cands.push({it:x,reason:'shares the '+esc(shared[0])+' thread',score:x.gm+x.ovr*0.3+bonus+shared.length*4});}});
  // shared vibe
  if(cur.vibe)ALL.forEach(x=>{if(!used[x.id]&&x.vibe===cur.vibe&&x.id!==cur.id){var bonus=recentKinds.indexOf(x.kind)<0?12:0;cands.push({it:x,reason:'same mood \u00b7 '+esc(cur.vibe),score:x.gm+bonus});}});
  cands=cands.filter(function(c){return passes(c.it);});
  if(opts.endOwned&&last){cands.forEach(function(c){if(c.it.owned)c.score+=60;});}
  if(!cands.length)break;
  // pick highest-scoring, with slight preference for switching medium
  cands.sort((a,b)=>b.score-a.score);
  var pick=cands[0];
  chain.push({it:pick.it,reason:pick.reason});
  used[pick.it.id]=1;cur=pick.it;
 }
 return chain;
}
var rabbitSteer={mood:'',era:0,endOwned:false};
function renderRabbitHole(startId){
 var opts={mood:rabbitSteer.mood,era:rabbitSteer.era,endOwned:rabbitSteer.endOwned};
 var chain=buildRabbitHole(startId,5,opts);
 var panel=$('#surprisePanel');panel.classList.remove('hidden');panel.dataset.mode='rabbit';
 if(chain.length<2){panel.innerHTML='<div class="panel p-4 text-center text-slate-400 text-sm">Not enough connections to build a journey from here.</div>';return;}
 var html='<div class="panel p-5" style="border-color:#c084fc55;box-shadow:0 0 40px rgba(192,132,252,.13)">'
  +'<div class="flex items-center justify-between mb-3"><span class="lbl" style="color:#c084fc">\uD83D\uDD73 Rabbit hole \u00b7 a journey through your taste</span>'
  +'<button type="button" id="rabbitAgain" class="text-[10px] px-2.5 py-1 rounded border border-purple-500/50 text-purple-300 hover:bg-purple-500/10">\u21bb New journey</button></div>';
 // steering controls
 var moods=['Late-Night Cosmic Dread','Puzzle-Box Replay','Rainy Sunday Comfort','Neon-Lit Rain','Midnight Ritual','Notebook-and-Theories Night','Midnight Immersive Session'];
 var eras=[0,1970,1980,1990,2000,2010,2020];
 html+='<div class="flex flex-wrap items-center gap-2 mb-3 pb-3 border-b border-slate-800/70">'
  +'<span class="text-[9px] uppercase tracking-[.14em] text-slate-500">Steer</span>'
  +'<select id="rabMood" class="inp" style="width:auto;font-size:11px;padding:2px 6px"><option value="">Any mood</option>'+moods.map(function(m){return '<option value="'+m+'"'+(rabbitSteer.mood===m?' selected':'')+'>'+m+'</option>';}).join('')+'</select>'
  +'<select id="rabEra" class="inp" style="width:auto;font-size:11px;padding:2px 6px">'+eras.map(function(e){return '<option value="'+e+'"'+(rabbitSteer.era===e?' selected':'')+'>'+(e?e+'s':'Any era')+'</option>';}).join('')+'</select>'
  +'<label class="flex items-center gap-1 text-[10.5px] text-slate-400 cursor-pointer"><input type="checkbox" id="rabEndOwned"'+(rabbitSteer.endOwned?' checked':'')+'> end on something I own</label>'
  +'</div>';
 html+='<div class="space-y-0">';
 chain.forEach(function(node,idx){
  var it=node.it;var k=KM[it.kind];var verb={movie:'Watch',tv:'Watch',game:'Play',book:'Read'}[it.kind];
  html+='<div class="flex items-start gap-3">'
   +'<div class="flex flex-col items-center shrink-0"><div class="w-7 h-7 rounded-full grid place-items-center text-[11px] font-bold shrink-0" style="background:'+k.c+'22;color:'+k.c+';border:1.5px solid '+k.c+'">'+(idx+1)+'</div>'
   +(idx<chain.length-1?'<div style="width:2px;height:26px;background:linear-gradient(180deg,'+k.c+'88,'+KM[chain[idx+1].it.kind].c+'88)"></div>':'')+'</div>'
   +'<div class="pb-3 min-w-0 flex-1">'
   +'<div class="flex items-center gap-2 flex-wrap"><span class="text-[9px] px-1.5 py-0.5 rounded shrink-0" style="background:'+k.c+'22;color:'+k.c+'">'+k.label+'</span>'
   +(it.owned?'<span class="text-[8px] px-1 py-0.5 rounded" style="background:#14532d;color:#4ade80">OWNED</span>':'')
   +'<span class="text-[13px] font-bold text-slate-100">'+esc(it.title)+'</span><span class="text-[10px] text-slate-500">'+it.year+'</span></div>'
   +'<div class="text-[10.5px] text-slate-500 mt-0.5">'+(idx===0?'\u25c8 '+node.reason:'\u2937 '+node.reason)+'</div>'
   +'</div></div>';
 });
 html+='</div>';
 html+='<p class="text-[10px] text-slate-500 mt-1">Five stops across media, each linked to the last by creator, theme, or mood.</p>';
 html+='</div>';
 panel.innerHTML=html;
 var ra=$('#rabbitAgain');if(ra)ra.onclick=function(){
  var pool=filtered();if(!pool.length)pool=ALL;
  if(rabbitSteer.mood)pool=pool.filter(function(x){return x.vibe===rabbitSteer.mood;});
  if(rabbitSteer.era)pool=pool.filter(function(x){return Math.floor((x.year||0)/10)*10===rabbitSteer.era;});
  if(!pool.length)pool=ALL;
  var seed=pool.slice().sort(function(a,b){return b.gm-a.gm;}).slice(0,30);
  renderRabbitHole(seed[Math.floor(Math.random()*seed.length)].id);
 };
 var rm=$('#rabMood');if(rm)rm.onchange=function(){rabbitSteer.mood=this.value;if($('#rabbitAgain'))$('#rabbitAgain').onclick();};
 var re=$('#rabEra');if(re)re.onchange=function(){rabbitSteer.era=+this.value;if($('#rabbitAgain'))$('#rabbitAgain').onclick();};
 var reo=$('#rabEndOwned');if(reo)reo.onchange=function(){rabbitSteer.endOwned=this.checked;renderRabbitHole(startId);};
 if(panel.scrollIntoView)panel.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function crossThreadHTML(it){
 var t=crossThread(it);if(!t)return '';
 var k=KM[t.it.kind];
 var verb={movie:'Watch',tv:'Watch',game:'Play',book:'Read'}[t.it.kind];
 return '<div class="mt-2.5 pt-2 border-t border-slate-800/70">'
  +'<div class="text-[10px] mb-1" style="color:#c084fc">\u2937 If you like this, cross over to:</div>'
  +'<button type="button" class="pairingChip flex items-start gap-2 w-full text-left" data-flip-jump="'+t.it.id+'" title="Open '+esc(t.it.title)+' in the Global Controller"><span class="text-[9px] px-1.5 py-0.5 rounded shrink-0 mt-0.5" style="background:'+k.c+'22;color:'+k.c+'">'+k.label+'</span>'
  // Title over its reason, so on a phone neither is squeezed into a narrow column beside the other.
  +'<span class="flex flex-col min-w-0"><span class="text-[12px] text-slate-200 font-semibold hover:text-teal-300">'+verb+' '+esc(t.it.title)+'</span>'
  +'<span class="text-[10px] text-slate-500">'+t.reason+'</span></span></button></div>';
}
function gmBreakdownHTML(it){
 var chips=[];
 var ovMap={declared:['\u2605 Declared all-time favorite \u2014 locked at 100','#fbbf24'],silver:['\u2726 Declared favorite (silver tier)','#cbd5e1'],owned:['\u25c8 In your physical collection','#4ade80'],
  rated:['\u2605 Pulled toward your rating of '+(typeof it.myRating==='number'?it.myRating.toFixed(1):'?')+'/10','#5eead4'],
  bronze:['\u2726 Declared favorite (bronze tier)','#cd7f32']};
 (it.gmBoosts||[]).slice().sort((a,b)=>b[2]-a[2]).forEach(function(b){
  // A weight you set yourself (the card's Creator weight control) reads as yours; the same person's
  // learned weight, from what you rated and tiered, keeps the plain Creator label.
  var lab=b[3]==='set'?'Your weight':({creator:'Creator',author:'Author',genre:'Genre',vibe:'Vibe',tone:'Tone',near:'Like',era:'Era',medium:'Medium',tags:'Tags'}[b[0]]||(WHY_BY_TYPE[b[0]]&&WHY_BY_TYPE[b[0]].chip)||b[0]);
  var cap=(''+b[1]).replace(/(^|[\s/-])(\S)/g,function(m,sep,c){return sep+c.toUpperCase();});
  // A derived taste weight can be negative -- a genre this person's own ratings count against --
  // so the sign comes from the number rather than being hardcoded to '+', which would have
  // rendered a -2.3 as "+-2.3".
  var neg=b[2]<0;
  chips.push('<span class="text-[9.5px] px-1.5 py-0.5 rounded" style="background:#1e293b;color:#cbd5e1">'+lab+': '+esc(cap)+' <b style="color:'+(neg?'#fca5a5':'#fbbf24')+'">'+(neg?'':'+')+b[2]+'</b></span>');
 });
 var ov=it.gmOverride&&ovMap[it.gmOverride];
 var head='<div class="flex items-center flex-wrap gap-x-2 gap-y-0.5 mb-1.5"><span class="lbl" style="color:#fbbf24">\u2605 Why this match?</span>'
  +'<span class="text-[9px] text-slate-500">base '+it.gmBase+(it.gmBoostTotal?' \u00b7 '+(it.gmBoostTotal>0?'+':'')+it.gmBoostTotal+' taste':'')+' \u2192 '+it.gm+'</span></div>';
 var body=ov?'<div class="text-[10.5px] mb-1" style="color:'+ov[1]+'">'+ov[0]+'</div>':'';
 if(chips.length)body+='<div class="flex flex-wrap gap-1">'+chips.join('')+'</div>';
 else if(!ov)body+='<div class="text-[10px] text-slate-500">Scored on critical, audience and craft consensus \u2014 no personal-taste multipliers triggered.</div>';
 var ps=it.provStamp||{facts:'estimated',indices:'unscored'};
 var provTitle=ps.facts==='sourced'?('Facts checked against '+(ps.src||'sources')+(ps.checked?' on '+ps.checked:'')):ps.facts==='edition-dependent'?'Facts vary by edition/cut -- the value shown is one edition, not the only one':ps.facts==='corroborated'?('A live source was checked and the corpus\u2019s value is the one that matched it (a disagreeing second source was judged wrong), on '+(ps.checked||'file')+' -- not the same strength as two sources agreeing, but not a guess either'):'Not yet checked against a source: scores and details are careful approximations';
 var provLabel=ps.facts==='sourced'?'\u25c9 Facts sourced':ps.facts==='edition-dependent'?'\u25d1 Edition-dependent':ps.facts==='corroborated'?'\u25d0 Facts corroborated':'\u25cb Unverified estimate';
 var provColor=ps.facts==='sourced'?'#4ade80':ps.facts==='edition-dependent'?'#fbbf24':ps.facts==='corroborated'?'#60a5fa':'#94a3b8';
 var prov='<span title="'+provTitle+'" style="color:'+provColor+'">'+provLabel+'</span>'
  +(ps.indices==='rubric-v1'?'<span class="text-slate-600"> \u00b7 indices rubric v1</span>':'');
 // Where the reception numbers come from is on the Reception chips themselves (receptionChipsHTML).
 body+='<div class="text-[9px] mt-1.5">'+prov+'</div>';
 return '<section class="cardSec">'+head+body+'</section>';
}
function summaryHTML(it){const k=KM[it.kind];
 const kindWord={movie:'film',tv:'series',game:'game',book:'book'}[it.kind];
 const traits=summaryTraits(it);
 const gsent=it.genres&&it.genres.length?it.genres.slice(0,3).join(', '):'';
 // Opening line: what it is
 let line1='A '+it.year+' '+gsent+' '+kindWord+(it.creator?' by '+esc(it.creator):'')+'.';
 // Tagline (the curated hook)
 const hook=it.just?'\u201c'+esc(it.just)+'\u201d':'';
 // Standout traits line
 let line2=traits.length?'Stands out for its '+(traits.length>1?traits.slice(0,-1).join(', ')+' and '+traits[traits.length-1]:traits[0])+'.':'';
 // Fit (reception is the breakdown's Reception row, not repeated here)
 // Taste-fit note based on personal GOAT match -- worded as a match for this person's taste only
 // when the app knows something about it (tasteBasis), and saying what that is when it does.
 const basis=tasteBasis();
 let fit;
 if(it.goat)fit='\u2605 One of your declared all-time favorites.';
 else if(it.silver)fit='\u2606 A silver-tier favorite of yours.';
 else if(it.bronze)fit='\u2606 A bronze-tier pick of yours.';
 else if(it.owned)fit='\u2713 Already in your collection'+(it.physFormat?' ('+esc(it.physFormat)+')':'')+'.';
 else if(it.myRating!=null)fit='\u2605 You rated this '+it.myRating.toFixed(1)+'/10.';
 else if(wlDone(it.id))fit='\u2713 '+doneVerb(it)+'.'+(basis.personal?' Taste match: '+it.gm+'/100.':'');
 else if(!basis.personal)fit='Overall score '+it.gm+'/100 \u2014 critical, audience and craft consensus. Rate, tier or own a few titles to personalize it.';
 else if(it.gm>=85)fit='\ud83c\udfaf Very strong match for your taste ('+it.gm+'/100) \u2014 a prime discovery.';
 else if(it.gm>=72)fit='\ud83c\udfaf Good match for your taste ('+it.gm+'/100).';
 else fit='Taste match: '+it.gm+'/100.';
 const discovery=isUntried(it);
 if(discovery&&basis.personal)fit+=' <span class="text-slate-500">Based on '+basis.text+'.</span>';
 return '<div class="summaryFace hidden border-t border-slate-800/80 px-3.5 py-3 bg-[#0b1322]/70">'
  +'<div class="flex items-center justify-between gap-2 mb-1.5"><span class="lbl" style="color:'+k.c+'">'+k.label+' \u00b7 Quick Look</span>'
  +'<button type="button" class="flipBack text-[10px] text-slate-400 hover:text-slate-200 flex items-center gap-1" data-id="'+it.id+'">&#8617; back to card</button></div>'
  +'<p class="text-[12px] text-slate-200 leading-relaxed">'+line1+'</p>'
  +(hook?'<p class="text-[11.5px] text-slate-300 italic mt-1.5 leading-relaxed">'+hook+'</p>':'')
  +(line2?'<p class="text-[11px] text-slate-400 mt-1.5 leading-relaxed">'+line2+'</p>':'')
  +'<p class="text-[11.5px] mt-2 leading-relaxed" style="color:'+(it.goat||(discovery&&basis.personal&&it.gm>=85)?'#fcd34d':it.owned?'#4ade80':'#cbd5e1')+'">'+fit+'</p>'+((function(){var w=whyRecommended(it);return w?'<p class="text-[11px] mt-1 leading-relaxed" style="color:#7dd3fc">↳ '+w+'</p>':'';})())+((function(){var f=suggestedFormat(it);if(!f)return '';var have=it.owned&&it.physFormat;var match=have&&it.physFormat.toLowerCase().indexOf(f.fmt.toLowerCase().split(' ')[0].toLowerCase())>=0;return '<p class="text-[11px] mt-1 leading-relaxed" style="color:#fbbf24">◈ Best edition: <b>'+esc(f.fmt)+'</b> — '+f.why+(have&&!match?' <span style=\'color:#fb7185\'>(you own '+esc(it.physFormat)+')</span>':have&&match?' <span style=\'color:#4ade80\'>(✓ you have it)</span>':'')+'</p>';})())
  +crossThreadHTML(it)
  +'</div>';
}
// Creator boost/bury stepper: a +/- control instead of a one-way "+Boost" button, so nudging a
// creator DOWN ("the opposite of boosting" -- someone whose work keeps recommending itself but
// you're just not that into) is exactly as easy and visible as nudging one up. Weight is shown
// live so you can see how far you've pushed it without opening the score breakdown.
function creatorBoostHTML(it){
 if(!it.creator)return '';
 var key=it.kind==='book'?'bookCreatorBoost':'creatorBoost';
 var existing=(PERSONAL_PROFILE[key]||[]).find(function(e){return e[0]===it.creator;});
 var w=existing?existing[1]:0;
 var color=w>0?'#4ade80':(w<0?'#f87171':'#94a3b8');
 return '<div class="flex items-center gap-1.5 text-[11px]">'
  +'<button type="button" class="profEditBtn tierSeg" data-act="creatorbump" data-creator="'+esc(it.creator)+'" data-kind="'+it.kind+'" data-delta="-4" style="color:#f87171" title="Nudge '+esc(it.creator)+'’s work DOWN across your whole match scoring">−</button>'
  +'<span class="tabular-nums font-bold" style="color:'+color+';min-width:2.5ch;text-align:center" title="Current weight for '+esc(it.creator)+' (-20 to 20)">'+(w>0?'+':'')+w+'</span>'
  +'<button type="button" class="profEditBtn tierSeg" data-act="creatorbump" data-creator="'+esc(it.creator)+'" data-kind="'+it.kind+'" data-delta="4" style="color:#4ade80" title="Nudge '+esc(it.creator)+'’s work UP across your whole match scoring">+</button>'
  +'<span class="text-slate-300 ml-1 min-w-0">'+esc(it.creator)+'</span>'
  +'</div>';
}
// Compact tier/own toggle row -- visible on every card without expanding it, so declaring a
// favorite or marking something owned doesn't require opening the detail panel first.
function tierRowHTML(it,roomy){
 // Gold/Silver/Bronze stay pure emoji, active or not -- a medal is self-explanatory, and dropping
 // the name text (which used to appear only once active, e.g. "🥇 Gold") keeps the row compact
 // and consistent regardless of state, per explicit user preference. Owned is the one segment that
 // always shows its "Owned" text alongside the diamond -- it's the one icon that's genuinely
 // ambiguous on its own, and there's exactly the room for it that dropping the other three labels
 // freed up. Active state for all four is still shown via the filled background + title's
 // "click to remove", not text.
 // Active state also gets a matching border on top of the filled background (not just background
 // alone) -- makes the highlighted segment unambiguous even where an emoji glyph itself renders
 // with strong inherent color (varies a lot across platforms/fonts) that could otherwise make an
 // active vs. inactive button harder to tell apart at a glance.
 function seg(act,emoji,name,label,active,color,showName){
  return '<button type="button" class="profEditBtn tierSeg'+(roomy?' tierSegRoomy':'')+'" data-act="'+act+'" data-id="'+it.id+'"'+(act==='own'?' data-kind="'+it.kind+'"':'')+(showName?' aria-label="'+name+'"':'')+' title="'+label+(active?' — click to remove':'')+'"'
   +(active?' style="background:'+color+';border-color:'+color+';color:#0B0F19"':' style="color:'+color+';border-color:transparent"')+'>'
   +emoji+(showName?' <span class="segWord">'+name+'</span>':'')+'</button>';
 }
 // Your personal rating, 0-10 to one decimal -- entirely optional. A quiet ghost "Rate" prompt when
 // there isn't one yet (so it's discoverable without shouting), a filled ★ chip with the number once
 // there is. Click either to open the rating popup (openRateGate) -- never a direct increment/toggle
 // like the segments above, since a number needs a real input, not a click cycle.
 var rv=it.myRating;
 var rateCls='profEditBtn rateBtn'+(roomy?'':' ml-auto');
 var rateBtn=(typeof rv==='number')
  ?'<button type="button" class="'+rateCls+' rated" data-act="rate" data-id="'+it.id+'" title="Your rating: '+rv.toFixed(1)+'/10 — click to change">★<span class="rateGap"> </span>'+rv.toFixed(1)+'</button>'
  :'<button type="button" class="'+rateCls+'" data-act="rate" data-id="'+it.id+'" aria-label="Rate" title="Rate this 0–10 — entirely optional, click to add">☆ <span class="segWord">Rate</span></button>';
 // roomy: the GOAT Profile "Search & Build Your Favorites" list renders these one card at a time
 // (not the dense main grid), so it can afford noticeably more breathing room between the four
 // buttons -- addresses the specific "still quite close together" feedback about that screen
 // without touching the deliberately compact spacing every other card everywhere else relies on.
 return '<div class="flex items-center flex-wrap px-3.5 pb-3'+(roomy?' gap-3 mt-4':' tierRow gap-1.5 mt-auto pt-3')+'">'
 +seg('declare','\u{1F947}','Gold','Gold: your declared all-time favorites — pins a 100 match, the strongest recommendation signal',it.goat,'#fbbf24',false)
 +seg('silver','\u{1F948}','Silver','Silver: a strong favorite, one notch below Gold',it.silver,'#cbd5e1',false)
 +seg('bronze','\u{1F949}','Bronze','Bronze: really like it, a lighter nudge than Silver',it.bronze,'#cd7f32',false)
 +'<span class="w-px h-4 mx-0.5" style="background:#334155"></span>'
 +seg('own','◆','Owned','Toggle whether this is in your owned collection',it.owned,'#4ade80',true)
 +doneSegHTML(it,roomy)
 +(roomy?'<span class="ml-auto flex items-center gap-3 text-[10.5px] text-slate-500 shrink-0"><span title="'+esc(matchTitle(it))+'">★ <b style="color:#fbbf24">'+it.gm+'</b></span></span>':'')
 +rateBtn
 +'</div>';
}
/* Completed (watched / read / played) -- the one tier-row segment that is not part of the taste
   profile: it lives on the watchlist entry (see wlSetDone), so a click never re-runs the scoring
   pass and is redrawn in place by refreshDoneUI. Labelled with its verb, like Owned, because a bare
   check mark is as ambiguous as a bare diamond. */
const DONE_COLOR='#38bdf8';
function doneSegHTML(it,roomy){
 const done=wlDone(it.id),verb=doneVerb(it);
 return '<button type="button" class="profEditBtn tierSeg doneSeg'+(roomy?' tierSegRoomy':'')+'" data-act="done" data-id="'+it.id+'" aria-pressed="'+done+'" aria-label="'+verb+'"'
  +' title="'+(done?verb+' \u2014 click to undo':'Mark as '+verb.toLowerCase()+' \u2014 it goes into your Watchlist\u2019s Completed section')+'"'
  +(done?' style="background:'+DONE_COLOR+';border-color:'+DONE_COLOR+';color:#0B0F19"':' style="color:'+DONE_COLOR+';border-color:transparent"')+'>'
  +'\u2713 <span class="segWord">'+verb+'</span></button>';
}
// The corner status on every card: \u2661 not saved, \u2665 saved to watch later, \u2713 completed.
// Clicking it undoes whichever of those it shows -- it never silently discards a completion by
// treating a finished title as a mere "saved" one.
function wlCornerHTML(it){
 const done=wlDone(it.id),has=wlHas(it.id),verb=doneVerb(it);
 const label=done?(verb+' \u2014 click to undo'):has?'Remove from watchlist':'Add to watchlist';
 return '<button type="button" class="wlBtn absolute top-2 right-2 text-base leading-none transition-transform hover:scale-125" data-wl="'+it.id+'" title="'+(done?label:'Toggle watchlist')+'" aria-label="'+label+'" style="color:'+(done?DONE_COLOR:has?'#fb7185':'#475569')+'">'+(done?'\u2713':has?'\u2665':'\u2661')+'</button>';
}
/* A card's headline number is the personal match (GOAT Match), labelled: "MATCH" once the app has
   anything personal to go on, "SCORE" while it has nothing (tasteBasis). It used to be the
   critics' score -- unlabelled, hidden from screen readers, and an estimate for most works -- so a
   list sorted by match read as unsorted. Critics keep a small chip of their own beside the medium. */
function matchRingHTML(it,color,size){
 const t=esc(matchTitle(it)),personal=tasteBasis().personal;
 // Only a personal match is drawn as a target: a "Score" is not a match for anyone yet.
 return '<span class="matchRing shrink-0" role="img" aria-label="'+t+'" title="'+t+'">'+ring(it.gm,color,size,personal)+'<span class="matchRingLbl'+(personal?' isMatch':'')+'">'+matchWord()+'</span></span>';
}
/* The two reception chips, shown in the expanded card only -- the collapsed card keeps to what a
   work is and whether it is yours. A sourced audience score reads as the rating people know
   ("IMDb 7.7"); anything estimated is marked "~" on the chip itself, not only in the tooltip: no
   critic score has a licensed source yet (RUBRIC.md "Reception fields"). These are the only place
   a card shows reception: the per-medium-normalised numbers the filters and sorts use
   (normalizeReceptionByKind) are not drawn as bars beside them, which read as a second, different
   audience score for the same work. */
function receptionChipsHTML(it){
 const rs=receptionSourceOf(it.kind,it.audSrc,it.audRaw);
 const aud=rs.aud.sourced
  ?'<span class="chip audChip" style="color:#4ade80;border-color:#4ade8055" title="'+esc(rs.aud.title)+'">IMDb '+(it.audRaw/10).toFixed(1)+'</span>'
  :'<span class="chip audChip" title="'+esc(rs.aud.title.replace('Audience score','Audience score '+it.aud+'/100'))+'">Aud ~'+it.aud+'</span>';
 return '<section class="cardSec"><div class="flex items-center flex-wrap gap-1.5 receptionChips"><span class="lbl mr-1">Reception</span>'+aud
  +'<span class="chip critChip" title="'+esc(rs.crit.title.replace('Critics\u2019 score','Critics\u2019 score '+it.crit+'/100'))+'">Crit ~'+it.crit+'</span></div></section>';
}
/* A work's length and content rating, shown in the expanded card only. Neither is reliable enough
   for the card face: lengths come from bulk-fetched data, and the rating is not fetched at all --
   certify() infers it from genre and tone -- so a confident "169 min · PG-13" under every title
   was stating guesses as fact. Here they sit with a one-line note saying exactly that. */
function factsHTML(it){
 const m=it.mins;
 const len={movie:m?(m>=60?Math.floor(m/60)+'h'+(m%60?' '+m%60+'m':''):m+'m'):'',tv:it.span,game:it.span?it.span+' to finish':'',book:it.span}[it.kind]||'';
 const lenTitle={movie:it.mins+' minutes',tv:'Number of seasons',game:'Typical time to finish',book:'Page count'}[it.kind];
 const lenWord={movie:'Runtime',tv:'Season count',game:'Playtime',book:'Page count'}[it.kind];
 // A book's certify() value is a category (Nonfiction, Technical, Verse) rather than an age
 // rating, and "General" says nothing at all, so it is left out.
 const r=it.rating&&it.rating!=='General'?it.rating:'';
 const isAge=r&&it.kind!=='book';
 const chips=[];
 if(len)chips.push('<span class="chip factChip" title="'+esc(lenTitle)+' \u2014 approximate">'+esc(len)+'</span>');
 if(r)chips.push('<span class="chip factChip" title="'+(isAge?'Age rating, estimated from genre and tone \u2014 not the official certification':'Category, estimated from genre')+'">'+(isAge?'Rated ':'')+esc(r)+'</span>');
 if(!chips.length)return '';
 const what=[len?lenWord:'',r?(isAge?'rating':'category'):''].filter(Boolean).join(' and ');
 return '<section class="cardSec factsSec"><div class="flex items-center flex-wrap gap-1.5"><span class="lbl mr-1">Details</span>'+chips.join('')+'</div>'
  +'<p class="factsNote"><span aria-hidden="true">\u24d8</span> '+what.charAt(0).toUpperCase()+what.slice(1)+' '+(len&&r?'are':'is')+' estimated from bulk data and may be off.</p></section>';
}
function cardHTML(it){const k=KM[it.kind];
 return '<div class="panel resultCard overflow-hidden hover:border-slate-600/80 transition-colors fade-in relative flex flex-col h-full">'
 +'<button type="button" class="cardHead w-full text-left p-3.5 flex gap-3 items-start" data-id="'+it.id+'">'
 +matchRingHTML(it,k.c,42)
 +'<div class="flex-1 min-w-0">'
 +'<div class="flex items-center gap-x-2 gap-y-1.5 flex-wrap cardChips"><span class="cardTitle text-[13px] font-semibold text-slate-100 leading-tight hover:text-teal-300 cursor-pointer underline decoration-dotted decoration-slate-600 underline-offset-2" data-flip="'+it.id+'" title="Click for a summary and full breakdown">'+esc(it.title)+'</span><span class="chip" style="color:'+k.c+';border-color:'+k.c+'44">'+k.label+'</span>'+(it.chFlag?'<span class="chip" style="color:#0B0F19;background:#c084fc;border-color:#c084fc;font-weight:700">\u25c9 CANON 100</span>':'')+(function(){const fr=franchiseOf(it);return fr?'<span class="chip franchiseChip" style="color:#5eead4;border-color:#5eead444" title="Part of the '+esc(fr)+' series">\u2699 '+esc(FRANCHISE_CHIP_SHORT[fr]||fr)+'</span>':'';})()+'</div>'
 +'<div class="text-[11px] text-slate-400 mt-1.5 leading-snug" title="'+esc(it.creator)+' · '+esc(it.org)+'">'+[[it.year,1],[esc(it.creator),0]].filter(v=>v[0]).map(v=>v[1]?'<span class="whitespace-nowrap">'+v[0]+'</span>':v[0]).join(' · ')+'</div>'
 +'<div class="mt-2 space-y-1 cardMicro" title="This work\'s 3 strongest indices out of ~19 tracked -- click the card to see all of them">'+frontBars(it)+'</div>'
 +'</div><span class="text-slate-600 text-xs mt-1" aria-hidden="true">&#9662;</span></button>'+wlCornerHTML(it)
 +tierRowHTML(it)
 // The summary and the full breakdown are ~3/4 of a card's HTML and stay hidden until the card is
 // opened, yet every card used to build (and every grid redraw used to parse) both of them -- for
 // ~100 cards, on every load and every tier click. They are now empty shells, filled on first
 // expand by fillCardPanels(); see setCardExpanded.
 +'<div class="summaryFace hidden" data-lazy="'+it.id+'"></div><div class="detail hidden" data-lazy="'+it.id+'"></div>'
 +'</div>';}
function cardSecHTML(lbl,body,extra){return '<section class="cardSec"'+(extra||'')+'><div class="lbl cardSecLbl">'+lbl+'</div>'+body+'</section>';}
/* The tags a work carries, each once: genres, the vibe, its genre families, format, platforms. A
   genre or vibe the taste profile weights up is starred. (The Quick Look above no longer repeats
   the vibe and families -- this is their one home.) */
const CARD_TAG_MAX=12;
function cardTagsHTML(it){
 const seen=new Set(),out=[];
 const add=(key,html)=>{const k=String(key).toLowerCase();if(!key||seen.has(k))return;seen.add(k);out.push(html);};
 const gb=PERSONAL_PROFILE.genreBoost||[];
 it.genres.forEach(g=>{const boosted=gb.some(b=>b[0]===g.toLowerCase());add(g,'<span class="chip" title="'+(boosted?'A genre your taste profile currently weights up':'Genre')+'"'+(boosted?' style="color:#fbbf24;border-color:#fbbf2455"':'')+'>'+(boosted?'★ ':'')+esc(g)+'</span>');});
 if(it.vibe){const vb=!!(PERSONAL_PROFILE.vibeBoost||{})[it.vibe];add(it.vibe,'<span class="chip" title="'+(vb?'A vibe your taste profile currently weights up':'Vibe / mood')+'" style="'+(vb?'color:#fbbf24;border-color:#fbbf2455':'color:#c4b5fd;border-color:#c4b5fd44')+'">'+(vb?'★ ':'')+esc(it.vibe)+'</span>');}
 (it.fam||[]).forEach(f=>add(f,'<span class="chip" title="Genre family">'+esc(f)+'</span>'));
 if(it.trueStory)add(TRUE_STORY_CHIP,'<span class="chip" title="True story -- '+esc(it.trueStory)+'">'+TRUE_STORY_CHIP+'</span>');
 // The original language, only where it is not English: on an English-language ledger that is the
 // fact worth a chip, and twenty-odd languages each read plainly without a legend.
 if(it.lang&&it.lang!=='en')add('lang:'+it.lang,'<span class="chip langChip" title="Original language -- first made in '+esc(languageName(it.lang))+'">'+esc(languageName(it.lang))+'</span>');
 if(it.format)add(it.format,'<span class="chip">'+esc(it.format)+'</span>');
 // The finer tags (data/fine-tags.js); one this person's evidence has taught the engine to weight
 // up is starred like a boosted genre.
 const tt=(TASTE_MODEL&&TASTE_MODEL.tag)||{};
 // At most CARD_TAG_MAX of them, the starred ones first, so a film TMDB gave forty keywords does not
 // bury the card.
 const tags=(it.tags||[]).map((t,i)=>[t,(tt[t]||0)>=0.5,i]).sort((p,q)=>(q[1]-p[1])||(p[2]-q[2])).slice(0,CARD_TAG_MAX);
 tags.forEach(([t,up])=>{add(t,'<span class="chip" title="'+(up?'A tag your favorites carry: the engine weights it up':'Tag')+'" style="'+(up?'color:#fbbf24;border-color:#fbbf2455':'color:#94a3b8;border-color:#94a3b833')+'">'+(up?'★ ':'')+esc(t)+'</span>');});
 (it.plats||[]).forEach(p=>add(p,'<span class="chip" style="color:#7dd3fc">'+esc(p)+'</span>'));
 return '<div class="flex flex-wrap gap-1.5">'+out.join('')+'</div>';
}
// The two expandable panels of a result card, built on demand (see cardHTML). The breakdown reads
// top to bottom as labelled sections: reception, craft, every index, why the match is what it is,
// tags, cross-medium pairings, then the creator control.
function cardPanelsHTML(it){
 const craft=it.fid.map(f=>scoreRowHTML(f[0],f[1],'#94a3b8')).join('');
 const idx=[['\ud83c\udfaf GOAT Match',it.gm,'#fbbf24'],['\u25c9 Cosmic Horror',it.ch,'#c084fc'],['Soundtrack',it.snd,'#7dd3fc','snd'],['4K Reference',it.ref,'#818cf8','ref'],['Emotional',it.emo,'#f0abfc'],['Awe / Spectacle',it.awe,'#fbbf24'],['Comfort',it.cozy,'#34d399'],['Performances',it.perf,'#fda4af'],['Iconicness',it.icon,'#fcd34d'],['Scariest',it.scary,'#f87171'],['Realism',it.real,'#86efac'],['Reality-Altering',it.reality,'#c4b5fd'],['Genuine Shock',it.shock,'#fb923c'],['Scientific',it.sci,'#67e8f9'],['Funniest',it.funny,'#fde047'],['Historically Accurate',it.hist,'#a3e635'],['Vibe / Atmosphere',it.vibe2,'#e879f9']].filter(r=>!r[3]||idxApplies(it,r[3])).map(r=>scoreRowHTML(r[0],r[1],r[2])).join('');
 return summaryHTML(it)
 +'<div class="detail hidden border-t border-slate-800/80 px-3.5 py-3.5 bg-[#0b1322]/60">'
 +factsHTML(it)
 +receptionChipsHTML(it)
 +cardSecHTML('Craft','<div class="fidGrid">'+craft+'</div>')
 +cardSecHTML('Indices','<div class="idxGrid">'+idx+'</div>')
 +gmBreakdownHTML(it)
 +cardSecHTML('Tags',cardTagsHTML(it))
 +crossMediumPairingsHTML(it)
 +(it.creator?cardSecHTML('Creator weight',creatorBoostHTML(it),' title="Nudge this creator up or down across all your match scores"'):'')
 +'</div>';}

/* Rebuild only the cards whose contents can actually have changed.

   A card is ~2ms of string building, so redrawing all 100 of them costs ~210ms -- and a tier or
   own click changes the derived state of exactly ONE work. `changedIds` is that set (see
   mutateProfile); patching those nodes and leaving the rest alone is the difference between a
   click that feels instant and one that visibly hitches.

   Correctness comes from refusing the fast path unless it is provably equivalent:
     - the caller passes changedIds only when no profile key that cardHTML reads globally moved
       (genre/vibe/creator boosts and book affinity decorate cards whose own numbers may not have
       changed), otherwise it passes null and everything is redrawn;
     - the currently rendered cards must match the newly sorted list one for one, in order, so a
       re-sort or a change in what passes the filters falls back to a full redraw;
     - any card NOT in changedIds renders from an item nothing touched, so its HTML is identical
       by construction.
   Returns false when it cannot prove that, and the caller redraws everything. */
function patchControllerGrid(shown,changedIds){
 const grid=$('#grid');
 if(!grid||!changedIds||!changedIds.size)return false;
 const nodes=grid.children;
 if(!nodes.length||nodes.length!==shown.length)return false;
 for(let i=0;i<shown.length;i++){
  const head=nodes[i].querySelector('.cardHead');
  if(!head||head.dataset.id!==shown[i].id)return false;
 }
 const tmp=document.createElement('div');
 for(let i=0;i<shown.length;i++){
  if(!changedIds.has(shown[i].id))continue;
  tmp.innerHTML=cardHTML(shown[i]);
  const fresh=tmp.firstElementChild;
  if(!fresh)return false;
  // A card the person had opened stays open through its own rebuild -- clicking Gold on an
  // expanded card should not close it.
  const sf=nodes[i].querySelector('.summaryFace');
  if(sf&&!sf.classList.contains('hidden'))setCardExpanded(fresh,true);
  grid.replaceChild(fresh,nodes[i]);
 }
 return true;
}
function renderController(list,changedIds){
 computeMatch(list,state);
 $('#resultCount').textContent=(list.length>state.limit?(state.limit+' of '+list.length):list.length);
 const m=list.filter(x=>x.kind==='movie').length,t=list.filter(x=>x.kind==='tv').length,g=list.length-m-t;
 const bk=list.filter(x=>x.kind==='book').length;const gg=list.filter(x=>x.kind==='game').length;$('#scopeBreak').textContent=' · '+m+' films / '+t+' series / '+gg+' games / '+bk+' books';
 // While searching, the best match leads (an exact title, then titles holding the words, then a
 // creator, then a genre or year) and the chosen sort orders each of those groups.
 const cmp=SORTS[state.sort]||SORTS.overall,matches=worksMatching(state.q.trim());
 const sorted=list.slice().sort(matches?bySearchThen(matches,cmp):cmp);
 renderActiveBar();
 buildGenreChips();buildRatingChips();
 const shown=sorted.slice(0,state.limit);
 if(patchControllerGrid(shown,changedIds))return;
 renderGridChunked(shown);
}
// Building card HTML is ~2ms/card (see patchControllerGrid's comment) -- fine for the default
// Top 100, but "Show: All" on an unfiltered library is ~5,000 cards, and setting innerHTML for all
// of them in one go blocks the main thread for seconds: the screen looks frozen and can't be
// scrolled or clicked until the whole string is built and parsed.
//
// Render the first screenful synchronously (so it's interactive immediately), then fill the rest
// in small batches across animation frames, so the tab stays responsive and scrollable while the
// remaining cards stream in. Nothing is dropped or paginated away -- every requested card still
// lands in the grid, just spread over a few frames instead of one long blocking one.
let _gridRenderGen=0;
// A fixed card-count-per-frame batch (the first cut of this fix) is wrong: at ~2ms/card, a batch
// of 120 costs ~240ms of *uninterruptible* JS -- long enough to delay the very next click or
// keystroke's handler, which is worse than the blocking full-redraw this replaced. Budget each
// frame by TIME instead (a handful of ms, well under a 16ms frame and nowhere near enough to make
// an interaction feel delayed), appending a few cards at a time until the budget is spent, so the
// main thread is always free again in single-digit milliseconds for the next real event.
const GRID_FIRST_BATCH=60,GRID_FRAME_BUDGET_MS=6,GRID_MIN_STEP=8;
function renderGridChunked(shown){
 const grid=$('#grid');if(!grid)return;
 const gen=++_gridRenderGen;
 if(!shown.length){grid.innerHTML='<div class="col-span-full text-center text-slate-500 text-sm py-14">No works match every active filter. Loosen a threshold, remove a chip, or widen your genres.</div>';return;}
 const first=shown.slice(0,GRID_FIRST_BATCH);
 grid.innerHTML=first.map(cardHTML).join('');
 if(shown.length<=GRID_FIRST_BATCH)return;
 let i=GRID_FIRST_BATCH;
 function step(){
  if(gen!==_gridRenderGen)return; // superseded by a newer filter/sort/limit change -- drop this job
  const start=performance.now();
  let html='';
  while(i<shown.length){
   const end=Math.min(i+GRID_MIN_STEP,shown.length);
   html+=shown.slice(i,end).map(cardHTML).join('');
   i=end;
   if(performance.now()-start>=GRID_FRAME_BUDGET_MS)break;
  }
  if(html)grid.insertAdjacentHTML('beforeend',html);
  if(i<shown.length)requestAnimationFrame(step);
 }
 requestAnimationFrame(step);
}
let activeBarExpanded=false;
// Every active Global Controller filter as [label (HTML-safe), clear key], in display order. Takes
// the state to read so the restore offer can label a saved snapshot the same way.
function activeFilterList(s){
 const chips=[];const X=(label,clear)=>chips.push([label,clear]);
 if(s.q)X('“'+esc(s.q)+'”','q');
 s.types.forEach(k=>X(KM[k].label,'type:'+k));
 if(s.struct!=='all')X(s.struct==='limited'?'Limited series':'Multi-season','struct');
 s.plats.forEach(p=>X(esc(p),'plat:'+p));
 s.genres.forEach(g=>X(esc(g),'genre:'+g));
 s.genresExclude.forEach(g=>X('✕ '+esc(g),'genreEx:'+g));
 s.ratings.forEach(r=>X(esc(r),'rating:'+r));
 if(s.minGoat>0)X('🎯 GOAT ≥'+s.minGoat,'minGoat');
 if(s.minMyRating>0)X('★ My Rating ≥'+s.minMyRating.toFixed(1),'minMyRating');
 if(s.ratedOnly)X('★ Rated by me only','rated');
 if(s.unratedOnly)X('☆ Unrated only','unrated');
 if(s.idx.runtime>0)X('Runtime ≤'+s.idx.runtime+'m','idx:runtime');
 const IL={snd:'Soundtrack',ref:'4K Ref',ch:'◉ Cosmic',emo:'Emotional',awe:'Awe',cozy:'Comfort',perf:'Performances',icon:'Iconic',scary:'Scariest',real:'Realistic',reality:'Reality-Altering',dread:'Dread',myst:'Mind',shock:'Shocking',sci:'Scientific',funny:'Funniest',hist:'Historical',vibe2:'Vibe',crit:'Critical',aud:'Audience',tech:'Technical Craft',warmth:'Warmth',comedy:'Comic Intent',beauty:'Beauty'};
 Object.keys(IL).forEach(k=>{if(s.idx[k]>0)X(IL[k]+' ≥'+s.idx[k],'idx:'+k);});
 if(s.yearMin!=null||s.yearMax!=null)X('Year '+(s.yearMin||'←')+'–'+(s.yearMax||'→'),'year');
 if(s.ownedOnly)X('◆ Owned only','owned');
 if(s.notOwnedOnly)X('○ Not owned','notowned');
 if(s.doneOnly)X('✓ Watched / read / played','done');
 if(s.notDoneOnly)X('○ Not yet watched / read / played','notdone');
 if(s.franchiseOnly)X('⚙ Franchise / series','franchise');
 if(s.standaloneOnly)X('◇ Standalone only','standalone');
 const TL={gold:'🥇 Gold',silver:'🥈 Silver',bronze:'🥉 Bronze'};
 s.tierFilter.forEach(t=>X(TL[t],'tier:'+t));
 s.tierFilterExclude.forEach(t=>X('✕ '+TL[t],'tierEx:'+t));
 return chips;
}
// Reset Filters turns solid red with a count while anything is filtered -- see the #resetBtn CSS.
function syncResetBtn(n){
 const b=$('#resetBtn'),c=$('#resetCount');if(!b||!c)return;
 const was=b.classList.contains('hasFilters');
 b.classList.toggle('hasFilters',n>0);
 c.hidden=!n;c.textContent=n?String(n):'';
 b.title=n?'Clear '+n+' active filter'+(n===1?'':'s')+' and go back to the full list':'Clear every filter and go back to the full list';
 b.setAttribute('aria-label',n?'Reset filters, '+n+' active':'Reset filters');
 if(n>0&&!was){b.classList.remove('resetPulse');void b.offsetWidth;b.classList.add('resetPulse');}
}
function renderActiveBar(){
 const bar=$('#activeBar');if(!bar)return;
 const active=activeFilterList(state);
 syncResetBtn(active.length);
 const chips=active.map(c=>'<button type="button" class="chip activeChip" data-clr="'+c[1]+'" style="color:#fca5a5;border-color:#fca5a544">'+c[0]+' ✕</button>');
 if(!chips.length&&restoreOffer){activeBarExpanded=false;bar.innerHTML=restoreOfferHTML();syncDiscoverBtn();return;}
 if(state.combine&&chips.length)chips.unshift('<span class="chip" style="color:#fbbf24;border-color:#fbbf2455">STRICT AND</span>');
 // A heavily-filtered search (multi-platform, several genres in and out, half a dozen thresholds...)
 // can produce enough chips to wrap several rows and push the actual results far down the page.
 // Collapse past a threshold, same "N more" pattern used elsewhere in the app, rather than let the
 // bar grow without bound -- expand/collapse state is deliberately not persisted, just a per-visit
 // convenience.
 const OVERFLOW_AT=10;
 const overflowing=chips.length>OVERFLOW_AT;
 const shown=overflowing&&!activeBarExpanded?chips.slice(0,OVERFLOW_AT):chips;
 const moreBtn=overflowing?'<button type="button" id="activeBarToggle" class="chip" style="color:#7dd3fc;border-color:#7dd3fc44">'+(activeBarExpanded?'▲ show less':'▾ +'+(chips.length-OVERFLOW_AT)+' more')+'</button>':'';
 bar.innerHTML=chips.length?('<span class="lbl mr-1">Active:</span>'+shown.join('')+moreBtn+'<button type="button" id="clearAllF" class="chip" style="color:#94a3b8">clear all</button>'):'';
 if(!chips.length)activeBarExpanded=false; // reset so the next unrelated search doesn't open pre-expanded
 syncDiscoverBtn();
}
const DISCOVER_TIERS=['gold','silver','bronze'];
// "Untried" -- new to you: not owned, not finished, not tiered, not rated. The one definition behind
// both discovery shortcuts: Best Untried Matches (as filters, below) and Surprise Me's Discover pool.
function isUntried(x){return !x.owned&&!wlDone(x.id)&&!x.goat&&!x.silver&&!x.bronze&&x.myRating==null;}
function isDiscoverActive(){
 return state.notOwnedOnly&&state.notDoneOnly&&state.unratedOnly&&DISCOVER_TIERS.every(t=>state.tierFilterExclude.includes(t))&&state.tierFilter.every(t=>!DISCOVER_TIERS.includes(t));
}
function syncDiscoverBtn(){
 const b=$('#discoverBtn');if(!b)return;
 const on=isDiscoverActive();
 b.style.background=on?'linear-gradient(#fcd34d,#f59e0b)':'';
 b.style.color=on?'#1c1917':'';
 b.style.borderColor=on?'#fbbf24':'';
 b.style.boxShadow=on?'0 0 14px #f59e0b66':'';
 b.textContent='✨ Best Untried Matches';
}

/* ===================== VIEW 2 · BESPOKE TASTE ENGINE ===================== */

/* ===================== VIEW 3 · VISUALIZATION SUITE ===================== */
const CH={};
const RCOLORS=['#a5b4fc','#f0abfc','#5eead4'];
function chartsReady(){return typeof Chart!=='undefined';}
var _chartRetry=0;
function initCharts(){
 if(!chartsReady()){
  // Chart.js CDN may still be loading — poll briefly and self-heal instead of failing permanently.
  if(_chartRetry<40){_chartRetry++;setTimeout(function(){if(state.view==='viz'){initCharts();if(CH.bubble)updateCharts(filtered());}},250);
   if(_chartRetry>8)$$('.chartFail').forEach(e=>e.classList.remove('hidden'));
   return;}
  $$('.chartFail').forEach(e=>e.classList.remove('hidden'));return;
 }
 $$('.chartFail').forEach(e=>e.classList.add('hidden'));
 if(CH.bubble)return;
 Chart.defaults.color='#7c8aa5';Chart.defaults.borderColor='rgba(148,163,184,.08)';
 var LEGEND_TEXT='#e2e8f0';
 // Chart.js has no legend-level "gap between swatch and text" option -- boxPadding is a *tooltip*
 // option and does nothing here despite the similar name. A couple of leading spaces in the
 // generated label text is the reliable way to get that breathing room in the legend itself.
 // The global Chart.defaults.color (a muted slate used for axis ticks) is too dark for the legend
 // against the near-black panel, so the legend labels get their own brighter color/size.
 // LEGEND_TEXT has to be stamped onto every generated item as fontColor, not just set as
 // labels.color: Chart.js draws each label with `ctx.fillStyle = legendItem.fontColor`, and it is
 // only the *default* generateLabels that copies labels.color into that field. Overriding
 // generateLabels (which both charts below do, to colour the swatches independently of the
 // per-point arrays) therefore leaves fontColor undefined -- and assigning undefined to fillStyle
 // is silently ignored by the canvas, so the text renders in whatever fill was last used, which
 // on this panel came out near-black. labels.color alone did nothing here.
 CH.bubble=new Chart($('#bubbleC'),{type:'bubble',data:{datasets:[]},options:{responsive:true,maintainAspectRatio:false,
  plugins:{legend:{labels:{usePointStyle:true,boxWidth:8,color:LEGEND_TEXT,font:{size:12},generateLabels:function(chart){
   // The ghost dataset (points the Global Controller has filtered out of scope, kept visible but
   // dimmed for spatial context) isn't a real series -- it never gets its own legend entry.
   return chart.data.datasets.map(function(ds,i){var c=ds._legendColor||'#94a3b8';return {text:'  '+ds.label,fillStyle:c,strokeStyle:c,fontColor:LEGEND_TEXT,pointStyle:'circle',datasetIndex:i,hidden:!chart.isDatasetVisible(i)};}).filter(function(l,i){return !chart.data.datasets[i]._ghost;});
  }}},tooltip:{filter:function(ctx){return !ctx.dataset._ghost;},callbacks:{label:c=>{const d=c.raw;return d.t+' ('+d.yr+') · Crit '+d.x+' · Aud '+d.y+' · Tech '+d.tech+(d.own?' · ◆ owned':'')+(d.canon?' · your canon':'');}}}},
  scales:{x:{title:{display:true,text:'Critical Score'},suggestedMin:55,suggestedMax:100},y:{title:{display:true,text:'Audience Score'},suggestedMin:55,suggestedMax:100}}}});
 CH.radar=new Chart($('#radarC'),{type:'radar',data:{labels:['Critical','Audience','Technical','Dread / Tension','Complexity'],datasets:[]},options:{responsive:true,maintainAspectRatio:false,
  scales:{r:{min:0,max:100,ticks:{stepSize:20,backdropColor:'transparent'},grid:{color:'rgba(148,163,184,.12)'},angleLines:{color:'rgba(148,163,184,.12)'},pointLabels:{color:'#94a3b8',font:{size:10}}}},
  plugins:{legend:{labels:{usePointStyle:true,boxWidth:8,color:LEGEND_TEXT,font:{size:12},generateLabels:function(chart){
   return chart.data.datasets.map(function(ds,i){var c=ds.borderColor||ds.backgroundColor;return {text:'  '+ds.label,fillStyle:c,strokeStyle:c,fontColor:LEGEND_TEXT,pointStyle:'circle',datasetIndex:i,hidden:!chart.isDatasetVisible(i)};});
  }}}}}});
 buildRadarSelects();renderRadarAxisRow();updateRadar();
}
function updateCharts(list){
 $('#vizScope').textContent=list.length+' works in scope · Global Controller filters apply live to chart A. Chart C always reflects your whole catalog.';
 if(!CH.bubble)return;
 CH._vizList=list;
 renderBubble();
 renderSankey();
}
// Panel C · Taste Flow -- a hand-rolled two-column Sankey (same house style as the relationship
// graph in panel D: plain SVG, no chart-library dependency) showing how the medium mix of your
// ENTIRE tiered/owned collection converts into actual taste tiers. Deliberately NOT scoped to
// whatever the Global Controller's filters currently are (unlike chart A) -- this is meant to
// answer "where does my taste come from, overall," and a search/filter left on in a different tab
// silently emptying it (or skewing it to one narrow slice) would be actively misleading, not a
// useful "current scope" view the way the bubble chart's filtering is. Always reads the full
// corpus. Buckets are mutually exclusive so ribbon widths sum cleanly, using the same precedence
// the app already applies when GOAT-boosting a work's match score (goat > silver > bronze > owned
// > untiered -- see recomputeProfileDerived).
var SANKEY_TIERS=[{key:'gold',label:'Gold',color:'#fbbf24'},{key:'silver',label:'Silver',color:'#cbd5e1'},{key:'bronze',label:'Bronze',color:'#cd7f32'},{key:'owned',label:'Owned',color:'#38bdf8'}];
var SANKEY_KINDS=['movie','tv','game','book'];
function sankeyTierOf(x){return x.goat?'gold':x.silver?'silver':x.bronze?'bronze':x.owned?'owned':'untiered';}
function renderSankey(){
 var wrap=$('#sankeyWrap');if(!wrap)return;
 // Untiered is the vast majority of any real corpus -- including it as a node let it dominate the
 // whole diagram's scale and crush Gold/Silver/Bronze/Owned into barely-visible slivers. This chart
 // is about where your tiered/owned works come from, not the untouched bulk of the catalog, so only
 // works that actually landed in a tier flow through it at all.
 var list=ALL.filter(function(x){return sankeyTierOf(x)!=='untiered';});
 if(!list.length){wrap.innerHTML='<div class="p-8 text-center text-slate-500 text-sm">Nothing tiered or owned in scope yet.</div>';return;}
 var counts={};SANKEY_KINDS.forEach(function(k){counts[k]={};SANKEY_TIERS.forEach(function(t){counts[k][t.key]=0;});});
 list.forEach(function(x){if(counts[x.kind])counts[x.kind][sankeyTierOf(x)]++;});
 var leftTotals={};SANKEY_KINDS.forEach(function(k){leftTotals[k]=SANKEY_TIERS.reduce(function(s,t){return s+counts[k][t.key];},0);});
 var rightTotals={};SANKEY_TIERS.forEach(function(t){rightTotals[t.key]=SANKEY_KINDS.reduce(function(s,k){return s+counts[k][t.key];},0);});
 var grand=list.length;
 // wrap is a flex-1 child of a flex-column panel, and CSS grid stretches panel B and panel C to the
 // same row height. Reading wrap's OWN clientHeight here would be self-referential -- this function
 // sets the SVG's height, which grows the wrap, which grows panel C, which grows the stretched row,
 // which grows wrap again next call, compounding taller on every re-render (view switches, filters,
 // resizes all call this). Instead, measure panel B's actual content height (title/desc/dropdowns/
 // chart/axis row, all fixed-size, no feedback loop) and size the diagram to match that -- panel C
 // then stretches to fit it exactly instead of ballooning past it.
 var panelB=$('#panelB'),panelC=$('#panelC'),fallbackH=Math.max(240,(wrap.clientHeight||320)-26);
 var targetH=fallbackH;
 if(panelB&&panelC){
  var axisRow=$('#radarAxisRow');
  var bBottomEl=axisRow&&axisRow.children.length?axisRow:panelB.lastElementChild;
  if(bBottomEl){
   var bContentBottom=bBottomEl.getBoundingClientRect().bottom-panelB.getBoundingClientRect().top+16; // + panel's own bottom padding
   var headerH=wrap.getBoundingClientRect().top-panelC.getBoundingClientRect().top;
   targetH=Math.max(240,bContentBottom-headerH-16);
  }
 }
 var Wd=wrap.clientWidth||700,gapV=10;
 var pxPerUnit=Math.max(0.25,(targetH-gapV*(SANKEY_TIERS.length-1))/grand);
 // Labels live outside the node columns (left labels to the left, right labels to the right) so
 // they never sit on top of the ribbons, which occupy all the horizontal space between the two
 // node columns.
 var topMargin=30,nodeW=14,leftLabelW=98,rightLabelW=98;
 var leftX=leftLabelW,rightX=Wd-rightLabelW-nodeW,curveX=(leftX+nodeW+rightX)/2;
 // left (medium) node geometry
 var leftNodes={},cursor=topMargin;
 SANKEY_KINDS.forEach(function(k){var h=leftTotals[k]*pxPerUnit;if(h<=0)return;leftNodes[k]={y0:cursor,y1:cursor+h,h:h};cursor+=h+gapV;});
 var leftColBottom=cursor-gapV;
 // right (tier) node geometry
 var rightNodes={};cursor=topMargin;
 SANKEY_TIERS.forEach(function(t){var h=rightTotals[t.key]*pxPerUnit;if(h<=0)return;rightNodes[t.key]={y0:cursor,y1:cursor+h,h:h};cursor+=h+gapV;});
 var rightColBottom=cursor-gapV;
 var Ht=Math.max(leftColBottom,rightColBottom)+18;
 // sub-cursors for stacking multiple ribbons within one node
 var leftSub={};SANKEY_KINDS.forEach(function(k){leftSub[k]=0;});
 var rightSub={};SANKEY_TIERS.forEach(function(t){rightSub[t.key]=0;});
 var svg='<svg viewBox="0 0 '+Wd+' '+Ht+'" style="width:100%;height:'+Ht+'px" xmlns="http://www.w3.org/2000/svg">';
 svg+='<text x="'+leftX+'" y="16" fill="#64748b" font-size="9.5" letter-spacing="1" font-weight="600">MEDIUM</text>';
 svg+='<text x="'+(rightX+nodeW)+'" y="16" fill="#64748b" font-size="9.5" letter-spacing="1" font-weight="600" text-anchor="end">TIER</text>';
 // ribbons (drawn first, under the nodes)
 SANKEY_KINDS.forEach(function(k){
  if(!leftNodes[k])return;
  SANKEY_TIERS.forEach(function(t){
   var cnt=counts[k][t.key];if(!cnt||!rightNodes[t.key])return;
   var segH=cnt*pxPerUnit;
   var ly0=leftNodes[k].y0+leftSub[k],ly1=ly0+segH;leftSub[k]+=segH;
   var ry0=rightNodes[t.key].y0+rightSub[t.key],ry1=ry0+segH;rightSub[t.key]+=segH;
   var x1=leftX+nodeW,x2=rightX;
   var d='M'+x1+','+ly0+' C'+curveX+','+ly0+' '+curveX+','+ry0+' '+x2+','+ry0+
    ' L'+x2+','+ry1+' C'+curveX+','+ry1+' '+curveX+','+ly1+' '+x1+','+ly1+' Z';
   svg+='<path d="'+d+'" fill="'+KM[k].c+'" opacity="0.38" class="skRibbon"><title>'+KM[k].label+' → '+t.label+' · '+cnt+' works</title></path>';
  });
 });
 // nodes + labels on top, labels sitting clear of the ribbon area
 SANKEY_KINDS.forEach(function(k){
  var n=leftNodes[k];if(!n)return;
  svg+='<rect x="'+leftX+'" y="'+n.y0+'" width="'+nodeW+'" height="'+n.h+'" fill="'+KM[k].c+'" rx="2"><title>'+KM[k].label+' · '+leftTotals[k]+' works</title></rect>';
  svg+='<text x="'+(leftX-8)+'" y="'+(n.y0+n.h/2+1)+'" fill="#cbd5e1" font-size="10.5" font-weight="600" text-anchor="end">'+KM[k].label+'</text>';
  svg+='<text x="'+(leftX-8)+'" y="'+(n.y0+n.h/2+13)+'" fill="#64748b" font-size="9" text-anchor="end">'+leftTotals[k]+'</text>';
 });
 SANKEY_TIERS.forEach(function(t){
  var n=rightNodes[t.key];if(!n)return;
  svg+='<rect x="'+rightX+'" y="'+n.y0+'" width="'+nodeW+'" height="'+n.h+'" fill="'+t.color+'" rx="2"><title>'+t.label+' · '+rightTotals[t.key]+' works</title></rect>';
  svg+='<text x="'+(rightX+nodeW+8)+'" y="'+(n.y0+n.h/2+1)+'" fill="#cbd5e1" font-size="10.5" font-weight="600">'+t.label+'</text>';
  svg+='<text x="'+(rightX+nodeW+8)+'" y="'+(n.y0+n.h/2+13)+'" fill="#64748b" font-size="9">'+rightTotals[t.key]+'</text>';
 });
 svg+='</svg>';
 wrap.innerHTML=svg;
}
var bubbleMed='all';
// The field used to advertise a "min score 55+" label with no filter anywhere actually enforcing
// it -- every point in scope got plotted regardless, which on top of getting the number wrong could
// make the chart a several-thousand-point smear whenever the Global Controller had no filters
// active. bubbleMinScore is the real, live-adjustable threshold that label always should have been.
var bubbleMinScore=0;
function renderBubble(){
 if(!CH.bubble)return;
 var inScope=CH._vizList||ALL;
 var inScopeIds=new Set(inScope.map(function(x){return x.id;}));
 var list=inScope.filter(function(x){return x.crit>=bubbleMinScore;});
 var mk=function(kind,fill,line){return list.filter(function(x){return x.kind===kind;}).map(function(x){
  var canon=!!(x.goat||x.silver);
  return {x:x.crit,y:x.aud,r:Math.max(3,Math.min(15,(x.tech-70)/2.1+3)),t:x.title,yr:x.year,tech:x.tech,own:!!x.owned,canon:canon,
   _bg:x.owned?fill.replace(/,[^,]*\)$/,',.85)'):fill,_bd:canon?'#fbbf24':line};});};
 var sets=[
  {label:'Movies',kind:'movie',data:mk('movie','rgba(167,139,250,.45)','#a78bfa'),_legendColor:'#a78bfa'},
  {label:'TV',kind:'tv',data:mk('tv','rgba(34,211,238,.40)','#22d3ee'),_legendColor:'#22d3ee'},
  {label:'Games',kind:'game',data:mk('game','rgba(251,191,36,.40)','#fbbf24'),_legendColor:'#fbbf24'},
  {label:'Books',kind:'book',data:mk('book','rgba(74,222,128,.38)','#4ade80'),_legendColor:'#4ade80'}];
 // backgroundColor/borderColor are per-point arrays here (owned/canon styling) -- Chart.js's legend
 // reads dataset.backgroundColor directly and an array isn't a valid canvas fill color, so the
 // legend gets its swatch color from the flat _legendColor via a custom generateLabels instead.
 sets.forEach(function(s){
  s.backgroundColor=s.data.map(function(p){return p._bg;});
  s.borderColor=s.data.map(function(p){return p._bd;});
  s.borderWidth=s.data.map(function(p){return p.canon?2:1;});
 });
 var shown=(bubbleMed==='all'?sets:sets.filter(function(d){return d.kind===bubbleMed;}));
 // Ghost dataset: works the Global Controller has filtered out of scope (still honoring the Show
 // medium tab and min-score slider, so ghosts stay comparable to the live points) drawn as faint,
 // non-interactive dots. Filtering used to just make points vanish with no positional reference --
 // this keeps the whole catalog's shape visible while still highlighting what's actually in scope.
 var ghostPool=ALL.filter(function(x){return !inScopeIds.has(x.id)&&x.crit>=bubbleMinScore&&(bubbleMed==='all'||x.kind===bubbleMed);});
 var ghostData=ghostPool.map(function(x){return {x:x.crit,y:x.aud,r:Math.max(3,Math.min(15,(x.tech-70)/2.1+3)),t:x.title,yr:x.year,tech:x.tech,own:!!x.owned,canon:false};});
 var ghostSet={label:'Filtered out',order:-1,_ghost:true,data:ghostData,backgroundColor:'rgba(148,163,184,.07)',borderColor:'rgba(148,163,184,.14)',borderWidth:1,hoverBackgroundColor:'rgba(148,163,184,.07)',hoverBorderColor:'rgba(148,163,184,.14)'};
 CH.bubble.data.datasets=ghostData.length?[ghostSet].concat(shown):shown;
 CH.bubble.update('none');
 ['movie','tv','game','book'].forEach(function(k){
  var el=document.querySelector('.bmCount[data-bm-count="'+k+'"]');if(!el)return;
  var inKind=list.filter(function(x){return x.kind===k;});
  el.textContent='('+inKind.filter(function(x){return x.owned;}).length+'/'+inKind.length+')';
 });
 var allEl=document.querySelector('.bmCount[data-bm-count="all"]');
 if(allEl)allEl.textContent='('+list.filter(function(x){return x.owned;}).length+'/'+list.length+')';
 var scopeNote=$('#bubbleScopeNote');
 if(scopeNote)scopeNote.textContent=ghostData.length?('+'+ghostData.length+' dimmed, outside current filters'):'';
}
// Every 0-100 scored axis in the app (same rubric as the Global Controller's Advanced Filters
// sliders, INDEX_DEFS, minus runtime -- that one's a minutes cap, not a 0-100 score) is available
// to plot on the radar. Any of these can fill any of the 5 slots -- radarAxes holds the current
// assignment, defaulting to the chart's original 5. Built lazily since INDEX_DEFS is defined later
// in the file (boot section).
var AXIS_METRICS=null;
function axisMetrics(){
 if(!AXIS_METRICS)AXIS_METRICS=INDEX_DEFS.filter(function(d){return d[0]!=='runtime';}).map(function(d){return {key:d[0],label:d[1]};}).sort(function(a,b){return a.label.localeCompare(b.label);});
 return AXIS_METRICS;
}
var radarAxes=['crit','aud','tech','dread','myst'];
function axisLabel(key){var m=axisMetrics().find(function(a){return a.key===key;});return m?m.label:key;}
function fingerprintOf(val){
 if(!val)return null;
 const i=val.indexOf('::');if(i<0)return null;
 const kind=val.slice(0,i),key=val.slice(i+2);
 if(kind==='id'){const it=byId.get(key);if(!it)return null;return{label:it.title,data:radarAxes.map(function(k){return it[k]||0;})};}
 const works=ALL.filter(x=>creditMatches(x.creator,key));if(!works.length)return null;
 const avg=f=>Math.round(works.reduce((s,x)=>s+f(x),0)/works.length);
 return{label:key+' (avg of '+works.length+')',data:radarAxes.map(function(k){return avg(function(x){return x[k]||0;});})};
}
function renderRadarAxisRow(){
 var el=$('#radarAxisRow');if(!el)return;
 el.innerHTML=radarAxes.map(function(k,i){
  var opts=axisMetrics().map(function(m){return '<option value="'+m.key+'"'+(m.key===k?' selected':'')+'>'+esc(m.label)+'</option>';}).join('');
  return '<select class="radarAxisSel inp" style="width:100%;min-width:0;font-size:10.5px;padding:2px 6px;text-overflow:ellipsis;white-space:nowrap;overflow:hidden" data-axis-i="'+i+'" title="What axis '+(i+1)+' compares by">'+opts+'</select>';
 }).join('');
}
function setRadarAxis(i,key){
 radarAxes[i]=key;
 if(CH.radar)CH.radar.data.labels=radarAxes.map(axisLabel);
 updateRadar();
}
// Options catalog for the radar comboboxes (built once)
function radarOptions(){
 var groups=[];
 [['Films','movie'],['TV Series','tv'],['Video Games','game'],['Books','book']].forEach(function(g){
  var opts=ALL.filter(function(x){return x.kind===g[1];}).sort(function(a,b){return b.gm-a.gm;}).map(function(x){return {v:'id::'+x.id,label:x.title+' ('+x.year+')',search:(x.title+' '+(x.creator||'')).toLowerCase()};});
  groups.push({name:g[0],opts:opts});
 });
 groups.push({name:'Directors Pantheon (avg)',opts:directorsPantheon.map(function(d){return {v:'cr::'+d.name,label:d.name,search:d.name.toLowerCase()};})});
 groups.push({name:'Gaming Auteurs (avg)',opts:gamingAuteurs.map(function(a){return {v:'cr::'+a.name,label:a.name,search:a.name.toLowerCase()};})});
 if(typeof authorsPantheon!=='undefined')groups.push({name:'Authors Pantheon (avg)',opts:authorsPantheon.map(function(a){return {v:'cr::'+a.name,label:a.name,search:a.name.toLowerCase()};})});
 return groups;
}
var RADAR_OPTS=null;
function radarLabelFor(v){
 if(!v)return '— empty slot —';
 if(!RADAR_OPTS)RADAR_OPTS=radarOptions();
 for(var i=0;i<RADAR_OPTS.length;i++){for(var j=0;j<RADAR_OPTS[i].opts.length;j++){if(RADAR_OPTS[i].opts[j].v===v)return RADAR_OPTS[i].opts[j].label;}}
 return v.indexOf('cr::')===0?v.slice(4):v;
}
function renderRadarList(combo,q){
 if(!RADAR_OPTS)RADAR_OPTS=radarOptions();
 q=(q||'').trim().toLowerCase();
 var cur=$('#'+combo.dataset.slot).value;
 var listEl=combo.querySelector('.rcList');
 var html='<div class="rcOpt'+(cur===''?' sel':'')+'" data-v="">— empty slot —</div>';
 var any=false;
 RADAR_OPTS.forEach(function(g){
  var matches=q?g.opts.filter(function(o){return o.search.indexOf(q)>=0;}):g.opts;
  if(!matches.length)return;
  any=true;
  html+='<div class="rcOptGroup">'+esc(g.name)+'</div>';
  html+=matches.slice(0,q?40:200).map(function(o){return '<div class="rcOpt'+(cur===o.v?' sel':'')+'" data-v="'+esc(o.v)+'" title="'+esc(o.label)+'">'+esc(o.label)+'</div>';}).join('');
 });
 if(!any)html='<div class="rcEmpty">No matches for “'+esc(q)+'”</div>';
 listEl.innerHTML=html;
}
function setRadarSlot(slot,v){
 $('#'+slot).value=v;
 var combo=$('.radarCombo[data-slot='+slot+']');
 if(combo)combo.querySelector('.rcLabel').textContent=radarLabelFor(v);
 updateRadar();
}
function buildRadarSelects(){
 RADAR_OPTS=radarOptions();
 // default selections (only if unset) -- prefer the user's own Gold favorites so the chart opens
 // on their taste rather than an arbitrary editorial pick; fall back when they haven't declared any.
 var gold=ALL.filter(function(x){return x.goat;}).sort(function(a,b){return b.gm-a.gm;});
 var defs={r1:'id::m13',r2:'id::g02',r3:'cr::Stanley Kubrick'};
 if(gold.length)defs.r1='id::'+gold[0].id;
 if(gold.length>1)defs.r2='id::'+gold[1].id;
 if(gold.length>2)defs.r3='id::'+gold[2].id;
 ['r1','r2','r3'].forEach(function(slot){
  var hid=$('#'+slot);if(!hid)return;
  if(!hid.value)hid.value=defs[slot];
  var combo=$('.radarCombo[data-slot='+slot+']');
  if(combo)combo.querySelector('.rcLabel').textContent=radarLabelFor(hid.value);
 });
}
function updateRadar(){if(!CH.radar)return;
 CH.radar.data.datasets=['#r1','#r2','#r3'].map((s,i)=>{const f=fingerprintOf($(s).value);if(!f)return null;
  return{label:f.label,data:f.data,borderColor:RCOLORS[i],backgroundColor:RCOLORS[i]+'22',pointBackgroundColor:RCOLORS[i],borderWidth:2,pointRadius:2.5};}).filter(Boolean);
 CH.radar.update();
}

/* ===================== VIEW 4 · REFERENCE MATRICES ===================== */
// MATRIX_TITLES/matrixOwn/matrixNavQ and matrixBlock/renderMatrixNav/renderMatrices now
// live in app/matrices.js (they take state/ALL/$/$$ as explicit parameters, per ARCHITECTURE.md
// "Known limits"). Every call below now passes them in.

/* ===================== VIEW 5 · PAN-CREATOR ARCHIVES ===================== */
// worksFor/creatorCard/sortCreatorPairs/renderCreators (and CREATOR_TOTAL) now live in
// app/creators.js (they take state/ALL/$/$$ as explicit parameters, per ARCHITECTURE.md
// "Known limits"). Every call below now passes them in.

/* ===================== VIEW 6 · CONTENDERS LEDGER ===================== */
function gauge(p){const r=26,c=2*Math.PI*r,off=c*(1-p/100);const col=p>=90?'#34d399':p>=80?'#a5b4fc':p>=70?'#7dd3fc':'#fbbf24';
 return '<svg width="64" height="64" aria-hidden="true"><circle cx="32" cy="32" r="'+r+'" fill="none" stroke="#1b2740" stroke-width="5"/><circle cx="32" cy="32" r="'+r+'" fill="none" stroke="'+col+'" stroke-width="5" stroke-linecap="round" stroke-dasharray="'+c.toFixed(1)+'" stroke-dashoffset="'+off.toFixed(1)+'" transform="rotate(-90 32 32)"/><text x="32" y="34" text-anchor="middle" dominant-baseline="middle" fill="#f1f5f9" font-size="15" font-weight="800">'+p+'</text></svg>';}
function gaugeC(p,col){const r=26,c=2*Math.PI*r,off=c*(1-p/100);return '<svg width="64" height="64" aria-hidden="true"><circle cx="32" cy="32" r="'+r+'" fill="none" stroke="#1b2740" stroke-width="5"/><circle cx="32" cy="32" r="'+r+'" fill="none" stroke="'+col+'" stroke-width="5" stroke-linecap="round" stroke-dasharray="'+c.toFixed(1)+'" stroke-dashoffset="'+off.toFixed(1)+'" transform="rotate(-90 32 32)"/><text x="32" y="34" text-anchor="middle" dominant-baseline="middle" fill="#f1f5f9" font-size="15" font-weight="800">'+p+'</text></svg>';}
let graphCenter=null;
function graphNeighbors(center){
 // center is {type:'creator'|'work', key}. Returns nodes+links for a radial ego-graph.
 var nodes=[],links=[],seen={};
 function addNode(nd){if(seen[nd.id])return seen[nd.id];seen[nd.id]=nd;nodes.push(nd);return nd;}
 var c;
 if(center.type==='creator'){
  c=addNode({id:'cr:'+center.key,label:center.key,type:'creator',size:16,canon:false});
  var works=ALL.filter(function(x){return x.creator&&x.creator.indexOf(center.key)>=0;}).sort(function(a,b){return b.gm-a.gm;}).slice(0,8);
  works.forEach(function(w){var nd=addNode({id:w.id,label:w.title,type:'work',kind:w.kind,size:8+w.gm/14,canon:!!(w.goat||w.silver),ref:w});links.push({s:c.id,t:nd.id,kind:'made',why:center.key+' created “'+w.title+'”'});});
  // co-creators via shared families among those works (surface 4 related creators)
  var famSet={};works.forEach(function(w){(w.fam||[]).forEach(function(f){famSet[f]=1;});});
  var related={};
  ALL.forEach(function(x){if(!x.creator||x.creator.indexOf(center.key)>=0)return;var sh=(x.fam||[]).filter(function(f){return famSet[f];});if(sh.length>=2&&(x.goat||x.silver||x.gm>=88)){x.creator.split(/,| and | & /).forEach(function(cr){cr=cr.trim();if(cr.length>3)related[cr]=(related[cr]||0)+1;});}});
  Object.keys(related).sort(function(a,b){return related[b]-related[a];}).slice(0,5).forEach(function(cr){var nd=addNode({id:'cr:'+cr,label:cr,type:'creator',size:12,canon:false});links.push({s:c.id,t:nd.id,kind:'kin',why:'Shares recurring themes with '+center.key});});
 } else {
  var w=byId.get(center.key);if(!w)return {nodes:[],links:[]};
  c=addNode({id:w.id,label:w.title,type:'work',kind:w.kind,size:18,canon:!!(w.goat||w.silver),ref:w});
  // its creator
  if(w.creator){var cnd=addNode({id:'cr:'+w.creator,label:w.creator,type:'creator',size:13,canon:false});links.push({s:c.id,t:cnd.id,kind:'by',why:'Created by '+w.creator});}
  // sibling works by same creator
  ALL.filter(function(x){return x.id!==w.id&&x.creator&&w.creator&&x.creator===w.creator;}).sort(function(a,b){return b.gm-a.gm;}).slice(0,4).forEach(function(sib){var nd=addNode({id:sib.id,label:sib.title,type:'work',kind:sib.kind,size:8+sib.gm/16,canon:!!(sib.goat||sib.silver),ref:sib});links.push({s:c.id,t:nd.id,kind:'sibling',why:'Also by '+w.creator});});
  // thematic neighbors (shared families, high match, cross-medium preferred)
  var fams=w.fam||[];
  ALL.filter(function(x){return x.id!==w.id&&x.creator!==w.creator;}).map(function(x){var sh=(x.fam||[]).filter(function(f){return fams.indexOf(f)>=0;});return {x:x,sh:sh.length,cross:x.kind!==w.kind};}).filter(function(o){return o.sh>=2;}).sort(function(a,b){return (b.sh-a.sh)||(b.x.gm-a.x.gm);}).slice(0,6).forEach(function(o){var x=o.x;var shared=(x.fam||[]).filter(function(f){return fams.indexOf(f)>=0;}).slice(0,2).join(', ');var nd=addNode({id:x.id,label:x.title,type:'work',kind:x.kind,size:7+x.gm/16,canon:!!(x.goat||x.silver),ref:x});links.push({s:c.id,t:nd.id,kind:'theme',why:'Shared themes: '+shared});});
 }
 return {nodes:nodes,links:links,center:c};
}
var graphTrail=[];
function graphKey(center){return center.type+':'+center.key;}
function renderGraph(center,fromTrail){
 var wrap=$('#graphWrap');if(!wrap)return;
 // breadcrumb history: push unless we're navigating via the trail itself or repeating the current node
 if(!fromTrail){
  var k=graphKey(center);
  if(!graphCenter||graphKey(graphCenter)!==k){
   // if this node is already in the trail, truncate back to it; else append current before moving
   var existing=-1;graphTrail.forEach(function(t,i){if(graphKey(t)===k)existing=i;});
   if(existing>=0)graphTrail=graphTrail.slice(0,existing);
   else if(graphCenter)graphTrail.push(graphCenter);
   if(graphTrail.length>8)graphTrail=graphTrail.slice(-8);
  }
 }
 graphCenter=center;
 var g=graphNeighbors(center);
 if(!g.nodes.length){wrap.innerHTML='<div class="p-8 text-center text-slate-500 text-sm">Nothing to graph from here.</div>';return;}
 var Wd=wrap.clientWidth||760,Ht=470,cx=Wd/2,cy=Ht/2;
 var others=g.nodes.filter(function(nd){return nd.id!==g.center.id;});
 var R=Math.min(cx,cy)-70;
 g.center.x=cx;g.center.y=cy;
 others.forEach(function(nd,i){var ang=(i/others.length)*Math.PI*2-Math.PI/2;var rr=R*(nd.type==='creator'?0.72:1);nd.x=cx+Math.cos(ang)*rr;nd.y=cy+Math.sin(ang)*rr;});
 var pos={};g.nodes.forEach(function(nd){pos[nd.id]=nd;});
 var lkCol={made:'#a78bfa',by:'#a78bfa',kin:'#64748b',sibling:'#22d3ee',theme:'#c084fc'};
 var lkLabel={made:'created','by':'created by',kin:'kindred creator',sibling:'same creator',theme:'shared theme'};
 var svg='<svg viewBox="0 0 '+Wd+' '+Ht+'" style="width:100%;height:'+Ht+'px" xmlns="http://www.w3.org/2000/svg">';
 // edges (thicker invisible hit-area for easy hover, visible line on top, midpoint dot with reason)
 g.links.forEach(function(l){var a=pos[l.s],b=pos[l.t];if(!a||!b)return;var col=lkCol[l.kind]||'#475569';var why=l.why||lkLabel[l.kind]||'';
  svg+='<g class="gedge"><line x1="'+a.x.toFixed(1)+'" y1="'+a.y.toFixed(1)+'" x2="'+b.x.toFixed(1)+'" y2="'+b.y.toFixed(1)+'" stroke="transparent" stroke-width="12" style="cursor:help"><title>'+esc(why)+'</title></line>'
   +'<line x1="'+a.x.toFixed(1)+'" y1="'+a.y.toFixed(1)+'" x2="'+b.x.toFixed(1)+'" y2="'+b.y.toFixed(1)+'" stroke="'+col+'" stroke-width="1.3" opacity="0.42" pointer-events="none"/></g>';});
 // nodes
 g.nodes.forEach(function(nd){
  var col=nd.type==='creator'?'#e2e8f0':(KM[nd.kind]?KM[nd.kind].c:'#94a3b8');
  var rr=nd.size;
  svg+='<g class="gnode" data-gtype="'+nd.type+'" data-gkey="'+esc(nd.type==='creator'?nd.label:nd.id)+'" style="cursor:pointer">';
  if(nd.canon)svg+='<circle cx="'+nd.x.toFixed(1)+'" cy="'+nd.y.toFixed(1)+'" r="'+(rr+3.5)+'" fill="none" stroke="#fbbf24" stroke-width="2"/>';
  svg+='<circle cx="'+nd.x.toFixed(1)+'" cy="'+nd.y.toFixed(1)+'" r="'+rr+'" fill="'+col+'" fill-opacity="'+(nd.type==='creator'?0.9:0.8)+'" stroke="#0a1120" stroke-width="1.5"><title>'+esc(nd.label)+(nd.ref?' \u00b7 \ud83c\udfaf'+nd.ref.gm:'')+(nd.type==='creator'?' \u00b7 click to explore':'')+'</title></circle>';
  var lbl=nd.label.length>22?nd.label.slice(0,20)+'\u2026':nd.label;
  var ty=nd.y+rr+11;
  svg+='<text x="'+nd.x.toFixed(1)+'" y="'+ty.toFixed(1)+'" text-anchor="middle" fill="'+(nd.id===g.center.id?'#f1f5f9':'#94a3b8')+'" font-size="'+(nd.id===g.center.id?11:9.5)+'" font-weight="'+(nd.id===g.center.id?700:400)+'" pointer-events="none">'+esc(lbl)+'</text>';
  svg+='</g>';
 });
 svg+='</svg>';
 // breadcrumb trail + legend
 var crumbs='';
 if(graphTrail.length){
  var backBtn='<button type="button" id="graphBack" class="flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 text-slate-300 hover:border-indigo-500 hover:text-indigo-300 transition-colors shrink-0" title="Back one step">\u2190 Back</button>';
  var homeBtn='<button type="button" id="graphHome" class="px-2 py-1 rounded-md border border-slate-700 text-slate-500 hover:border-slate-500 hover:text-slate-300 transition-colors shrink-0" data-i="0" title="Jump to the start of this path">\u2302</button>';
  crumbs='<div id="graphTrail" class="flex items-center flex-wrap gap-1.5 mb-2.5 p-1.5 rounded-lg text-[11px]" style="background:rgba(15,22,38,.6);border:1px solid rgba(51,65,85,.5)">'
   +homeBtn+backBtn
   +'<span class="text-slate-600 mx-0.5">/</span>'
   +graphTrail.map(function(t,i){var lab=t.type==='creator'?t.key:((byId.get(t.key)||{}).title||t.key);return '<button type="button" class="graphCrumb px-2 py-1 rounded-md hover:bg-indigo-500/15 border border-transparent hover:border-indigo-500/40 text-slate-400 hover:text-indigo-200 transition-colors" data-i="'+i+'">'+esc(lab.length>18?lab.slice(0,16)+'\u2026':lab)+'</button><span class="text-slate-700">\u203a</span>';}).join('')
   +'<span class="px-2 py-1 rounded-md text-slate-100 font-semibold" style="background:#4f46e533;border:1px solid #6366f155">'+esc((center.type==='creator'?center.key:((byId.get(center.key)||{}).title||center.key)))+'</span>'
   +'</div>';
 }
 var legend='<div class="flex items-center flex-wrap gap-x-2 gap-y-1.5 mt-2.5 p-2 rounded-lg text-[9.5px] text-slate-400" style="background:rgba(15,22,38,.5);border:1px solid rgba(51,65,85,.4)">'
  +'<span class="flex items-center gap-1 px-1.5 py-0.5 rounded" style="background:#a78bfa1a"><span style="display:inline-block;width:10px;height:2px;background:#a78bfa;border-radius:2px"></span> creator/work</span>'
  +'<span class="flex items-center gap-1 px-1.5 py-0.5 rounded" style="background:#22d3ee1a"><span style="display:inline-block;width:10px;height:2px;background:#22d3ee;border-radius:2px"></span> same creator</span>'
  +'<span class="flex items-center gap-1 px-1.5 py-0.5 rounded" style="background:#c084fc1a"><span style="display:inline-block;width:10px;height:2px;background:#c084fc;border-radius:2px"></span> shared theme</span>'
  +'<span class="flex items-center gap-1 px-1.5 py-0.5 rounded" style="background:#64748b1a"><span style="display:inline-block;width:10px;height:2px;background:#64748b;border-radius:2px"></span> kindred creator</span>'
  +'<span class="flex items-center gap-1 px-1.5 py-0.5 rounded" style="background:#fbbf241a;color:#fbbf24"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;border:1.5px solid #fbbf24"></span> your canon</span>'
  +'<span class="text-slate-600 ml-auto">hover a line for why it connects</span></div>';
 wrap.innerHTML=crumbs+svg+legend;
}
// The user's own top Gold favorite makes the best default graph center -- falls back to a fixed
// editorial pick only if they haven't declared any favorites yet.
function defaultGraphCenter(){
 var gold=ALL.filter(function(x){return x.goat;}).sort(function(a,b){return b.gm-a.gm;});
 if(gold.length)return {type:'work',key:gold[0].id};
 return {type:'creator',key:'Christopher Nolan'};
}
function graphChips(){
 var el=$('#graphChips');if(!el)return;
 var seeds=[['creator','Christopher Nolan'],['creator','Denis Villeneuve'],['work','m09'],['creator','Cormac McCarthy'],['creator','John Carpenter'],['work','g45']];
 var gold=ALL.filter(function(x){return x.goat;}).sort(function(a,b){return b.gm-a.gm;}).slice(0,3);
 var goldSeeds=gold.map(function(x){return ['work',x.id];});
 // put the user's own favorites first, then fall back to the fixed editorial list, deduped
 var seen={};var all=goldSeeds.concat(seeds).filter(function(s){var k=s[0]+':'+s[1];if(seen[k])return false;seen[k]=1;return true;}).slice(0,6);
 el.innerHTML=all.map(function(s){var lbl=s[0]==='creator'?s[1]:(byId.get(s[1])||{}).title||s[1];var isGold=s[0]==='work'&&(byId.get(s[1])||{}).goat;return '<button type="button" class="graphChip text-[10.5px] px-2 py-0.5 rounded-lg border transition-colors '+(isGold?'border-amber-500/50 text-amber-300 hover:border-amber-400':'border-slate-700 text-slate-300 hover:border-indigo-500 hover:text-indigo-300')+'" data-gtype="'+s[0]+'" data-gkey="'+esc(s[1])+'" title="'+(isGold?'Your Gold favorite':'')+'">'+esc(lbl)+'</button>';}).join('');
}
let contMedium='all';
function contenderFranchiseKey(title){
 var k=String(title||'').split(/:|\s[\u2014\u2013-]\s|\s\(|\sSeason\s|\sPart\s/)[0].trim();
 return k.length>=4?k:'';
}
/* The library works in a contender's franchise, worked out once per contender (titles never
   change at runtime). Its own record is left out: the released one (migratedTo), or one entered
   before it came out (ledgerId), so a title is never a reason to look forward to itself. */
function isOwnRecord(c,x){return x.id===c.migratedTo||x.id===c.ledgerId;}
function contenderFranchise(c){
 if(c._fam)return c._fam;
 var k=contenderFranchiseKey(c.title);
 c._fam=k?ALL.filter(function(x){return !isOwnRecord(c,x)&&(x.title===k||x.title.indexOf(k+':')===0||x.title.indexOf(k+' ')===0);}):[];
 return c._fam;
}
function anticipationScore(c){
 // Personal 'For You' anticipation: how much this upcoming release matches YOUR taste,
 // blended with the editorial GOAT probability. Driven by the creative lead's pull in your engine.
 var lead=(c.creativeLead||'');var pull=0;var reasons=[];
 GOAT_CREATOR_BOOST.forEach(function(b){if(lead.indexOf(b[0])>=0){pull=Math.max(pull,b[1]);reasons.push(b[0]+' is in your creator pantheon');}});
 if(typeof BOOK_CREATOR_BOOST!=='undefined')BOOK_CREATOR_BOOST.forEach(function(b){if(lead.indexOf(b[0])>=0){pull=Math.max(pull,b[1]);reasons.push(b[0]+' is a favorite author');}});
 /* The creator weights DERIVED from tiers, ratings and ownership count here too. They did not
    before, because this only ever read the hand-set pantheon list -- so someone who had Gold-tiered
    four Villeneuve films but never opened the manual creator-boost toggles got a Dune: Part Three
    anticipation score with no personal component in it at all, which is the exact case this
    screen exists for. */
 Object.keys(AUTO_CREATOR_BOOST).forEach(function(nm){
  if(AUTO_CREATOR_BOOST[nm]>0&&lead.indexOf(nm)>=0){
   pull=Math.max(pull,AUTO_CREATOR_BOOST[nm]);
   reasons.push('your own ratings and tiers favor '+nm);
  }
 });
 // pantheon membership adds pull
 var inPantheon=(directorsPantheon.some(function(d){return creditMatches(lead,d.name);})||gamingAuteurs.some(function(a){return creditMatches(lead,a.name);})||(typeof authorsPantheon!=='undefined'&&authorsPantheon.some(function(a){return creditMatches(lead,a.name);})));
 if(inPantheon){pull=Math.max(pull,8);if(!reasons.length)reasons.push(lead+' is in the Creator Archives pantheon');}
 // do you own / love works by this lead already?
 var byLead=ALL.filter(function(x){return !isOwnRecord(c,x)&&x.creator&&lead&&x.creator.indexOf(lead)>=0;});
 var ownedByLead=byLead.filter(function(x){return x.owned;}).length;
 /* Their best work, not their average. A mean over a long catalogue says more about how much
    filler a prolific creator has than about what their next major project is likely to be worth
    to this person -- the same reason directorCorpusScore() reads a top-3 average rather than a
    career mean. */
 var topByLead=byLead.slice().sort(function(a,b){return b.gm-a.gm;}).slice(0,3);
 var avgGm=topByLead.length?Math.round(topByLead.reduce(function(s,x){return s+x.gm;},0)/topByLead.length):0;
 if(ownedByLead>=2)reasons.push('you own '+ownedByLead+' of their works');
 /* The franchise counts too, not just the credited lead. The Hunt for Gollum is led by Andy Serkis,
    who has no pull in anyone's engine, but someone who owns and Gold-tiers the Lord of the Rings
    films is exactly who it is for. The franchise is the part of the title before its subtitle
    ("The Lord of the Rings", "Dune"), or the whole title when there is none, which finds what it
    adapts (the Elden Ring film finds the game, The Fisherman the novel). Matched on that whole
    name, so "Alien" finds Alien: Romulus but not Aliens or Alien Nation. */
 var fam=contenderFranchise(c);
 if(fam.length){
  var topFam=fam.slice().sort(function(a,b){return b.gm-a.gm;}).slice(0,3);
  var famGm=Math.round(topFam.reduce(function(s,x){return s+x.gm;},0)/topFam.length);
  var lovedWorks=fam.filter(function(x){return x.goat||x.silver||x.owned||(typeof x.myRating==='number'&&x.myRating>=8);});
  var loved=lovedWorks.length;
  if(loved){
   pull=Math.max(pull,4+Math.min(6,loved*2));
   var KIND_WORD={movie:'film',tv:'series',game:'game',book:'book'};
   reasons.push(loved===1?'you own or love '+lovedWorks[0].title+' ('+(KIND_WORD[lovedWorks[0].kind]||lovedWorks[0].kind)+')'
    :'you own or love '+loved+' '+contenderFranchiseKey(c.title).replace(/^The /,'')+' works');
  }
  avgGm=Math.max(avgGm,famGm);
 }
 // blend: editorial probability (60%) + creator pull scaled (25%) + your avg match to their catalog (15%)
 var pullNorm=Math.min(100,50+pull*3.2);
 var score=Math.round(c.goatProbability*0.6+pullNorm*0.25+(avgGm||70)*0.15);
 score=Math.max(40,Math.min(99,score));
 // The same creator can qualify by more than one route (pantheon and your own tiers); say it once.
 reasons=reasons.filter(function(r,i){return reasons.indexOf(r)===i;});
 return {score:score,reasons:reasons.slice(0,3),pull:pull};
}
var contSort='foryou';
var contSearchQ='';
/* Only trusts an unambiguous "Month DD, YYYY" window (e.g. "November 19, 2026") -- vaguer windows
   like a bare year or "shoots 2027" can't be reliably compared to today, so they're left alone
   rather than risk a false flag. */
function parseWindowDate(window){
 var m=(window||'').match(/([A-Z][a-z]+ \d{1,2},? \d{4})/);
 if(!m)return null;
 var d=new Date(m[1]);
 return isNaN(d.getTime())?null:d;
}
/* A point in time for ordering windows: an exact date as it is, and anything vaguer at the END of
   the period it names -- a month ("November 2027") at its last day, a part of a year ("Late 2026",
   "Summer 2027") at the end of that part, a bare year at December 31 -- since that is the latest
   it can be and still be on time. So a dated title always comes before an undated one in the same
   period, and anything with no year at all ("TBA") comes last. A note in parentheses is about the
   window, not the window itself, so its year is ignored: "TBA (no release date set as of mid-2026)"
   is still TBA. Only for sorting: nothing is ever flagged or counted down from anything vaguer than
   an exact date. */
var CONT_MONTHS=['january','february','march','april','may','june','july','august','september','october','november','december'];
var CONT_PARTS={early:3,spring:5,mid:7,summer:8,late:11,fall:11,autumn:11,holiday:11,winter:11};
function windowSortKey(window){
 var s=(window||'').replace(/\([^)]*\)/g,' ');
 var d=parseWindowDate(s);if(d)return d.getTime();
 var mm=s.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December),? (\d{4})\b/);
 if(mm)return new Date(+mm[2],CONT_MONTHS.indexOf(mm[1].toLowerCase())+1,0).getTime();
 var pm=s.match(/\b(Early|Spring|Mid|Summer|Late|Fall|Autumn|Holiday|Winter)\b[\s-]*(\d{4})\b/i);
 if(pm)return new Date(+pm[2],CONT_PARTS[pm[1].toLowerCase()]+1,0).getTime();
 var y=s.match(/\b(19|20)\d{2}\b/);
 if(y)return new Date(+y[0],11,31).getTime();
 return Infinity;
}
/* "In 12 days" / "In 11 months" -- only from an exact date still ahead. */
function windowCountdown(window){
 var d=parseWindowDate(window);if(!d)return '';
 var now=new Date();var today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
 var days=Math.round((d-today)/86400000);
 if(days<0)return '';
 if(days===0)return 'Out today';
 if(days===1)return 'Tomorrow';
 if(days<=60)return 'In '+days+' days';
 var months=Math.round(days/30.44);
 return months<24?'In '+months+' months':'In '+Math.round(days/365.25)+' years';
}
function isPastWindow(c){
 if(c.migratedTo||/^Released|^Cancelled/.test(c.window||''))return false;
 var d=parseWindowDate(c.window);
 return d?d.getTime()<Date.now():false;
}
/* Shelved: cancelled outright, or explicitly not moving forward -- kept in the corpus for the
   record (per its pedigree note) rather than deleted, but should read as dead, not upcoming. */
function isShelved(c){
 return !c.migratedTo&&/^Cancelled|not moving forward/i.test(c.window||'');
}
/* Out now: reconciled into the corpus (migratedTo), or marked Released and waiting for the next
   Refresh Ledger run to bring it in with real review data. */
function isOutNow(c){return !!c.migratedTo||/^Released/.test(c.window||'');}
/* Who sees a contender. The shared list is everyone's. A personal entry -- the owner's own pick,
   kept outside the shared 50 -- shows only on the owner's account and PK Sample accounts
   (isPaytonSampleProfile), or on any profile that has it on its own watchlist. */
function contenderVisible(c){return !c.personal||c.onWatchlist||isPaytonSampleProfile();}
/* What the header's Contenders tile and the medium buttons count: what this profile can see that
   hasn't come out yet. */
function upcomingContenders(){return contenders.filter(function(c){return contenderVisible(c)&&!isOutNow(c);});}
var CONT_MED_COLOR={Film:'#a78bfa',TV:'#22d3ee',Game:'#fbbf24',Book:'#4ade80'};
var CONT_MED_ICON={Film:'🎬',TV:'📺',Game:'🎮',Book:'📖'};
function contenderCard(c,mine){
 var col=CONT_MED_COLOR[c.medium]||'#94a3b8';
 var antCol=c._antScore>=88?'#fbbf24':c._antScore>=78?'#f0abfc':'#818cf8';
 var reasonLine=(c._antReasons&&c._antReasons.length)?'<div class="text-[10.5px] mt-1.5" style="color:'+antCol+'">\u2605 For you: '+esc(c._antReasons.join(' \u00b7 '))+'</div>':'';
 var countdown=windowCountdown(c.window);
 var watchBtn=isOutNow(c)?'':'<button type="button" class="chip contWatchBtn" data-cid="'+esc(c.id)+'" aria-pressed="'+(c.onWatchlist?'true':'false')+'" style="cursor:pointer;'+(c.onWatchlist?'color:#0B0F19;background:#fb7185;border-color:#fb7185;font-weight:800':'color:#fda4af;border-color:#fb718555')+'" title="'+(c.onWatchlist?'On your watchlist \u2014 tap to take it off':'Add it to your watchlist, at the top of this page')+'">'+(c.onWatchlist?'\u2665 ON MY WATCHLIST':'\u2661 WATCHLIST')+'</button>';
 var status=c.migratedTo?'<button type="button" class="chip contMigratedBtn" data-q="'+esc(c.migratedTo)+'" style="color:#0B0F19;background:#4ade80;border-color:#4ade80;font-weight:800;cursor:pointer" title="Released and reconciled into the scored corpus with real review data \u2014 click to view it in the Global Controller">\u2713 IN LEDGER \u2014 VIEW SCORE</button>'
  :isShelved(c)?'<span class="chip" style="color:#e2e8f0;background:#475569;border-color:#475569;font-weight:800" title="Cancelled or confirmed not moving forward -- kept in the ledger for the record rather than deleted.">\u2715 SHELVED</span>'
  :isPastWindow(c)?'<span class="chip" style="color:#0B0F19;background:#fb923c;border-color:#fb923c;font-weight:800" title="This window has passed but the entry has not been checked or reconciled -- likely due for a status update (see NOTES.md refresh runbook).">\u26a0 WINDOW PASSED \u2014 CHECK STATUS</span>'
  :/^Released/.test(c.window||'')?'<span class="chip" style="color:#0B0F19;background:#86efac;border-color:#86efac;font-weight:800" title="Out now. It joins the scored library at the next refresh, once real review data exists for it.">\u2713 RELEASED</span>':'';
 return '<div class="panel p-4 flex gap-3.5 fade-in contCard'+(isShelved(c)?' opacity-60':'')+'" data-cid="'+esc(c.id)+'"'+(mine?' style="border-color:#fb718544;background:linear-gradient(180deg,rgba(251,113,133,.06),var(--panel) 55%)"':'')+'><div class="shrink-0 flex flex-col items-center gap-2.5">'
  +'<div class="flex flex-col items-center gap-0.5">'+gaugeC(c._antScore,antCol)+'<span class="lbl" style="color:'+antCol+';font-weight:700">For You</span></div>'
  +'<div class="flex flex-col items-center gap-0.5 opacity-60">'+gauge(c.goatProbability)+'<span class="lbl">Editorial</span></div></div>'
  +'<div class="flex-1 min-w-0"><div class="flex items-center gap-2 flex-wrap"><span class="contTitle text-[14px] font-bold text-slate-50 leading-tight">'+esc(c.title)+'</span><span class="chip" style="color:'+col+';border-color:'+col+'44">'+(CONT_MED_ICON[c.medium]||'')+' '+c.medium.toUpperCase()+'</span>'+watchBtn+status+'</div>'
  +'<div class="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 mt-2 text-[11px]">'
  +'<span class="text-slate-500">Lead</span><span class="text-slate-200 min-w-0 truncate" title="'+esc(c.creativeLead)+'">'+esc(c.creativeLead)+'</span>'
  +'<span class="text-slate-500">Where</span><span class="text-slate-300 min-w-0 truncate" title="'+esc(c.platform)+'">'+esc(c.platform)+'</span>'
  +'<span class="text-slate-500">Window</span><span class="text-indigo-300 font-semibold">'+esc(c.window)+(countdown?' <span class="contCountdown" style="color:#fda4af;font-weight:700;white-space:nowrap">\u00b7 '+esc(countdown)+'</span>':'')+'</span>'
  +'</div>'
  +reasonLine
  +'<p class="text-[11px] text-slate-500 mt-1.5 leading-relaxed">'+esc(c.pedigree)+'</p>'
  +(c.verified?'<div class="text-[9.5px] mt-1" style="color:#4ade8090" title="Release status and any review scores were checked against live sources on this date">◉ Spot-checked '+esc(c.verified)+'</div>':'<div class="text-[9.5px] mt-1" style="color:#f8717190" title="Still running on the original editorial estimate -- hasn’t been checked against live sources yet. See NOTES.md for the refresh runbook.">◯ Not yet spot-checked</div>')
  +'</div></div>';
}
/* The Contenders Ledger, in two parts.
   1. Your Watchlist: the titles on this profile's own watchlist that haven't come out yet, soonest
      first, each with a countdown once it has an exact date. Shown only when there is something in
      it -- the owner's account and PK Sample accounts start with the owner's picks; anyone else's
      fills up as they tap ♡. A watchlist title that has come out leaves it for the "Out now" line
      underneath, which links to it in the ledger, where it can be owned, tiered and rated like any
      other work.
   2. The shared list everyone sees, ranked for this person (For You by default), minus whatever is
      already up in Your Watchlist, so nothing shows twice. */
function renderContenders(){
 var cq=(contSearchQ||'').trim().toLowerCase();
 var matches=function(c){return (contMedium==='all'||c.medium===contMedium)&&(!cq||(c.title+' '+c.creativeLead+' '+c.platform).toLowerCase().indexOf(cq)>=0);};
 var visible=contenders.filter(contenderVisible);
 visible.forEach(function(c){var a=anticipationScore(c);c._antScore=a.score;c._antReasons=a.reasons;});
 var mineAll=visible.filter(function(c){return c.onWatchlist&&!isOutNow(c);});
 var outNow=visible.filter(function(c){return c.onWatchlist&&isOutNow(c);});
 var mine=mineAll.filter(matches);
 // Settled (shelved, or past an exact date with no update yet) sinks; the rest soonest first, then
 // the titles with no date at all by how much they suit you.
 var settledMine=function(c){return isShelved(c)||isPastWindow(c)?1:0;};
 mine.sort(function(a,b){return (settledMine(a)-settledMine(b))||(windowSortKey(a.window)-windowSortKey(b.window))||(b._antScore-a._antScore)||a.title.localeCompare(b.title);});
 var pool=visible.filter(function(c){return !c.onWatchlist&&matches(c);});
 // Anything no longer upcoming -- released, shelved, or past an exact date with no status update
 // yet -- sinks below everything that still is, whatever the sort. Dates pass between the quarterly
 // refreshes; this keeps a stale entry from leading a list of what is coming next.
 var settled=function(c){return c.migratedTo||/^Released/.test(c.window||'')||isShelved(c)||isPastWindow(c)?1:0;};
 var bySort=(
  contSort==='foryou'?function(a,b){return (b._antScore-a._antScore)||(b.goatProbability-a.goatProbability)||a.title.localeCompare(b.title);}
  :contSort==='title'?function(a,b){return a.title.localeCompare(b.title);}
  :contSort==='window'?function(a,b){return (windowSortKey(a.window)-windowSortKey(b.window))||a.title.localeCompare(b.title);}
  :function(a,b){return (b.goatProbability-a.goatProbability)||(b._antScore-a._antScore)||a.title.localeCompare(b.title);});
 pool.sort(function(a,b){return (settled(a)-settled(b))||bySort(a,b);});
 var upcoming=upcomingContenders();
 $$('.contMedBtn').forEach(b=>{var med=b.dataset.med;var on=med===contMedium;var mc=CONT_MED_COLOR[med]||'#818cf8';b.style.color=on?mc:'#94a3b8';b.style.borderColor=on?mc+'88':'rgba(148,163,184,.25)';b.style.background=on?mc+'18':'transparent';b.style.fontWeight=on?'700':'400';
  var n=med==='all'?upcoming.length:upcoming.filter(function(c){return c.medium===med;}).length;
  b.textContent=(b.dataset.medLabel||(b.dataset.medLabel=b.textContent))+' ('+n+')';});
 var shown=mine.concat(pool);
 var vc=$('#contVerifiedCount');if(vc){var verifiedN=shown.filter(function(c){return c.verified;}).length;vc.textContent='◉ '+verifiedN+'/'+shown.length+' spot-checked';}
 // 1. Your Watchlist
 var mineEl=$('#contMine');
 if(mineEl){
  if(!mineAll.length&&!outNow.length){mineEl.innerHTML='';mineEl.classList.add('hidden');}
  else{
   var dated=mineAll.filter(function(c){return parseWindowDate(c.window)&&!isPastWindow(c);}).sort(function(a,b){return parseWindowDate(a.window)-parseWindowDate(b.window);});
   var next=dated[0];
   var nextLine=next?'<span class="text-[11px]" style="color:#fda4af">Next up: <strong style="color:#ffe4e6">'+esc(next.title)+'</strong> \u00b7 '+esc(windowCountdown(next.window))+'</span>':'';
   var outLine=outNow.length?'<div class="flex flex-wrap items-center gap-1.5 mt-3 pt-3" style="border-top:1px solid #fb718522"><span class="text-[10px] uppercase tracking-[.14em]" style="color:#86efac">\u2713 Out now</span>'
    +outNow.map(function(c){return c.migratedTo
     ?'<button type="button" class="chip contMigratedBtn" data-q="'+esc(c.migratedTo)+'" style="color:#bbf7d0;border-color:#4ade8066;cursor:pointer" title="Released \u2014 it\u2019s in your ledger now, where you can own, tier and rate it">'+esc(c.title)+' \u2014 in your ledger \u2192</button>'
     :'<span class="chip" style="color:#bbf7d0;border-color:#4ade8044" title="Released \u2014 it joins your ledger at the next Refresh Ledger run, once review data exists">'+esc(c.title)+' \u2014 joins your ledger at the next refresh</span>';}).join('')+'</div>':'';
   var body=mine.length?'<div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-3">'+mine.map(function(c){return contenderCard(c,true);}).join('')+'</div>'
    :(mineAll.length?'<div class="text-[11px] text-slate-500 mt-3">Nothing on your watchlist matches this '+(cq&&contMedium!=='all'?'search and filter':cq?'search':'filter')+'.</div>':'');
   mineEl.innerHTML='<div class="panel p-4 md:p-5" style="border-color:#fb718555;background:linear-gradient(180deg,rgba(251,113,133,.07),var(--panel) 70%)">'
    +'<div class="flex flex-wrap items-baseline justify-between gap-2"><h2 class="text-[13px] font-bold uppercase tracking-[.18em]" style="color:#fda4af">\u2665 Your Watchlist <span class="tabular-nums" style="color:#fb7185">'+mineAll.length+'</span></h2>'+nextLine+'</div>'
    +'<p class="text-[11px] text-slate-500 mt-1">The releases you\u2019re waiting for, soonest first. This list is yours alone. When one comes out it moves into your ledger, ready to own and rate like anything else.</p>'
    +body+outLine+'</div>';
   mineEl.classList.remove('hidden');
  }
 }
 var headEl=$('#contSharedHead');
 if(headEl){
  var sortName={foryou:'ranked For You',prob:'ranked by Editorial odds',title:'A\u2013Z',window:'soonest first'}[contSort]||'';
  headEl.innerHTML=(mineEl&&!mineEl.classList.contains('hidden'))?'<div class="flex items-baseline gap-2 mt-6 mb-3"><h2 class="text-[13px] font-bold uppercase tracking-[.18em] text-slate-200">Everyone\u2019s Contenders</h2><span class="text-[11px] text-slate-500">the shared list, '+sortName+'</span></div>':'';
 }
 // 2. The shared list
 if(!pool.length){$('#contenderGrid').innerHTML='<div class="panel p-6 text-center text-[12px] text-slate-500 col-span-full">No '+(mine.length?'other ':'')+'contenders match'+(cq?' "'+esc(cq)+'"':'')+(contMedium!=='all'?' in '+esc(contMedium):'')+'.'+(cq||contMedium!=='all'?' Try a different medium or search term.':'')+'</div>';return;}
 $('#contenderGrid').innerHTML=pool.map(function(c){return contenderCard(c,false);}).join('');
}

/* ===================== VIEW 7 · PERSONAL GOAT PROFILE ===================== */
// The defaults live in data/goat-profile-sample.js; goatProfile is rewritten per account
 // (declared canon, generated recs), so it works on its own copy and the shared data stays pristine.
 const goatProfile=JSON.parse(JSON.stringify(GOAT_PROFILE_SAMPLE));
if(PROFILE_FROM_STORAGE)goatProfile.declared=PERSONAL_PROFILE.declaredCanon||[];
else PERSONAL_PROFILE.declaredCanon=goatProfile.declared;
/* --- Personal GOAT-match scoring across the whole corpus --- */
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.declaredGoatIds=['m09','m06','m65','t03','t10','g45','m120','b19','b20','b21','b32','b23'];
let GOAT_DECLARED=new Set(PERSONAL_PROFILE.declaredGoatIds||[]);
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.creatorBoost=[['Christopher Nolan',14],['Denis Villeneuve',12],['Peter Jackson',10],['Steven Spielberg',9],['Stanley Kubrick',9],['Alex Garland',8],['Sam Esmail',8],['Jonathan Nolan',8],['David Fincher',7],['Alfonso Cuar\u00f3n',7],['Ridley Scott',7],['Martin Scorsese',7],['John Carpenter',7],['Peter Weir',7],['Sam Mendes',6],['Craig Mazin',6],['Vince Gilligan',6],['Sergio Leone',6],['Ron Howard',6],['Quentin Tarantino',6],['Clint Eastwood',6],['Robert Zemeckis',6],['Frank Darabont',6],['Joel & Ethan Coen',5],['Gus Van Sant',5],['Joseph Kosinski',5],['Bong Joon-ho',5],['Paul Thomas Anderson',5],['Akira Kurosawa',5]];
let GOAT_CREATOR_BOOST=PERSONAL_PROFILE.creatorBoost||[];
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.genreBoost=[['time',6],['sci-fi',5],['epic',4],['space',4],['western',4],['mystery',3],['war',3],['psychological',4],['drama',3],['crime',3],['historical',3]];
let GOAT_GENRE_BOOST=PERSONAL_PROFILE.genreBoost||[];
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.vibeBoost={'Notebook-and-Theories Night':8,'Puzzle-Box Replay':7,'Reference Demo Night':4,'Projector-Worthy Spectacle':4,'Late-Night Cosmic Dread':3,'World-Builder Marathon':3,'Systems Rabbit Hole':3,'Appointment Slow-Burn':2};
let GOAT_VIBE_BOOST=PERSONAL_PROFILE.vibeBoost||{};
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.bookCreatorBoost=[['Tolkien',12],['Dan Simmons',9],['Patrick Rothfuss',9],['Ursula K. Le Guin',8],['Isaac Asimov',7],['Liu Cixin',7],['Carl Sagan',7],['Gene Wolfe',6],['Frank Herbert',6],['Arthur C. Clarke',5],['Neil deGrasse Tyson',5],['Walter Isaacson',5],['Yuval Noah Harari',4],['China Mi\u00e9ville',5],['Jeff VanderMeer',5],['H.P. Lovecraft',5],['Cormac McCarthy',5],['Neal Stephenson',5],['Ted Chiang',5],['Susanna Clarke',5],['Stephen King',8]];
let BOOK_CREATOR_BOOST=PERSONAL_PROFILE.bookCreatorBoost||[];
/* Rebuilt on every recompute by recomputeTasteScores(). GENRE_BOOST_INDEX is GOAT_GENRE_BOOST
   inverted for lookup -- lowercased keyword -> {label, w} -- so a work's own keyword set can be
   walked once instead of testing every boosted keyword against it. AUTO_CREATOR_BOOST holds the
   creator weights derived from the profile, keyed by the exact name they were split out of, and
   is kept separate from the hand-set GOAT_CREATOR_BOOST because that one matches by substring. */
let GENRE_BOOST_INDEX=Object.create(null);
let AUTO_CREATOR_BOOST=Object.create(null);
/* Every genre keyword each work matches, and every creator name it credits, resolved once.

   Both are pure functions of the corpus (a work's genres and creator never change at runtime),
   and both are read on every single scoring pass -- which happens on every tier click, every
   rating, every ownership toggle. Resolving them per pass meant re-walking the taxonomy for each
   boosted keyword on each of ~5,000 works: with the derived taste weights below that is hundreds
   of keywords, not a dozen, and the cost of a click would have grown with the size of both the
   library and the person's own profile. Resolved here instead, once, at load. */
ALL.forEach(x=>{
 x._gkeys=genreMatchKeys(x,(typeof GENRE_TAXONOMY!=='undefined')?GENRE_TAXONOMY:{});
 x._creators=creatorTokens(x);
 // The finer tags under its genres (data/fine-tags.js, built by scripts/build-fine-tags.js from
 // TMDB keywords, OpenLibrary subjects and Wikidata genres): "bank robbery", "boarding school".
 const ft=(typeof FINE_TAGS!=='undefined'&&FINE_TAGS[x.id])||null;
 x.tags=ft?ft.map(i=>FINE_TAG_VOCAB[i]):[];
});
/* Does this work carry `keyword` as a genre, or as something that inherits from it?
   Looked up through data/genre-taxonomy.js rather than searched for as a substring.

   The substring version this replaces (`x.genres.join(' ').toLowerCase().includes(keyword)`) is
   the mechanism behind two of the worst defects this repo has had, and its failure mode is always
   the same: letters that happen to line up. A boost on "time" hit anything containing those four
   letters; one compound tag drew two different boosts because two keywords both appeared inside
   its name; and the reverse error is just as bad -- a plain exact match would stop a Horror boost
   from ever reaching Body Horror or Folk Horror, which is 27 tags in this corpus.

   Matching a declared inheritance list fixes both directions at once, and counts once per boost
   no matter how many of a work's tags inherit from the keyword -- so a work tagged both
   "Cosmic Horror" and "Gothic Horror" collects the Horror boost a single time, not twice. */
function genreMatches(x,keyword){
 const want=String(keyword).toLowerCase();
 const keys=x._gkeys||genreMatchKeys(x,(typeof GENRE_TAXONOMY!=='undefined')?GENRE_TAXONOMY:{});
 return keys.has(want);
}
/* The taste pipeline, in one re-runnable pass.

   Everything below -- the boost-driven match score, then the Gold/Silver/Bronze/owned ladder on
   top of it -- is derived purely from PERSONAL_PROFILE, so it has to be recomputable at any time
   rather than only at boot. It used to run once as a series of top-level statements, which is why
   declaring a favorite or marking something owned reloaded the whole page: a full reload was the
   only way to get these numbers recomputed. Now recomputeProfileDerived() calls it directly and
   the app re-renders in place. Every field it writes is reset at the top of the pass, so running
   it a second time produces exactly the same result as a fresh boot. */
/* ---- The tier ladder ----
   Gold / Silver / Bronze / merely-owned are four strengths of the same statement: "this matches
   me". Each lifts a work's match score toward a floor, and the floors are what separate them.

   Every rung blends the work's own score with its floor using the SAME weight, so the four are
   parallel lines that cannot cross. That is the whole fix here. They used to use different
   weights -- Silver 0.45/0.55, Bronze 0.65/0.35, owned 0.5/0.5 -- which made them lines of
   different slopes, and lines of different slopes intersect. Owned (floor 82) overtook Bronze
   (floor 80) below gm 86.7, so marking something Bronze did nothing at all to anything you own,
   which is most of what a person tiers. The ladder was only a ladder in the comment.

   Ownership sits at the bottom deliberately: you own things you have not decided about yet, so it
   is the weakest of the four signals. Gold is a pin to 100 rather than a blend, applied last.

   A rung only ever raises a score (each is applied with `if (target > gm)`), so being tiered can
   never cost a work anything, and the highest applicable rung wins regardless of evaluation
   order. */
function tierRank(x){return x.goat?3:x.silver?2:x.bronze?1:0;}
const TIER_FLOOR={silver:88,bronze:84,owned:80};
const TIER_OWN_WEIGHT=0.5;
function tierTarget(gm,tier){return Math.round(gm*TIER_OWN_WEIGHT+TIER_FLOOR[tier]*(1-TIER_OWN_WEIGHT));}
/* Silver tier: declared second-tier favorites. Half the pull of a GOAT pick; lifts the floor and reshapes the algorithmic neighborhood. */
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.silverTierIds=['m101','m102','m14','m12','m10','m81','m07','m02','m37','m84','m56','m103','m104','m20','m105','m106','t17','t47','t13','t101','m107','m108','m109','m110','m111','m112','m113','m114','m115','m116','m86','g101','m159'];
/* Bronze tier: a third, lighter-pull tier below Silver -- "really like, worth a nudge" rather than
   a full favorite. Same blend as every other rung, one floor lower (see the tier ladder above). */
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.bronzeTierIds=[];
/* Pinned specialized-index sliders: a UI preference (which of the 17 Advanced sliders also show
   in the always-visible main filter row, alongside Technical Fidelity / GOAT Match / Cosmic Horror),
   not a taste signal -- doesn't affect scoring at all, just which controls are one click away.
   Defaults to 4K Reference + Soundtrack (see DEFAULT_PINNED_IDX below) so a fresh profile already
   shows 5 well-rounded quick filters instead of an empty row. */
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.pinnedIdx=DEFAULT_PINNED_IDX.slice();
/* Owned, but not tiered: the weakest rung of the ladder above -- a real signal, since you bought
   it, but weaker than any deliberate tier because you own things you have not judged yet. */
/* The sample profile's seed ratings -- ported from what used to be bookAffinity's hardcoded 0-100
   scores (see the migration above), divided by 10 so a fresh browser's default data lands in the
   same `ratings` field a real saved profile now uses, at the same one-decimal precision. */
if(!PROFILE_FROM_STORAGE){
 var _SEED_BOOK_SCORES={b19:96,b20:94,b21:95,b18:90,b22:92,b31:86,b26:92,b08:94,b12:90,b34:90,b29:90,b30:88,b33:88,b32:86,b04:86,b02:84,b05:88,b09:84,b10:84,b38:86,b37:88,b39:90,b28:84,b27:86,b47:84,b40:82,b58:90,b153:90,b154:92,b71:92,b53:86,b155:84,b156:84,b64:86,b56:90,b148:88,b74:92,b118:88,b151:86,b152:88,b157:88,b158:88,b159:84,b160:88,b88:86,b96:82,b100:84,b54:90,b52:90,b55:92,b126:88,b129:86,b130:88,b131:88,b132:88,b133:90,b78:90,b77:90,b79:88,b68:84,b70:86,b72:82,b150:86,b149:86,b76:86,b161:82,b162:84,b163:84,b164:84,b165:82,b166:82,b167:88,b93:84,b94:78};
 PERSONAL_PROFILE.ratings=PERSONAL_PROFILE.ratings||{};
 Object.keys(_SEED_BOOK_SCORES).forEach(function(id){PERSONAL_PROFILE.ratings[id]=Math.round(_SEED_BOOK_SCORES[id]/10*10)/10;});
}
/* Declared here, assigned inside recomputeTasteScores below (which runs immediately after) so
   every one of them is re-read from the profile on each recompute rather than frozen at boot. */
let GOAT_SILVER,GOAT_BRONZE,RATINGS;
// Declaring a Gold/Silver/Bronze favorite, typing a rating out of ten and marking something owned
// are the three ways someone tells this app what they like, and until deriveAutoTasteBoosts()
// existed none of them fed back into what got recommended for everything ELSE -- two profiles that
// declared entirely different genres as Gold produced byte-identical "Movies" recommendations.
// buildTasteModel() (app/scoring.js, pure and parameterised) is that derivation, rebuilt: it reads
// all three signals together, learns creator and per-axis affinity as well as genre and vibe, and
// measures each feature against the person's own baseline and the corpus's base rates rather than
// by raw count. See its comment for why every one of those mattered. Whatever it derives is added
// on top of -- never in place of -- a boost the person set by hand with the explicit toggles, so a
// manual adjustment always still means something extra.
function deriveAutoTasteBoosts(declaredIds,silverIds,bronzeIds,ratings){
 const model=buildTasteModel(ALL,{
  ratings:ratings||{},gold:declaredIds,silver:silverIds,bronze:bronzeIds,
  taxonomy:(typeof GENRE_TAXONOMY!=='undefined')?GENRE_TAXONOMY:{}
 });
 // A weight small enough to move a score by less than a tenth of a point is noise in the lists it
 // would otherwise clutter (a card's "why this match" chips, the creator loop below), so it is
 // dropped rather than carried. Creators are additionally capped: the boost list is walked once
 // per work, and an unbounded one would make every recompute scale with the size of the library.
 const genreArr=Object.keys(model.genre).map(k=>[k,model.genre[k]]).filter(e=>Math.abs(e[1])>=0.3);
 const vibeObj={};Object.keys(model.vibe).forEach(k=>{if(Math.abs(model.vibe[k])>=0.3)vibeObj[k]=model.vibe[k];});
 const creatorArr=Object.keys(model.creator).map(k=>[k,model.creator[k]])
  .filter(e=>Math.abs(e[1])>=1)
  .sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,AUTO_CREATOR_LIMIT);
 return {genreArr:genreArr,vibeObj:vibeObj,creatorArr:creatorArr,model:model};
}
const AUTO_CREATOR_LIMIT=200;
/* The saturating ceiling on stacked taste signals. A film matching three boosted genres plus a
   boosted vibe plus a boosted creator used to add all five together with no limit, so a broad,
   well-covered taste profile pushed hundreds of titles into the same clamped ceiling at once,
   collapsing the taper a match score exists to provide. tanh is the same diminishing-returns
   curve as before with one difference that now matters: it saturates in BOTH directions, so a
   work matching several things this person's ratings actively count against settles smoothly
   toward -TASTE_CAP instead of running away exponentially. */
const TASTE_CAP=30,TASTE_SCALE=20;
const NEAR_NAME_MIN_SIM=0.4,NEAR_UNNAMED='your favorites';
const KIND_PLURAL={movie:'Films',tv:'Series',game:'Games',book:'Books'};
let TASTE_MODEL=null;
function recomputeTasteScores(){
 GOAT_DECLARED=new Set(PERSONAL_PROFILE.declaredGoatIds||[]);
 GOAT_CREATOR_BOOST=PERSONAL_PROFILE.creatorBoost||[];
 GOAT_SILVER=new Set(PERSONAL_PROFILE.silverTierIds||[]);
 GOAT_BRONZE=new Set(PERSONAL_PROFILE.bronzeTierIds||[]);
 RATINGS=PERSONAL_PROFILE.ratings||{};
 const auto=deriveAutoTasteBoosts(GOAT_DECLARED,GOAT_SILVER,GOAT_BRONZE,RATINGS);
 TASTE_MODEL=auto.model;
 // Merged by keyword into ONE entry per keyword, not concatenated -- a work's genre keyword set is
 // looked up once per boosted keyword below, so two entries sharing a keyword (the common case:
 // the sample profile's manual genreBoost seeds 'sci-fi','epic','psychological', the same keywords
 // a declared favorite's own genres are likely to produce) would double that work's boost rather
 // than summing it once, the same bug class the genre-taxonomy work already fixed before.
 // Keyed by the lowercased keyword (which is what a work's key set holds) while keeping the first
 // spelling seen as the label, so a hand-set 'Sci-Fi' and a derived 'Sci-Fi' are one entry and the
 // UI still shows the keyword the way it was written rather than a flattened lowercase copy.
 const genreMap=Object.create(null);
 const addGenre=(label,w)=>{
  const k=String(label).toLowerCase();
  const e=genreMap[k]||(genreMap[k]={label:label,w:0});
  e.w+=w;
 };
 auto.genreArr.forEach(([k,w])=>addGenre(k,w));
 // The hand-set boosts go on last so their exact spelling wins the label: PERSONAL_PROFILE's own
 // keywords are what the profile UI and the regression suite name a boost by.
 (PERSONAL_PROFILE.genreBoost||[]).forEach(([k,w])=>{addGenre(k,w);genreMap[String(k).toLowerCase()].label=k;});
 GOAT_GENRE_BOOST=Object.keys(genreMap).map(k=>[genreMap[k].label,genreMap[k].w]);
 GENRE_BOOST_INDEX=genreMap;
 GOAT_VIBE_BOOST=Object.assign({},auto.vibeObj);
 Object.keys(PERSONAL_PROFILE.vibeBoost||{}).forEach(v=>{GOAT_VIBE_BOOST[v]=(GOAT_VIBE_BOOST[v]||0)+PERSONAL_PROFILE.vibeBoost[v];});
 BOOK_CREATOR_BOOST=PERSONAL_PROFILE.bookCreatorBoost||[];
 /* Hand-set creator boosts match by literal substring against the whole `creator` field, which is
    how they have always worked and what a name like "Joel & Ethan Coen" needs. Derived ones are
    exact, because they were split out of that same field by the same rule. Merging the derived
    weight into a hand-set entry of the same name -- rather than letting both fire -- is what stops
    a creator the person both boosted by hand AND clearly loves from collecting the boost twice. */
 const manualByName=Object.create(null);
 GOAT_CREATOR_BOOST=GOAT_CREATOR_BOOST.map(c=>{const e=[c[0],c[1]];manualByName[c[0]]=e;return e;});
 AUTO_CREATOR_BOOST=Object.create(null);
 auto.creatorArr.forEach(([nm,w])=>{
  if(manualByName[nm])manualByName[nm][1]+=w;
  else AUTO_CREATOR_BOOST[nm]=w;
 });
 ALL.forEach(x=>{x.myRating=(typeof RATINGS[x.id]==='number')?RATINGS[x.id]:null;});
 const AX=TASTE_MODEL.axisMul;
 const objRaw=new Array(ALL.length),tasteAdd=new Array(ALL.length);
 // Critics 0.5 / audiences 0.2 unless this person's evidence leans one way (receptionMix()).
 const RX=TASTE_MODEL.receptionMix=receptionMix(ALL,TASTE_MODEL.affinity);
 ALL.forEach((x,i)=>{
 let base=RX.crit*x.crit+RX.aud*x.aud+0.3*x.tech;const br=[];
 // Taste-match signals (creator/author, genre, vibe) are the ones that STACK and so saturate
 // together below; per-work quality signals stay linear and uncapped, because each only fires past
 // a real rubric threshold and flattening them would blur differences RUBRIC.md actually measured.
 let tasteRaw=0,qualityRaw=0;
 GOAT_CREATOR_BOOST.forEach(c=>{if(x.creator.includes(c[0])){tasteRaw+=c[1];br.push(['creator',c[0],Math.round(c[1]*10)/10,'set']);}});
 x._creators.forEach(nm=>{const w=AUTO_CREATOR_BOOST[nm];if(w){tasteRaw+=w;br.push(['creator',nm,Math.round(w*10)/10]);}});
 if(x.kind==='book'){BOOK_CREATOR_BOOST.forEach(c=>{if(x.creator.includes(c[0])){tasteRaw+=c[1];br.push(['author',c[0],Math.round(c[1]*10)/10,'set']);}});}
 // One pass over the work's own genre keywords rather than one pass per boosted keyword: a Set
 // membership test counts each keyword exactly once for this work, same as genreMatches() did,
 // without re-walking the taxonomy 275 times per work on every tier click.
 x._gkeys.forEach(k=>{const e=GENRE_BOOST_INDEX[k];if(e&&e.w){tasteRaw+=e.w;br.push(['genre',e.label,Math.round(e.w*10)/10]);}});
 const vb=GOAT_VIBE_BOOST[x.vibe]||0;if(vb){tasteRaw+=vb;br.push(['vibe',x.vibe,Math.round(vb*10)/10]);}
 // Signed, and read within the work's own medium, so it is the one taste signal that reaches a
 // medium the person has never tiered in -- see step 5 of buildTasteModel (app/scoring.js).
 const tf=toneFit(x,TASTE_MODEL);if(Math.abs(tf)>=0.3){tasteRaw+=tf;br.push(['tone','Tone of your favorites',Math.round(tf*10)/10]);}
 // Closeness to the particular works this person liked (step 6 of buildTasteModel): what tells
 // one comedy from another once the genre and tone boosts, shared by all of them, are equal.
 // A favorite is named only when it is the same medium and genuinely alike (similarity 0.4+:
 // Animal Crossing is named for Stardew Valley at 0.42; It Takes Two for A Link to the Past at 0.38
 // is not). The pull on the score stands either way; only the claim on the card needs the bar.
 const nb=TASTE_MODEL.neighbor.get(x.id);
 if(nb&&Math.abs(nb.fit)>=0.3){
  tasteRaw+=nb.fit;
  const nx=nb.nearSame&&nb.nearSim>=NEAR_NAME_MIN_SIM&&nb.near&&byId.get(nb.near);
  br.push(['near',nx?nx.title:NEAR_UNNAMED,Math.round(nb.fit*10)/10]);
 }
 // Where in time, and in which medium, this person's favorites cluster (eraLearnKeys and
 // kindLearnKeys, app/scoring.js). Shown in the match breakdown; never the headline reason.
 const ed=eraOf(x),ew=ed==null?0:(TASTE_MODEL.era[eraLabel(ed)]||0);
 if(Math.abs(ew)>=0.3){tasteRaw+=ew;br.push(['era',eraLabel(ed),Math.round(ew*10)/10]);}
 // The finer tags under its genres (tagFit, app/scoring.js): what tells a bank-robbery film
 // from a courtroom one when both are Crime.
 const tg=tagFit(x,TASTE_MODEL);
 if(Math.abs(tg.fit)>=0.3){tasteRaw+=tg.fit;br.push(['tags',tg.top.join(', '),Math.round(tg.fit*10)/10]);}
 const mw=TASTE_MODEL.medium[x.kind]||0;
 if(Math.abs(mw)>=0.3){tasteRaw+=mw;br.push(['medium',KIND_PLURAL[x.kind]||x.kind,Math.round(mw*10)/10]);}
 /* The six quality boosts below are each scaled by how much that construct characterises THIS
    person's favorites (TASTE_MODEL.axisMul, 0.4x-1.6x, 1.0x for a profile with no evidence yet).
    They used to be identical for everyone, which meant a third of a work's match score was the
    same number for a horror obsessive and someone who has never finished a horror film -- the
    largest remaining piece of "personal" match that was not personal at all.
    Every one is monotonic in the index it reads and has no upper bound: `x.dread>80&&x.dread<=95`
    once meant the boost climbed to +1.5 at dread 95 and fell off a cliff to zero at 96, so the
    sixteen most dread-soaked works in the corpus were the only ones earning nothing for it. A
    threshold with a ceiling reads like a range check, but a taste signal that reverses at the top
    of its own scale is a bug in any reading. The multiplier cannot reintroduce that: it is a
    single non-negative factor per axis, so it rescales the line without ever bending it.
    `x.warmth>70` etc. is naturally false (not a crash) for a work RUBRIC.md's evidence gate
    flagged rather than scored -- no bonus, not a guessed one. */
 // Which construct a slot holds is the medium's (constructOf, app/scoring.js): a game's `dread`
 // slot earns an Immersion boost, scaled by the immersion axis and named as such, never
 // "Atmospheric dread".
 QUALITY_BOOSTS.forEach(q=>{
  const v=x[q[0]];if(!(v>q[1]))return;
  const c=constructOf(x.kind,q[0]),ci=CONSTRUCT_INFO[c];
  const b=(v-q[1])/q[2]*(AX[c]!=null?AX[c]:1);
  qualityRaw+=b;br.push([ci.type,ci.label,Math.round(b*10)/10]);
 });
 objRaw[i]=base*0.5+qualityRaw*1.2+14;
 tasteAdd[i]=TASTE_CAP*Math.tanh(tasteRaw/TASTE_SCALE)*1.2;
 x.gmBoosts=br;
 });
 /* The objective half is put on one cross-medium scale before the personal half is added, so which
    medium tops a shared list is decided by taste rather than by which aggregator and which rubric
    conventions a medium's numbers came from -- see normalizeObjectiveByKind in app/scoring.js. */
 // ...and then weighted by how much acclaim actually predicts this person's favorites (1 for a blank
 // profile or an acclaimed canon; less for favorites of middling acclaim) -- acclaimWeight().
 TASTE_MODEL.acclaimWeight=acclaimWeight(normalizeObjectiveByKind(ALL,objRaw),TASTE_MODEL.affinity);
 const objNorm=weightAcclaim(normalizeObjectiveByKind(ALL,objRaw),TASTE_MODEL.acclaimWeight);
 const raws=objNorm.map((v,i)=>v+tasteAdd[i]);
 const curve=buildScoreCurve(raws,TASTE_MODEL.evidence);
 ALL.forEach((x,i)=>{
  x.gm=curve(raws[i]);
  // Kept before the rating/tier overrides below flatten it (every Gold becomes 100), so the gm sort
  // can still order tied works by how well they fit this person's taste.
  x.gmAlgo=x.gm;
  // The same curve applied to the boost-free score, so the "base N -> M" line in a card's match
  // breakdown keeps saying something true after calibration: N is what this work would score on
  // reception and craft alone, M is where personal taste actually puts it.
  x.gmBase=curve(objNorm[i]);
  x.gmBoostTotal=Math.round((x.gm-x.gmBase)*10)/10;
  x.goat=false;x.silver=false;x.bronze=false;x.gmOverride=null;x.ownedBoost=false;
 });
 // A personal rating pulls GOAT Match toward the number you actually typed -- a real blend (65%
 // your rating, 35% the algorithmic estimate), not just a floor, so a low rating can pull a score
 // DOWN the way Gold/Silver/Bronze/Owned below only ever pull it up. Runs before those tier floors
 // so a work that's both rated and tiered still gets the tier's floor guarantee on top; runs after
 // the base taste/quality pass so it's blending against this work's own freshly computed estimate,
 // not last run's.
 ALL.forEach(x=>{
  if(typeof x.myRating==='number'){
   var target=Math.round(x.myRating*10);
   x.gm=Math.max(40,Math.min(99,Math.round(x.gm*0.35+target*0.65)));
   x.gmOverride='rated';
  }
 });
 ALL.forEach(x=>{x.silver=GOAT_SILVER.has(x.id);if(x.silver){var sg=tierTarget(x.gm,'silver');if(sg>x.gm){x.gm=sg;x.gmOverride=x.gmOverride||'silver';}}});
 ALL.forEach(x=>{x.bronze=GOAT_BRONZE.has(x.id);if(x.bronze){var bg=tierTarget(x.gm,'bronze');if(bg>x.gm){x.gm=bg;x.gmOverride=x.gmOverride||'bronze';}}});
 ALL.forEach(x=>{if(x.owned&&!x.goat){const target=tierTarget(x.gm,'owned');if(target>x.gm){x.gm=target;x.gmOverride=x.gmOverride||'owned';}x.ownedBoost=true;}});
 GOAT_DECLARED.forEach(id=>{const x=byId.get(id);if(x){x.gm=100;x.goat=true;x.gmOverride='declared';}});
 _derivEpoch++;
}
recomputeTasteScores();
/* What the personal half of every match is built on, in words -- "12 ratings, 5 favorites and 40
   owned titles" -- so a number presented as a match for someone always says how much the app
   actually knows about their taste. `personal` is false when it knows nothing at all: no rating,
   tier, owned title or hand-set boost. Every score is then just critical, audience and
   craft consensus, and nothing may call it a match for anyone's taste. Memoized per scoring pass
   (_derivEpoch), since cards ask for it one at a time. */
let _basisEpoch=-1,_basis=null;
function tasteBasis(){
 if(_basis&&_basisEpoch===_derivEpoch)return _basis;
 let rated=0,fav=0,owned=0;
 ALL.forEach(x=>{
  if(x.myRating!=null)rated++;
  if(x.goat||x.silver||x.bronze)fav++;
  if(x.owned)owned++;
 });
 const P=PERSONAL_PROFILE,nz=a=>(a||[]).filter(e=>e&&e[1]).length;
 const boosts=nz(P.genreBoost)+nz(P.creatorBoost)+nz(P.bookCreatorBoost)+Object.keys(P.vibeBoost||{}).filter(k=>P.vibeBoost[k]).length;
 const count=(n,one,many)=>n+' '+(n===1?one:many);
 const parts=[];
 if(rated)parts.push(count(rated,'rating','ratings'));
 if(fav)parts.push(count(fav,'favorite','favorites'));
 if(owned)parts.push(count(owned,'owned title','owned titles'));
 if(boosts)parts.push(count(boosts,'hand-set boost','hand-set boosts'));
 const text=parts.length>1?parts.slice(0,-1).join(', ')+' and '+parts[parts.length-1]:(parts[0]||'');
 _basis={personal:parts.length>0,rated:rated,fav:fav,owned:owned,boosts:boosts,text:text};
 _basisEpoch=_derivEpoch;
 return _basis;
}
creatorTaste=tasteBasis; // app/creators.js labels its Match column from the same basis
creatorTried=function(x){return !isUntried(x);}; // ...and counts a creator's tried works the same way the app does
// "Match" when the score is personal, "Score" when there is nothing personal behind it yet.
function matchWord(){return tasteBasis().personal?'Match':'Score';}
function matchTitle(it){
 const b=tasteBasis();
 if(it.goat)return 'Match '+it.gm+'/100 — one of your Gold favorites';
 return b.personal
  ?'Your match: '+it.gm+'/100, based on '+b.text
  :'Overall score: '+it.gm+'/100 — critical, audience and craft consensus. Not personalized yet: rate, tier or own a few titles to personalize it';
}
/* ===== Generated recommendations, corpus-backed and people-backed (Phase 4 of the sharing roadmap) =====
   Movies/Books/TV Series/Video Games recommendations below are computed live from the same gm
   score (and its gmBoosts reasons) that PERSONAL_PROFILE drives everywhere else in the app,
   instead of being a fixed hand-picked list -- that's what makes them generalize to any declared
   canon, not just Payton's. (This replaces an older mechanism that nudged specific titles' gm up
   to match a hardcoded rec list; that's no longer needed now that recs are generated FROM gm.)

   Directors get the same treatment via a different route: every name in that curated list also
   directs real corpus entries (checked -- all 10 do), so their score is the average gm of their
   own top films/TV in the ledger. That's genuinely computed, not approximated, so Directors is
   marked generated:true just like the four corpus-backed categories above.

   The other five (Actors, Composers, Cinematographers, Music Artists, YouTube) have no such
   corpus to borrow from -- there's no dataset of actors or composers with their own genre/style
   metadata to rank against. Each hand-picked entry there carries a small `tags` array (genre
   keywords matching the vocabulary genreBoost already uses), and its score comes from how many of
   those tags a loaded profile happens to weight -- real signal, but coarser than a full corpus
   lookup, so these stay flagged `approx:true` and labeled accordingly rather than passed off as
   fully computed. Building an actual creator dataset to close that last gap is still the honest
   next step (see NOTES.md Phase 4). */
const RECS_KIND_BY_CAT={Movies:'movie',Books:'book','TV Series':'tv','Video Games':'game'};
// Whether the current profile is Payton's own account, or a device-local copy that hasn't
// diverged from a "Start from the PK Sample" clone -- the only two cases where the six sample-
// only, hand-curated recommendation categories below (Directors, Actors, Composers,
// Cinematographers, Music Artists, YouTube) still belong on screen. Every other account has no UI
// to declare a favorite in those six categories at all (only Movies/Books/TV Series/Video Games
// are pickable), so showing them there would just be reshowing Payton's own picks, rescored,
// under someone else's name -- not a real recommendation. pkSampleOrigin is set once, at the
// moment the PK Sample is cloned (see the onboarding gate below), and travels with the profile
// through export/import and cloud sync same as any other field.
function isPaytonSampleProfile(){
 if(PERSONAL_PROFILE.pkSampleOrigin)return true;
 if(!PROFILE_FROM_STORAGE)return true;
 var a=(typeof window.__omniAcct==='function')?window.__omniAcct():null;
 return !!(a&&a.handle==='payton');
}
const DECLARED_CAT_ALIASES={Movies:['Movies'],Books:['Books'],'TV Series':['TV Shows','TV Series'],'Video Games':['Video Game','Video Games'],Directors:['Director','Directors'],Actors:['Actors'],Composers:['Composers'],Cinematographers:['Cinematographer','Cinematographers'],'Music Artists':['Artist','Music Artists'],YouTube:['YouTube']};
function computeBasisText(cat){
 const declaredGroup=(PERSONAL_PROFILE.declaredCanon||[]).find(d=>(DECLARED_CAT_ALIASES[cat]||[cat]).includes(d.cat));
 const declaredNames=declaredGroup?declaredGroup.items.map(it=>it.name):[];
 return declaredNames.length
  ?'Projected from your declared '+cat.toLowerCase()+': '+declaredNames.join(', ')+'.'
  :tasteBasis().personal
   ?'No '+cat.toLowerCase()+' declared yet — ranked by your taste, based on '+tasteBasis().text+'.'
   :'No ratings, favorites or owned titles yet — ranked by critical, audience and craft consensus.';
}
function directorCorpusScore(name){
 const works=ALL.filter(x=>(x.kind==='movie'||x.kind==='tv')&&x.creator&&x.creator.includes(name));
 if(!works.length)return null;
 const top=works.slice().sort((a,b)=>b.gm-a.gm).slice(0,3);
 return Math.round(top.reduce((s,x)=>s+x.gm,0)/top.length);
}
/* Genre tag and vibe -> the works carrying it, in corpus order. Built once: genres and vibes never
   change after load, only gm does, and that is read live below. */
var _pairingIx=null;
function pairingIndex(){
 if(_pairingIx)return _pairingIx;
 const genre=new Map(),vibe=new Map(),pos=new Map();
 ALL.forEach((x,i)=>{
  pos.set(x,i);
  new Set(x.genres||[]).forEach(g=>{let a=genre.get(g);if(!a)genre.set(g,a=[]);a.push(x);});
  if(x.vibe){let a=vibe.get(x.vibe);if(!a)vibe.set(x.vibe,a=[]);a.push(x);}
 });
 return (_pairingIx={genre:genre,vibe:vibe,pos:pos});
}
/* Ranks other-medium works by shared genre tags and vibe. Used to score every work in the corpus
   for every card; now it only visits works that share at least one tag or the vibe (the only ones
   the old .filter ever kept) and keeps a running top-n instead of sorting them all. Ties keep the
   old stable-sort order -- corpus position -- so the result is identical. */
function crossMediumPairings(it,n){
 n=n||3;
 const ix=pairingIndex();
 const shared=new Map();
 (it.genres||[]).forEach(g=>{(ix.genre.get(g)||[]).forEach(x=>{if(x.kind!==it.kind&&!isExperienced(x))shared.set(x,(shared.get(x)||0)+1);});});
 if(it.vibe)(ix.vibe.get(it.vibe)||[]).forEach(x=>{if(x.kind!==it.kind&&!isExperienced(x)&&!shared.has(x))shared.set(x,0);});
 const top=[];
 const before=(a,b)=>a.score>b.score||(a.score===b.score&&a.pos<b.pos);
 shared.forEach((cnt,x)=>{
  const vibeMatch=(it.vibe&&x.vibe===it.vibe)?1:0;
  const s={x:x,shared:cnt,vibeMatch:vibeMatch,score:cnt*10+vibeMatch*8+x.gm*0.15,pos:ix.pos.get(x)};
  if(top.length===n&&!before(s,top[n-1]))return;
  let i=top.length;while(i>0&&before(s,top[i-1]))i--;
  top.splice(i,0,s);if(top.length>n)top.pop();
 });
 return top;
}
function crossMediumPairingsHTML(it){
 // The Quick Look already names one cross-over pick; don't list it a second time here.
 const ct=crossThread(it),skip=ct&&ct.it&&ct.it.id;
 const pairs=crossMediumPairings(it,4).filter(p=>p.x.id!==skip).slice(0,3);
 if(!pairs.length)return '';
 return '<section class="cardSec">'
  +'<div class="lbl cardSecLbl" title="Works in other media that share this one\u2019s vibe or genres">\u21c4 Pairs well with</div>'
  +'<div class="flex flex-wrap gap-1.5">'+pairs.map(p=>{
   const x=p.x,k2=KM[x.kind];
   const why=p.vibeMatch&&p.shared?'same vibe · '+p.shared+' shared genre'+(p.shared>1?'s':''):p.vibeMatch?'same vibe':(p.shared+' shared genre'+(p.shared>1?'s':''));
   return '<button type="button" class="chip pairingChip" data-flip-jump="'+x.id+'" style="color:'+k2.c+';border-color:'+k2.c+'44" title="'+esc(why)+'"><span class="font-semibold">'+k2.label+'</span> '+esc(x.title)+' <span class="text-slate-500">· ★'+x.gm+'</span></button>';
  }).join('')+'</div></section>';
}
function personCorpusScore(works){
 if(!works||!works.length)return null;
 // A title can legitimately exist in more than one medium (a book and its film adaptation both
 // named "Dune", say) -- a composer or actor's hand-curated `works` list has no medium tag telling
 // us which one they meant, and guessing wrong would silently feed the wrong work's score into a
 // real recommendation. Safer to treat a same-title match across multiple media as ambiguous and
 // skip it (falling back to the honestly-labeled tagOverlapScore approximation below) than to pick
 // one arbitrarily by array order.
 const matched=works.map(t=>{
  const hits=ALL.filter(x=>x.title.toLowerCase()===String(t).toLowerCase());
  return hits.length===1?hits[0]:null;
 }).filter(Boolean);
 if(!matched.length)return null;
 const top=matched.slice().sort((a,b)=>b.gm-a.gm).slice(0,3);
 return Math.round(top.reduce((s,x)=>s+x.gm,0)/top.length);
}
function tagOverlapScore(tags,vibes){
 const genreBoost=PERSONAL_PROFILE.genreBoost||[];
 const vibeBoost=PERSONAL_PROFILE.vibeBoost||{};
 let base=55;
 (tags||[]).forEach(tag=>{const g=genreBoost.find(gb=>gb[0]===tag);if(g)base+=g[1];});
 (vibes||[]).forEach(v=>{const vb=vibeBoost[v];if(vb)base+=vb*0.6;});
 return Math.max(40,Math.min(99,Math.round(base)));
}
/* The six quality boosts fire for everyone -- they reward what RUBRIC.md measured about the work --
   and are only scaled by taste once the model has evidence (TASTE_MODEL.axis). So "you favor" is
   said only where that evidence points the same way; otherwise the reason is about the work alone.
   A brand-new profile used to be told a film "is as beautiful to look at as your favorites". */
const AXIS_FAVORED=0.15;
// gmBoosts type -> the construct's axis and phrases, from the one table in app/scoring.js.
const WHY_BY_TYPE={};
Object.keys(CONSTRUCT_INFO).forEach(c=>{WHY_BY_TYPE[CONSTRUCT_INFO[c].type]={axis:c,why:CONSTRUCT_INFO[c].why,chip:CONSTRUCT_INFO[c].chip};});
function goatWhy(x){
 const none=()=>tasteBasis().personal
  ?'Scores well on craft and reception, without a direct match to your taste yet.'
  :'Among the most acclaimed on craft and reception \u2014 rate or tier a few titles to make this personal.';
 if(!x.gmBoosts||!x.gmBoosts.length)return none();
 const axis=(TASTE_MODEL&&TASTE_MODEL.axis)||{};
 const phrase=b=>{
  if(b[0]==='creator')return 'is by '+b[1]+', a creator your profile favors';
  if(b[0]==='author')return 'by '+b[1]+', an author your profile favors';
  if(b[0]==='genre')return 'matches your weighted “'+b[1]+'” genre';
  if(b[0]==='vibe')return 'fits your “'+b[1]+'” vibe';
  if(b[0]==='tone')return 'has the tone of your favorites';
  if(b[0]==='tags')return 'shares '+b[1].split(', ').slice(0,2).map(t=>'“'+t+'”').join(' and ')+' with your favorites';
  if(b[0]==='near')return b[1]===NEAR_UNNAMED?'is close to what you love most':'is a lot like '+b[1];
  const p=WHY_BY_TYPE[b[0]];
  if(p)return (axis[p.axis]||0)>=AXIS_FAVORED?p.why[0]:p.why[1];
  return b[1];
 };
 // Only reasons that actually argue FOR the work. A derived genre weight can be negative (a genre
 // this person's own ratings count against), and reading one of those back as "why this is
 // recommended" would be the opposite of true; the sort alone would have surfaced exactly those
 // whenever nothing positive fired.
 // Era and medium are context, not a reason anyone wants to hear ("is a film") -- they stay in the
 // card's breakdown and out of the one-line why.
 const top=x.gmBoosts.filter(b=>b[2]>0&&b[0]!=='era'&&b[0]!=='medium').sort((a,b)=>b[2]-a[2]).slice(0,2);
 if(!top.length)return none();
 const text=top.map(phrase).join(' and ')+'.';
 return text.charAt(0).toUpperCase()+text.slice(1);
}
function buildGeneratedRec(cat){
 const kind=RECS_KIND_BY_CAT[cat];
 /* Nothing you have already declared is a recommendation. Owned and Gold were excluded from the
    start; Silver and Bronze were not, which is backwards -- tiering a work pulls its gm UP toward
    the rung's floor, so a Silver pick you do not happen to own is *more* likely to be handed back
    to you as a discovery than an untiered work of the same quality. Payton's Silver list is almost
    entirely also-owned so this never showed locally, but the app has to work for someone who tiers
    without owning, which is most people. */
 // A straight top-10-by-gm slice can collect almost entirely into one creator once the taste
 // boost is strong enough (declaring several Kubrick films Gold, say, pulls every other Kubrick
 // film's gm up via the shared-creator boost too) -- ten recommendations from one director is a
 // working pipeline and a useless answer. Capped greedily: take the highest-gm picks up to 3 per
 // creator first, then backfill any remaining slots from whoever's left, still gm-ordered, so a
 // cap that can't be satisfied (fewer than 4 creators exist in the whole eligible pool) still
 // returns the best 10 available rather than refusing to fill the list.
 // A rating is the one signal that can only be given AFTER finishing something, so a rated work
 // is by definition not a discovery either -- and the rating blend pulls its score toward what you
 // typed, which for anything you loved is straight into the top of this very list. Payton's seed
 // ratings are all books, so before this the Books column spent its first several slots handing
 // back novels he had already read and scored.
 // Same goes for anything marked watched/read/played: finished is finished, rated or not.
 // Ordered exactly as the GOAT Match sort orders the Controller (SORTS.gm), ties included. Match is a
 // whole number, so at the cut several titles often tie; sorted by gm alone they fell back to corpus
 // order -- the order titles were added to the file -- and the lists disagreed with the sort.
 const ranked=ALL.filter(isUntried).filter(x=>x.kind===kind).sort(SORTS.gm);
 // The same failure one level up: three Lord of the Rings films, or Planet Earth and Planet Earth
 // II, spend a third of the list on one decision. One entry per franchise in the first pass, and for
 // a curated series (whose order is known) that entry is where you would actually start -- the
 // earliest one you have not been through yet that is still a comparable match (within
 // FRANCHISE_ENTRY_DROP points of the best), rather than recommending The Return of the King to someone who
 // has not seen The Fellowship of the Ring.
 const PER_CREATOR_CAP=3,FRANCHISE_ENTRY_DROP=6;
 const groups=new Map();
 ranked.forEach(x=>{const f=recFranchise(x);if(f){let g=groups.get(f.key);if(!g)groups.set(f.key,g=[]);g.push(x);}});
 const creatorCount={},franchiseUsed=new Set(),pickedIds=new Set();
 const picked=[],leftover=[];
 ranked.forEach(x=>{
  if(pickedIds.has(x.id))return;
  const f=recFranchise(x);
  let pick=x;
  if(f){
   if(franchiseUsed.has(f.key)){leftover.push(x);return;}
   if(f.ord!=null){
    const entry=groups.get(f.key).filter(y=>recFranchise(y).ord!=null&&y.gm>=x.gm-FRANCHISE_ENTRY_DROP&&!pickedIds.has(y.id))
     .sort((a,b)=>recFranchise(a).ord-recFranchise(b).ord)[0];
    if(entry)pick=entry;
   }
  }
  const c=pick.creator||'';
  if((creatorCount[c]||0)>=PER_CREATOR_CAP){leftover.push(x);return;}
  creatorCount[c]=(creatorCount[c]||0)+1;
  if(f)franchiseUsed.add(f.key);
  pickedIds.add(pick.id);picked.push(pick);
  if(pick!==x)leftover.push(x);
 });
 // Cut to ten first, then order what made it by score: an entry point carries its franchise's
 // slot, so sorting it before the cut could push the franchise off the list altogether.
 const items=picked.concat(leftover.filter(x=>!pickedIds.has(x.id))).slice(0,10).sort(SORTS.gm)
  .map(x=>({id:x.id,n:x.title,s:x.gm,k:x.kind,q:x.title,why:goatWhy(x)}));
 return {cat:cat,basis:computeBasisText(cat),items:items,generated:true};
}
/* Which franchise a work belongs to, for the one-per-franchise rule above: the curated SERIES_DEFS
   (with the work's place in the series) first, else the same title-root clustering the Collection
   view uses (no known order, so it only caps). SERIES_BY_TITLE is defined further down, and the
   first build of the recs waits for it (see the rebuildGeneratedRecs() call after SERIES_BY_TITLE).
   The try/catch stays as a guard: called before that point, a lookup falls back to title roots
   and is not cached, rather than throwing out of whatever asked. */
function recFranchise(x){
 if(x._franchise!==undefined)return x._franchise;
 let series=null,ready=true;
 try{series=SERIES_BY_TITLE.get(x.kind+'|'+x.title)||null;}catch(e){ready=false;}
 let f=null;
 if(series){
  const def=SERIES_DEFS.find(d=>d.name===series&&d.kind===x.kind);
  f={key:x.kind+'|S|'+series,ord:def?def.members.indexOf(x.title):null};
 }else{
  const r=seriesTitleRoot(x.title);
  if(r.length>=4)f={key:x.kind+'|'+r,ord:null};
 }
 if(ready)x._franchise=f;
 return f;
}
/* Recommendations are a function of the match scores above (they are the top-scoring things you
   have NOT owned, tiered, rated or finished), so they are rebuilt whenever those scores are --
   and whenever something is marked completed (afterWatchStateChange). Replacing each
   category in place rather than appending keeps this safe to call repeatedly. */
function rebuildGeneratedRecs(){
 Object.keys(RECS_KIND_BY_CAT).forEach(cat=>{
  const idx=goatProfile.recs.findIndex(c=>c.cat===cat);
  const rec=buildGeneratedRec(cat);
  if(idx>=0)goatProfile.recs[idx]=rec;else goatProfile.recs.push(rec);
 });
 goatProfile.recs.forEach(c=>{if(c.generated)return;c.basis=computeBasisText(c.cat);});
}
// No rebuildGeneratedRecs() here. There used to be one, and it ran before SERIES_BY_TITLE existed:
// recFranchise() threw and caught a ReferenceError for every work it looked at (~100ms of boot),
// and the whole result was thrown away by the rebuild right after SERIES_BY_TITLE, the first point
// the recs can be built correctly. Nothing reads the generated categories before then -- this
// forEach skips them, and the GOAT tab is not drawn until the end of boot.
goatProfile.recs.forEach(c=>{
 if(c.generated)return;
 c.basis=computeBasisText(c.cat);
 if(c.cat==='Directors'){
  c.items=c.items.map(it=>{const hit=directorCorpusScore(it.n);return Object.assign({},it,{s:hit!==null?hit:tagOverlapScore(it.tags)});});
  c.items.sort((a,b)=>b.s-a.s);
  c.generated=true;
 }else{
  c.items=c.items.map(it=>{const hit=personCorpusScore(it.works);return Object.assign({},it,{s:hit!==null?hit:tagOverlapScore(it.tags,it.vibes),linked:hit!==null});});
  c.items.sort((a,b)=>b.s-a.s);
  c.approx=true;
  c.partiallyLinked=c.items.some(it=>it.linked);
 }
});
/* Re-derives everything the app computes FROM the profile: ownership and editions, the match
   score and its Gold/Silver/Bronze/owned ladder, and the generated recommendations that sit on
   top of them. This is the whole reason a tier/own click no longer reloads the page -- see
   mutateProfile below. Nothing outside the profile is touched, so the corpus indices computed
   further down (Cosmic Horror, Soundtrack, ratings, genre families) stay valid across calls. */
function recomputeProfileDerived(){
 applyContenderWatchlist();
 applyOwnershipFromProfile();
 recomputeTasteScores();
 rebuildGeneratedRecs();
}
/* --- Cosmic Horror Index: declared canon locked at 100, eldritch canon hand-scored, remainder algorithmic --- */
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.cosmicHorrorDeclaredIds=['m02','m37','m39','m20','g101'];
const CH_DECLARED=PERSONAL_PROFILE.cosmicHorrorDeclaredIds||[];
if(!PROFILE_FROM_STORAGE)PERSONAL_PROFILE.cosmicHorrorCanon={m02:100,m37:100,m39:100,m20:100,g101:100,g02:98,m26:96,m40:93,g19:92,g24:92,m30:92,g22:91,m28:90,t02:90,g20:90,g41:90,m95:88,m76:88,t59:88,g12:88,g39:88,g23:88,m90:87,m96:86,t14:86,t65:86,g27:86,g40:86,m34:85,t72:85,m69:84,m19:84,t01:84,t71:84,g13:84,g26:84,m83:82,t51:82,t76:82,g25:82,m24:80,t98:80,m92:78,t87:78,t25:78,g45:78,g28:78,m81:76,t63:76,m72:74,t24:74};
const CH_CANON=PERSONAL_PROFILE.cosmicHorrorCanon||{};
ALL.forEach(x=>{
 const gsx=x.genres.join(' ').toLowerCase();
 let c=0.3*x.dread+0.25*x.myst;
 const horrorish=/horror|supernatural|gothic|giallo|slasher/.test(gsx);
 if(gsx.includes('cosmic'))c+=30;
 if(horrorish)c+=8;
 if(/supernatural|gothic|folk/.test(gsx))c+=6;
 if(x.vibe==='Late-Night Cosmic Dread')c+=22;
 else if(x.vibe==='Midnight Ritual'||x.vibe==='Headphones-Only Descent')c+=8;
 else if(x.vibe==='Single-Sitting Descent')c+=4;
 if(gsx.includes('sci-fi'))c+=4;
 if(!horrorish&&!gsx.includes('cosmic')&&x.vibe!=='Late-Night Cosmic Dread')c*=0.75;
 x.ch=Math.max(5,Math.min(95,Math.round(c)));
 x.chFlag=false;
});
Object.keys(CH_CANON).forEach(id=>{const x=byId.get(id);if(x)x.ch=CH_CANON[id];});
CH_DECLARED.forEach(id=>{const x=byId.get(id);if(x)x.chFlag=true;});

/* ===================== EXPANDED COMPUTED INDICES ===================== */
const SND_BOOST={'m06':6,'m13':6,'m16':6,'m15':5,'m09':5,'m67':6,'m49':5,'m87':4,'m44':3,'m103':5,'m106':6,'m105':3,'g70':6,'g93':8,'g94':4,'g10':4,'g11':4,'g02':4,'t13':4,'t67':5};
ALL.forEach(x=>{
 let snd;
 if(x.kind==='game'){snd=Math.round(0.55*x.tech+0.25*x.crit+0.20*x.aud);}
 else{const a=(x.fid.find(f=>/audio/i.test(f[0]))||[0,x.tech])[1];snd=Math.round(0.7*a+0.2*x.crit+0.1*x.aud);}
 snd+=(SND_BOOST[x.id]||0);x.snd=Math.max(0,Math.min(100,snd));
 if(x.kind==='game'){x.ref=Math.round(0.7*x.tech+0.3*x.crit);}
 else{x.ref=Math.round(0.55*x.fid[0][1]+0.30*x.fid[1][1]+0.15*x.fid[2][1]);}
 x.ref=Math.max(0,Math.min(100,x.ref));
});
const EMO={'m06':95,'m65':86,'m75':92,'m89':96,'m29':94,'m48':90,'m82':95,'m24':88,'m99':70,'m100':74,'m101':96,'m104':95,'m105':90,'m102':82,'m70':84,'m50':82,'m51':80,'m62':92,'m59':82,'m83':86,'m97':76,
 't04':95,'t44':70,'t19':80,'t47':92,'t13':90,'t36':92,'t45':84,'t101':90,'t94':92,'t48':84,'t35':86,'t60':74,'t24':82,'t78':84,'t73':86,'t97':78,
 'g65':95,'g66':94,'g10':88,'g11':86,'g44':86,'g70':90,'g69':92,'g76':94,'g42':88,'g59':86,'g98':90,'g13':92,'g14':88,'g52':84,'g45':82,'g94':80,'g75':84,'g20':82,'g71':86,'m107':95,'m110':94,'m113':88,'m114':70,'m108':78,'m109':74,'m112':72,'m111':70,'m115':72};
ALL.forEach(x=>{
 let e=EMO[x.id];
 if(e==null){const dramatic=/drama|tragedy|war|romance|family/i.test(x.genres.join(' '));e=Math.round(0.45*x.crit+0.25*x.aud+(dramatic?18:0)+(x.dread>85?6:0));e=Math.max(20,Math.min(82,e));}
 x.emo=e;
 const epic=/epic|adventure|space|fantasy|sci-fi|war|mythology|open world/i.test(x.genres.join(' '));
 x.awe=Math.max(0,Math.min(100,Math.round(0.45*x.tech+0.2*x.crit+(epic?16:0)+(['Projector-Worthy Spectacle','Reference Demo Night','Couch Showcase Demo','World-Builder Marathon','Visual Showcase'].includes(x.vibe)?14:0))));
 const cozy=/comedy|adventure|fantasy|romance|kitchen|3d platformer|dramedy/i.test(x.genres.join(' '));
 x.cozy=Math.max(0,Math.min(100,Math.round((100-x.dread)*0.5+x.aud*0.35+(cozy?16:0)-(x.myst>88?8:0))));
});
const GENRE_FAMILIES=[
 ['Sci-Fi',/sci-?fi|cyberpunk|space|dystopia|apocalyp|alt-history|time (loop|travel)|philosophical sci|feminist sf|military sf|hard sf/i],
 ['Horror',/horror|slasher|giallo|gothic|cosmic|body horror|folk horror|found footage|supernatural|vampire|ghost story|possession|haunted/i],
 ['Documentary',/documentary|mockumentary|reality/i],
 ['Drama',/(^|\b)drama|tragedy|family|medical|kitchen|coming.of.age|slice of life|domestic|social commentary/i],
 ['Thriller',/thriller|espionage|spy|conspiracy|techno-|revenge|disaster/i],
 ['Mystery / Detective',/mystery|detective|deduction|noir|procedural|fmv|point-and-click|visual novel/i],
 ['Crime',/crime|heist|institutional|legal/i],
 ['Psychological',/psychological|surreal|metafiction|postmodern|new weird|experimental|arthouse|minimalist|\bmeta\b/i],
 ['Action / Adventure',/action|adventure|shooter|fps|battle royale|run-and-gun|boss rush|rail|stealth|hack|fighting|beat .em up|soulslike|first-person|top-down|team-based|multiplayer|\bparty\b|collectathon|\bvr\b/i],
 ['Epic / Historical',/epic|historical|period|mythology/i],
 ['Fantasy',/fantasy|dark fantasy|magical realism|magical girl/i],
 ['Western',/western/i],
 ['Comedy / Satire',/comedy|satire|dramedy|black comedy|sitcom|farce/i],
 ['Anime / Animated',/anime|animat|mecha/i],
 ['RPG',/\brpg\b|crpg|jrpg|roguelike rpg|mmorpg/i],
 ['Open World / Survival',/open world|survival|sandbox|exploration|automation|city builder|\bbuilder\b|simulation|\bsim\b|walking sim|farming|life sim|anthology/i],
 ['Puzzle / Systems',/puzzle|logic|deckbuilder|deck-build|tactics|tactical|metroidvania|immersive sim|deduction|synesthesia|roguelike|roguelite/i],
 ['Romance',/romance/i],
 ['Superhero',/superhero/i],
 ['War',/\bwar\b|anti-war|military/i],
 ['Physics & Cosmology',/physics|cosmology|astro/i],
 ['Philosophy & Ideas',/philosophy|philosophical|futurism|stoic|metaphysical|religious|political|revolution/i],
 ['Science & Nature',/\bscience\b|mathematics|engineering|technology|anthropology|psychology|sociology|journalism|biology|economics|nature|linguistics|\bdesign\b|\bart\b|business|travel|cooking/i],
 ['Biography & History',/biography|biopic|history|memoir|historical/i],
 ['Literary & Poetry',/literary|poetry|graphic novel|fiction|essay|short stor|verse novel|narrative|\bsilent\b|nostalgia|\bindie\b|\bstrand\b/i],
 ['Platformer',/platformer|3d platformer|2d platformer/i],
 ['Strategy & Tactics',/strategy|4x|rts|turn-based|grand strategy|tactical|\bmoba\b/i],
 ['Sports & Music',/sport|racing|music|rhythm|\bband\b/i]
];
/* Family membership by lookup, not by running 28 regexes over a joined genre string.
   That string search is the last substring surface in the scoring path, and it is the one that
   filed A Storm of Swords and A Clash of Kings under Biography, because a compound label matched
   a history pattern. Which families a tag belongs to is a curation decision, so data/genre-
   taxonomy.js states it per tag; a tag in two families says so, and no work can be swept into a
   third by an accident of spelling. GENRE_FAMILIES is kept as the ordered family list that drives
   the lens UI. */
ALL.forEach(x=>{
 const fams={};
 (x.genres||[]).forEach(function(tag){
  ((typeof GENRE_FAMILY_OF!=='undefined'&&GENRE_FAMILY_OF[tag])||[]).forEach(function(f){fams[f]=1;});
 });
 x.fam=GENRE_FAMILIES.map(f=>f[0]).filter(f=>fams[f]);
});
const GENRE_COUNTS={};GENRE_FAMILIES.forEach(f=>{GENRE_COUNTS[f[0]]=ALL.filter(x=>x.fam.includes(f[0])).length;});
/* True Story is offered beside the genre families in the genre filter, but it is not one: a true
   story is also a war film or a sports drama or a memoir, so it is a flag of its own from
   data/true-stories.js (see scripts/build-true-stories.js for what counts and on whose word).
   Nothing in scoring reads it. In the filter it narrows rather than widens: included families are
   alternatives ("War or Western"), but True Story is a requirement on top of them ("true stories,
   War or Western"), which is what picking it beside a family means. */
const TRUE_STORY_CHIP='True Story';
ALL.forEach(x=>{x.trueStory=(typeof TRUE_STORY!=='undefined'&&TRUE_STORY[x.id])||null;});
const TRUE_STORY_COUNT=ALL.filter(x=>x.trueStory).length;
/* English sits in the genre row too, and like True Story it is not a genre: it is the language a
   work was first made in, from data/languages.js (scripts/build-languages.js says on whose word).
   Its chip runs the same three clicks as every genre chip, which here read as English originals ->
   everything first made in another language -> off. Games carry no language, since no source
   states the one a game was written in, and nor does a work its sources could not settle; while
   the chip is on, in either direction, those works drop out rather than land on the wrong side of
   it. Like True Story it narrows on top of the families picked: English plus Horror and Western is
   English-language horror or westerns. */
const ENGLISH_CHIP='English';
ALL.forEach(x=>{x.lang=(typeof ORIGINAL_LANGUAGE!=='undefined'&&ORIGINAL_LANGUAGE[x.id])||null;});
const ENGLISH_COUNT=ALL.filter(x=>x.lang==='en').length;
function languageName(code){return (typeof LANGUAGE_NAMES!=='undefined'&&LANGUAGE_NAMES[code])||code;}
// Which part of the genre facet a chip belongs to: the families, True Story, or the language.
function genreChipFacet(g){return g===TRUE_STORY_CHIP?'ts':g===ENGLISH_CHIP?'lang':'fam';}
function genreFacetHas(it,g){const f=genreChipFacet(g);return f==='ts'?!!it.trueStory:f==='lang'?it.lang==='en':it.fam.includes(g);}
function languageChipOn(){return state.genres.includes(ENGLISH_CHIP)||state.genresExclude.includes(ENGLISH_CHIP);}
// The genre facet on its own: the families picked (any of them), True Story if picked, English if
// picked, and none of the excluded. `skip` leaves out one part -- the families ('fam'), True Story
// ('ts') or the language ('lang') -- so each kind of chip can count against the others' selection.
function genreFacetPasses(it,skip){
 const fams=state.genres.filter(g=>genreChipFacet(g)==='fam');
 if(skip!=='fam'&&fams.length&&!fams.some(g=>it.fam.includes(g)))return false;
 if(skip!=='ts'&&state.genres.includes(TRUE_STORY_CHIP)&&!it.trueStory)return false;
 if(skip!=='lang'&&languageChipOn()&&!it.lang)return false;
 if(skip!=='lang'&&state.genres.includes(ENGLISH_CHIP)&&it.lang!=='en')return false;
 return !state.genresExclude.some(g=>genreChipFacet(g)!==skip&&genreFacetHas(it,g));
}

/* ===================== DEEP INDEX BATTERY ===================== */
// PERF/ICON/SCARY/REAL/REALITY/SHOCK/SCI/FUNNY/HIST/VIBEIDX/lerpScore live in app/scoring.js
// (pure, closure-independent) now, loaded before this file.
ALL.forEach(x=>{
 const g=x.genres.join(' ').toLowerCase();
 x.perf=lerpScore(x,PERF,it=>Math.round(0.62*it.crit+0.18*it.aud+(/(drama|psychological|biopic|tragedy)/.test(g)?10:0)+(it.kind==='movie'?4:it.kind==='tv'?3:-6)),35,90);
 x.icon=lerpScore(x,ICON,it=>Math.round(0.4*it.crit+0.3*it.aud+(2025-it.year>20?10:0)+(it.crit>=90?6:0)),30,88);
 x.scary=lerpScore(x,SCARY,it=>{const h=/horror|slasher|gothic|cosmic|giallo|body horror|supernatural/.test(g);return Math.round((h?0.55:0.2)*it.dread+(h?20:0)+(it.vibe==='Late-Night Cosmic Dread'?12:0)+(it.vibe==='Midnight Ritual'?8:0));},5,90);
 x.real=lerpScore(x,REAL,it=>{const r=/(historical|biopic|war|crime drama|procedural|disaster|institutional)/.test(g);const f=/(fantasy|sci-fi|superhero|anime|mythology|cyberpunk|space)/.test(g);return Math.round(55+(r?22:0)-(f?28:0)+(it.crit-80)*0.4);},10,90);
 x.reality=lerpScore(x,REALITY,it=>Math.round(0.6*it.myst+(/(surreal|metafiction|time|psychological|cosmic)/.test(g)?14:0)+(it.vibe==='Puzzle-Box Replay'?10:0)),10,90);
 x.shock=lerpScore(x,SHOCK,it=>Math.round(0.4*it.dread+0.25*it.myst+(/(thriller|horror|crime|revenge)/.test(g)?10:0)),10,86);
 x.sci=lerpScore(x,SCI,it=>{const sf=/sci-fi|space|cyberpunk|philosophical/.test(g);return Math.round((sf?0.5:0.15)*it.myst+(sf?28:0)+(it.crit-80)*0.2);},5,86);
 x.funny=lerpScore(x,FUNNY,it=>{const c=/comedy|satire|dramedy|black comedy/.test(g);return Math.round((c?42:8)+(c?it.aud*0.4:it.aud*0.1));},5,82);
 x.hist=lerpScore(x,HIST,it=>{const h=/historical|biopic|war|period/.test(g);return h?Math.round(60+(it.crit-80)*0.4):Math.max(5,Math.round(it.myst*0.15));},5,80);
 x.vibe2=lerpScore(x,VIBEIDX,it=>Math.round(0.4*it.tech+0.3*it.aud+(it.vibe&&/cosmic|midnight|ritual|neon|noir/i.test(it.vibe)?10:0)),30,90);
 // Rewatchability: low-friction comfort favorites people actually return to -- weighted toward
 // audience love, cozy/comfort tone and humor, and pulled down by heavy ontological complexity or
 // dread (the kind of thing that demands full attention each time, the opposite of a rewatch).
 // No hand-curated override table like the indices above; this one's heuristic-only for now.
 x.rewatch=Math.max(0,Math.min(100,Math.round(0.30*x.aud+0.24*x.cozy+0.20*x.funny-0.14*x.myst-0.08*x.dread+18)));
});
// certify()/RATING_ORDER live in app/scoring.js (pure, closure-independent) now.
ALL.forEach(x=>{x.rating=certify(x);});
const RATING_COUNTS={};ALL.forEach(x=>{RATING_COUNTS[x.rating]=(RATING_COUNTS[x.rating]||0)+1;});
function renderTasteDNA(){
 const canon=ALL.filter(x=>x.goat||x.silver||x.owned);
 if(!canon.length){
  $('#tasteDNA').innerHTML='<div class="text-center text-slate-500 text-[11px] py-4">No taste signature yet — tier something Gold/Silver or mark it owned, and your dimensions will appear here.</div>';
  return;
 }
 const dims=[['Performances','perf','#fda4af'],['Emotional','emo','#f0abfc'],['Reality-Altering','reality','#c4b5fd'],['Vibe / Atmosphere','vibe2','#e879f9'],['Scientific','sci','#67e8f9'],['Iconicness','icon','#fcd34d'],['Soundtrack','snd','#7dd3fc'],['Awe / Spectacle','awe','#fbbf24'],['Complexity','myst','#34d399'],['Realism','real','#86efac']];
 const avg=(arr,k)=>Math.round(arr.reduce((s,x)=>s+x[k],0)/arr.length);
 $('#tasteDNA').innerHTML=dims.map(d=>{const you=avg(canon,d[1]),all=avg(ALL,d[1]),diff=you-all;
  return '<div class="flex items-center gap-3"><span class="text-[11px] text-slate-300 w-32 shrink-0">'+d[0]+'</span>'
   +'<div class="flex-1 bar" style="height:7px"><i style="width:'+you+'%;background:'+d[2]+'"></i></div>'
   +'<span class="text-[11px] tabular-nums w-8 text-right" style="color:'+d[2]+'">'+you+'</span>'
   +'<span class="text-[10px] tabular-nums w-16 text-right '+(diff>=0?'text-emerald-400':'text-slate-500')+'">'+(diff>=0?'+':'')+diff+' vs avg</span></div>';}).join('');
}
// The 4 corpus-backed declared categories are rendered live from the actual Gold/Silver/Bronze
// tier data (GOAT_DECLARED/GOAT_SILVER/GOAT_BRONZE), not from the static declaredCanon list --
// declaredCanon only ever tracked Gold (built by the GOAT Picker's finalize step), so anything
// tiered Silver or Bronze from a card's compact row or the GOAT Profile search was previously
// invisible on this page entirely. Non-corpus hand-curated categories (Director, Actors, etc.)
// have no tier concept, so they keep the original flat "declared" rendering.
//
// Both halves of the tab (declared canon and recommendations) draw their categories in this one
// order, the same for every account: the four media anyone can tier first -- Movies, TV Shows,
// Books, Video Games -- then, in a separately labelled area, the people-and-creator categories
// only the PK Sample carries: the film crafts together, Composers beside Music Artists, YouTube
// last. Names are the recommendation spellings; the declared canon's ('TV Shows', 'Video Game',
// 'Director', 'Artist'...) resolve through DECLARED_CAT_ALIASES. Anything unlisted goes last.
var GOAT_CAT_ORDER=['Movies','TV Series','Books','Video Games','Directors','Actors','Cinematographers','Composers','Music Artists','YouTube'];
var GOAT_CAT_ICON={Movies:'\u{1F3AC}','TV Series':'\u{1F4FA}',Books:'\u{1F4DA}','Video Games':'\u{1F3AE}'};
function goatCatCanon(cat){
 return GOAT_CAT_ORDER.find(function(c){return c===cat||(DECLARED_CAT_ALIASES[c]||[]).indexOf(cat)>=0;})||null;
}
function goatCatLabel(cat){var c=goatCatCanon(cat);return c==='TV Series'?'TV Shows':(c||cat);}
function isCoreGoatCat(cat){return Object.prototype.hasOwnProperty.call(RECS_KIND_BY_CAT,goatCatCanon(cat)||'');}
function inGoatCatOrder(list,catOf){
 var rank=function(x){var c=goatCatCanon(catOf(x));return c?GOAT_CAT_ORDER.indexOf(c):GOAT_CAT_ORDER.length;};
 return list.slice().sort(function(a,b){return rank(a)-rank(b);});
}
// A core category's header: its icon and name in the medium's own color, so each box reads as
// "my movies" / "my books" at a glance.
function goatCoreHeadHTML(cat,right){
 var c=goatCatCanon(cat),col=KM[RECS_KIND_BY_CAT[c]].c;
 return '<h3 class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] font-bold uppercase tracking-[.14em]" style="color:'+col+'"><span class="text-[15px] leading-none" aria-hidden="true">'+GOAT_CAT_ICON[c]+'</span>'+esc(goatCatLabel(cat))+(right||'')+'</h3>';
}
// The PK Sample's extra categories, set apart below the four so it is plain they come with the
// sample rather than being something every account has.
function goatExtrasHTML(note,inner,gridCls,topCls){
 return '<div class="goatExtras '+topCls+' rounded-xl border border-dashed p-3 sm:p-4" style="border-color:#fbbf2440;background:rgba(251,191,36,.025)">'
  +'<div class="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3"><span class="text-[11px] font-bold uppercase tracking-[.16em]" style="color:#fde68a">✦ PK Sample Extras</span><span class="text-[10.5px] text-slate-500">'+note+'</span></div>'
  +'<div class="grid grid-cols-1 '+gridCls+' gap-3">'+inner+'</div></div>';
}
var TIER_STYLE={gold:['\u{1F947}','Gold','#fbbf24'],silver:['\u{1F948}','Silver','#cbd5e1'],bronze:['\u{1F949}','Bronze','#cd7f32']};
// Each tier group is ALSO a drop zone (data-tier/data-kind), and always renders -- even with zero
// items -- so an empty tier still has somewhere to drag a chip into. Dragging a chip from one
// zone to another within the same medium re-tiers it via moveToTier(), below, which goes through
// the exact same mutateProfile path a click on the tier row does -- so a drag-based move
// recomputes the GOAT match weight exactly as if you'd clicked the old tier off and the new one on.
function tierChipGroupHTML(kind,items,tierKey,filterQ){
 var s=TIER_STYLE[tierKey];
 var shown=filterQ?items.filter(function(x){return x.title.toLowerCase().indexOf(filterQ)>=0;}):items;
 var body;
 if(shown.length)body=shown.map(function(x){return '<span class="chip goatJump tierDragChip group" draggable="true" data-q="'+esc(x.title)+'" data-drag-id="'+x.id+'" data-drag-kind="'+kind+'" title="Click to open in Global Controller, or drag to Gold/Silver/Bronze below to re-tier" style="color:'+s[2]+';border-color:'+s[2]+'55;cursor:grab">'+esc(x.title)
  +'<button type="button" class="profEditBtn removeTierBtn text-[11px] leading-none hover:text-rose-300" data-act="remove-tier" data-id="'+x.id+'" data-tier="'+tierKey+'" data-title="'+esc(x.title)+'" title="Remove from '+s[1]+'">✕</button>'
  +'</span>';}).join('');
 else if(filterQ&&items.length)body='<span class="text-[10.5px] text-slate-600 italic">no matches for \u201c'+esc(filterQ)+'\u201d</span>';
 else body='<span class="text-[10.5px] text-slate-600 italic">drag a title here to make it '+s[1]+'</span>';
 return '<div class="mt-2 first:mt-0 tierDropZone rounded-lg -m-1 p-1" data-tier="'+tierKey+'" data-kind="'+kind+'"><div class="text-[9.5px] tracking-[.16em] uppercase mb-1 font-bold" style="color:'+s[2]+'">'+s[0]+' '+s[1]+' <span class="text-slate-600 font-normal">('+(filterQ?shown.length+'/'+items.length:items.length)+')</span></div>'
  +'<div class="flex flex-wrap gap-1.5 min-h-[24px]">'+body+'</div></div>';
}
// One of the four media, drawn live from the tier data. All four always render, in the same
// order, so every account sees the same layout; one with nothing tiered yet stays a short box
// (no drop zones -- there is no chip in that medium to drag into them).
function declaredCoreHTML(cat,filterQ){
 var kind=RECS_KIND_BY_CAT[cat];
 var pool=ALL.filter(function(x){return x.kind===kind&&(x.goat||x.silver||x.bronze);});
 // With a filter typed and nothing in this medium matching it, drop the box entirely rather than
 // show three empty "no matches" drop zones in a row.
 if(filterQ&&!pool.some(function(x){return x.title.toLowerCase().indexOf(filterQ)>=0;}))return '';
 var col=KM[kind].c;
 var body=pool.length
  ?'<div>'+tierChipGroupHTML(kind,pool.filter(function(x){return x.goat;}),'gold',filterQ)
   +tierChipGroupHTML(kind,pool.filter(function(x){return x.silver;}),'silver',filterQ)
   +tierChipGroupHTML(kind,pool.filter(function(x){return x.bronze;}),'bronze',filterQ)+'</div>'
  :'<div class="text-[11px] text-slate-500">Nothing tiered yet — search above to add your first.</div>';
 return '<div class="panel p-3.5" data-goat-cat="'+esc(cat)+'" style="border-color:'+col+'33;border-top:2px solid '+col+'">'
  +'<div class="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-800/70">'+goatCoreHeadHTML(cat)
  +'<span class="text-[10px] tabular-nums text-slate-500 shrink-0">'+pool.length+' tiered</span></div>'
  +body+'</div>';
}
// A hand-curated PK Sample category (Directors, Actors...): no tiers, just the declared names.
function declaredExtraHTML(d,filterQ){
 var items=filterQ?d.items.filter(function(it){return it.name.toLowerCase().indexOf(filterQ)>=0;}):d.items;
 if(filterQ&&!items.length)return '';
 return '<div class="panel p-3.5" data-goat-cat="'+esc(d.cat)+'" style="border-color:#fbbf2433">'
  +'<div class="lbl" style="color:#fbbf24">★ '+esc(goatCatLabel(d.cat))+'</div>'
  +'<div class="flex flex-wrap gap-1.5 mt-2">'+items.map(it=>'<span class="chip'+(it.q?' goatJump':'')+'"'+(it.q?' data-q="'+esc(it.q)+'" title="Open in Global Controller" style="color:#fde68a;border-color:#fbbf2455;cursor:pointer"':' style="color:#fde68a;border-color:#fbbf2455"')+'>'+esc(it.name)+(it.note?' <span class="text-slate-500">· '+esc(it.note)+'</span>':'')+'</span>').join('')+'</div></div>';
}
// The four media come from the tier data alone, whatever declaredCanon says about them: it is
// written only by the sample profile and the GOAT Picker's finalize step, so an account started
// from scratch has none, and building the boxes from it once meant tiering something from a card
// had nowhere to appear. That looked exactly like "my picks aren't saving" even when they were.
function renderGoatDeclared(){
 var el=$('#goatDeclared');if(!el)return;
 var filterQ=(state.goatDeclaredQ||'').trim().toLowerCase();
 var core=GOAT_CAT_ORDER.filter(isCoreGoatCat).map(function(cat){return declaredCoreHTML(cat,filterQ);}).join('');
 var extraCats=inGoatCatOrder((goatProfile.declared||[]).filter(function(d){return !isCoreGoatCat(d.cat);}),function(d){return d.cat;});
 var extras=extraCats.map(function(d){return declaredExtraHTML(d,filterQ);}).join('');
 if(!core&&!extras){el.innerHTML='<div class="text-center text-slate-500 text-sm py-6">Nothing in your declared canon matches “'+esc(filterQ)+'”.</div>';return;}
 el.innerHTML=(core?'<div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">'+core+'</div>':'')
  +(extras?goatExtrasHTML('The people &amp; creators that come with the PK Sample, beyond the four media every account has',extras,'sm:grid-cols-2 lg:grid-cols-3',core?'mt-5':''):'');
}
// Quick-scan counts for the tab header: how much of the ledger you've actually tiered/owned, and
// how personalized the recommendation categories currently are (basis text already distinguishes
// "declared from your picks" vs "ranked by weights" -- this just tallies that instead of making the
// user read four gray sentences to notice most categories are still generic).
function renderGoatStats(){
 var el=$('#goatStats');if(!el)return;
 var gold=ALL.filter(function(x){return x.goat;}).length;
 var silver=ALL.filter(function(x){return x.silver;}).length;
 var bronze=ALL.filter(function(x){return x.bronze;}).length;
 var owned=ALL.filter(function(x){return x.owned;}).length;
 var canon=ALL.filter(function(x){return x.goat||x.silver||x.owned;});
 var avgMatch=canon.length?Math.round(canon.reduce(function(s,x){return s+x.gm;},0)/canon.length):0;
 var recCatsAll=Object.keys(RECS_KIND_BY_CAT);
 var personalized=recCatsAll.filter(function(cat){var c=goatProfile.recs.find(function(r){return r.cat===cat;});return c&&c.basis&&c.basis.indexOf('No ')!==0;}).length;
 var stats=[
  ['🥇 Gold',gold,'#fbbf24'],
  ['🥈 Silver',silver,'#cbd5e1'],
  ['🥉 Bronze',bronze,'#cd7f32'],
  ['◆ Owned',owned,'#5eead4'],
  ['Avg Match',canon.length?avgMatch:'—','#f0abfc'],
  ['Personalized Cats',personalized+'/'+recCatsAll.length,'#a5b4fc']
 ];
 el.innerHTML=stats.map(function(s){return '<div class="panel p-2.5 text-center"><div class="text-lg font-extrabold tabular-nums leading-tight" style="color:'+s[2]+'">'+s[1]+'</div><div class="lbl mt-1">'+s[0]+'</div></div>';}).join('');
}
function renderGoat(){renderTasteDNA();renderGoatStats();
 renderGoatDeclared();
 var recCats=inGoatCatOrder(isPaytonSampleProfile()?goatProfile.recs:goatProfile.recs.filter(function(c){return Object.prototype.hasOwnProperty.call(RECS_KIND_BY_CAT,c.cat);}),function(c){return c.cat;});
 var hiddenAll=PERSONAL_PROFILE.hiddenRecs||[];
 var unhideAllBox=$('#goatRecsUnhideAll');
 if(unhideAllBox)unhideAllBox.classList.toggle('hidden',!hiddenAll.length);
 var coreRecs=recCats.filter(function(c){return isCoreGoatCat(c.cat);}).map(recCategoryHTML).join('');
 var extraRecs=recCats.filter(function(c){return !isCoreGoatCat(c.cat);}).map(recCategoryHTML).join('');
 $('#goatRecs').innerHTML='<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">'+coreRecs+'</div>'
  +(extraRecs?goatExtrasHTML('Recommendations for the PK Sample\u2019s people &amp; creators',extraRecs,'lg:grid-cols-2 xl:grid-cols-3','mt-6'):'');
}
function recCategoryHTML(cat){
 var hidden=PERSONAL_PROFILE.hiddenRecs||[];
 var visible=cat.items.filter(function(it){return hidden.indexOf(recKey(cat.cat,it))<0;});
 var hiddenN=cat.items.length-visible.length;
 var unpersonalized=cat.basis&&cat.basis.indexOf('No ')===0;
 var badges=(unpersonalized?' <span class="text-[8.5px] font-normal normal-case tracking-normal text-slate-500" title="No favorites declared for this category yet, so these are ranked by your general genre/vibe weights, not projected from anything you picked.">○ not personalized</span>':'')+(cat.approx?(cat.partiallyLinked?' <span class="text-[8.5px] font-normal normal-case tracking-normal text-emerald-400/80" title="Where a pick has a known, ledger-linked work (marked ◆ below), the score is a real average of that work'+"'"+'s GOAT match, not a guess. Unlinked picks fall back to genre overlap.">◆ partly ledger-linked</span>':' <span class="text-[8.5px] font-normal normal-case tracking-normal text-amber-400/70" title="No corpus of music/video-essay works exists to link these picks to (the ledger only tracks movies, TV, games and books), so these stay hand-curated -- but the score and order do respond to both your genre AND vibe weights.">◈ approximate — by genre + vibe overlap</span>'):'');
 return '<div class="panel overflow-hidden fade-in"'+(unpersonalized?' style="opacity:.82"':'')+'>'
 +'<div class="px-4 pt-4 pb-3 border-b border-slate-800/70"><div class="flex items-baseline justify-between gap-2">'+(isCoreGoatCat(cat.cat)?goatCoreHeadHTML(cat.cat,badges):'<h3 class="text-[12px] font-bold tracking-[.14em] uppercase text-slate-100">'+esc(goatCatLabel(cat.cat))+badges+'</h3>')+'<span class="lbl shrink-0">match /100</span></div>'
 +'<p class="text-[10.5px] text-slate-500 mt-1 leading-relaxed">'+esc(cat.basis)+'</p>'
 +(hiddenN?'<button type="button" class="recUnhideAll text-[10px] text-sky-400/80 hover:text-sky-300 mt-1.5" data-cat="'+esc(cat.cat)+'">'+hiddenN+' hidden here — show again</button>':'')
 +'</div>'
 +(visible.length?visible.map((it,i)=>'<div class="flex items-center gap-2.5 px-3.5 py-2 border-b border-slate-800/50 last:border-0 hover:bg-slate-800/20 group'+(it.q?' goatJump cursor-pointer':'')+'"'+(it.q?' data-q="'+esc(it.q)+'" title="Open in Global Controller"':'')+'>'
  +'<span class="text-[10px] text-slate-500 w-5 tabular-nums">'+String(i+1).padStart(2,'0')+'</span>'
  +'<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+(it.k?KM[it.k].c:'#475569')+'"></span>'
  +'<div class="flex-1 min-w-0"><div class="text-[12px] text-slate-200 truncate">'+esc(it.n)+(it.linked?' <span class="text-[8.5px] text-emerald-400/80 uppercase tracking-[.12em]" title="Score is a real average of this person’s linked ledger work(s)">◆ linked</span>':'')+(it.q?' <span class="text-[8.5px] text-amber-300/70 uppercase tracking-[.12em]">on ledger</span>':'')+'</div>'
  +'<div class="text-[10px] text-slate-500 truncate" title="'+esc(it.why)+'">'+esc(it.why)+'</div></div>'
  +'<span class="hidden sm:flex w-24 shrink-0"><span class="bar flex-1"><i style="width:'+it.s+'%;background:linear-gradient(90deg,#b45309,#fbbf24)"></i></span></span>'
  +'<span class="text-[11px] font-bold tabular-nums w-7 text-right" style="color:#fbbf24">'+it.s+'</span>'
  +'<button type="button" class="recHideBtn shrink-0 opacity-0 group-hover:opacity-100 transition-opacity text-slate-500 hover:text-rose-300 text-[13px] leading-none px-1" data-cat="'+esc(cat.cat)+'" data-key="'+esc(recKey(cat.cat,it))+'" title="Hide this from recommendations">✕</button>'
  +'</div>').join(''):'<div class="px-3.5 py-3 text-[11px] text-slate-500">Everything here is hidden.</div>')
 +'</div>';
}
// Search & Build Your Favorites: the GOAT Profile tab's embedded replacement for the old separate
// "Pick Your GOATs" header button/modal. Reuses tierRowHTML() -- the exact same compact Gold/
// Silver/Bronze/Owned row every card already has -- so there's one tiering UI in the whole app to
// learn, not two. Delegated via #goatSearchResults rather than #grid, since this list isn't part
// of the results grid.
// Type/tier filters + sort turn this from "type a title, hope it's near the top" into something
// you can actually browse -- e.g. Books + Untiered to work through your whole to-be-tiered backlog
// by medium, or My Tiers first to review/audit what's already declared instead of only discovering
// new things.
function goatSearchPool(q){
 var pool=ALL;
 if(state.goatType!=='all')pool=pool.filter(function(x){return x.kind===state.goatType;});
 if(state.goatTierFilter==='untiered')pool=pool.filter(function(x){return !(x.goat||x.silver||x.bronze||x.owned);});
 else if(state.goatTierFilter==='gold')pool=pool.filter(function(x){return x.goat;});
 else if(state.goatTierFilter==='silver')pool=pool.filter(function(x){return x.silver;});
 else if(state.goatTierFilter==='bronze')pool=pool.filter(function(x){return x.bronze;});
 else if(state.goatTierFilter==='owned')pool=pool.filter(function(x){return x.owned;});
 if(q){const m=worksMatching(q);if(m)pool=pool.filter(function(x){return m.has(x.id);});}
 return pool;
}
function goatSearchSort(pool,q){
 if(state.goatSort==='title')return pool.slice().sort(function(a,b){return a.title.localeCompare(b.title);});
 if(state.goatSort==='yearNew')return pool.slice().sort(function(a,b){return b.year-a.year;});
 if(state.goatSort==='tier')return pool.slice().sort(function(a,b){return (tierRank(b)-tierRank(a))||(b.gm-a.gm);});
 // 'match' (default): with no search typed, lead with fresh suggestions rather than a list topped
 // by whatever's already Gold/Silver/Bronze/Owned (those pin gm to 100/~88/~80, so a plain gm sort
 // just showed your own past picks back at you first). A search or any explicit filter is already
 // a deliberate narrowing, so it sorts by raw match instead of hiding tiered picks at the bottom.
 if(!q&&state.goatTierFilter==='all')return pool.slice().sort(function(a,b){
   var au=!(a.goat||a.silver||a.bronze||a.owned),bu=!(b.goat||b.silver||b.bronze||b.owned);
   if(au!==bu)return au?-1:1;
   return b.gm-a.gm;
  });
 const m=worksMatching(q);
 const byGm=function(a,b){return b.gm-a.gm;};
 return pool.slice().sort(m?bySearchThen(m,byGm):byGm);
}
function renderGoatSearchResults(q){
 if(q==null){var qi=$('#goatSearchInput');q=qi?qi.value:'';}
 q=(q||'').trim().toLowerCase();
 var el=$('#goatSearchResults');if(!el)return;
 var pool=goatSearchSort(goatSearchPool(q),q);
 var cc=$('#goatSearchCount');if(cc)cc.textContent=pool.length+(pool.length===1?' match':' matches')+(pool.length>25?' · showing top 25':'');
 var shown=pool.slice(0,25);
 // Status is communicated by tierRowHTML alone (its active segments already highlight in color
 // and, for Gold/Silver/Bronze/Owned, are self-explanatory) -- this used to ALSO render a separate
 // row of GOLD/SILVER/BRONZE/OWNED chips duplicating exactly the same information right above it,
 // which is what made this list look cramped and "overlapping" on a narrow screen: two rows saying
 // the same thing, wrapping unpredictably in a compact result card. One row now, not two.
 el.innerHTML=shown.map(function(x){
  return '<div class="panel p-2.5 pb-1">'
   +'<div class="flex items-center gap-2 flex-wrap"><span class="chip" style="color:'+KM[x.kind].c+';border-color:'+KM[x.kind].c+'44">'+KM[x.kind].label+'</span>'
   +'<span class="text-[12.5px] font-semibold text-slate-100">'+esc(x.title)+'</span>'
   +'<span class="text-[10.5px] text-slate-500">· '+x.year+' · '+esc(x.creator)+'</span></div>'
   +tierRowHTML(x,true)
   +'</div>';
 }).join('')||'<div class="rcEmpty">No matches</div>';
}
on('#goatSearchInput','input',e=>{renderGoatSearchResults(e.target.value);});
on('#goatSearchResults','click',e=>{const pe=e.target.closest('.profEditBtn');if(pe)handleProfileEditClick(pe);});
on('#goatTypeSeg','click',e=>{const b=e.target.closest('button');if(!b)return;state.goatType=b.dataset.t;$$('#goatTypeSeg button').forEach(x=>x.classList.toggle('on',x===b));renderGoatSearchResults();scheduleURLSync();});
on('#goatTierSeg','click',e=>{const b=e.target.closest('button');if(!b)return;state.goatTierFilter=b.dataset.tf;$$('#goatTierSeg button').forEach(x=>x.classList.toggle('on',x===b));renderGoatSearchResults();scheduleURLSync();});
on('#goatSortSel','change',e=>{state.goatSort=e.target.value;renderGoatSearchResults();scheduleURLSync();});
let goatDeclaredSearchT=null;
on('#goatDeclaredSearch','input',e=>{clearTimeout(goatDeclaredSearchT);const v=e.target.value;goatDeclaredSearchT=setTimeout(()=>{state.goatDeclaredQ=v;scheduleURLSync();renderGoatDeclared();},120);});
on('#goatRecs','click',e=>{
 const hb=e.target.closest('.recHideBtn');
 if(hb){e.stopPropagation();hideRec(hb.dataset.cat,hb.dataset.key);return;}
 const ub=e.target.closest('.recUnhideAll');
 if(ub){e.stopPropagation();unhideAllRecsInCat(ub.dataset.cat);return;}
});
on('#goatUnhideAllBtn','click',()=>{unhideAllRecs();});
// Drag-and-drop between a medium's own Gold/Silver/Bronze columns (see tierChipGroupHTML/
// moveToTier above). Scoped to #goatDeclared and, within it, to drop zones sharing the dragged
// chip's own data-drag-kind -- a chip can only ever land in a same-medium zone since each
// category panel only contains its own kind's zones, but the explicit kind check also makes a
// same-panel-only drag obvious from the code, not just true by construction.
on('#goatDeclared','dragstart',e=>{const chip=e.target.closest('.tierDragChip');if(!chip)return;e.dataTransfer.setData('text/plain',chip.dataset.dragId);e.dataTransfer.effectAllowed='move';});
on('#goatDeclared','dragover',e=>{const zone=e.target.closest('.tierDropZone');if(!zone)return;e.preventDefault();e.dataTransfer.dropEffect='move';});
on('#goatDeclared','drop',e=>{const zone=e.target.closest('.tierDropZone');if(!zone)return;e.preventDefault();
 const id=e.dataTransfer.getData('text/plain');if(!id)return;
 const x=byId.get(id);if(!x||x.kind!==zone.dataset.kind)return;
 moveToTier(id,zone.dataset.tier);
});
function goatJumpTo(q){
 clearAllFilters();
 state.q=q;$('#q').value=q;refresh();
 switchView('controller');
 window.scrollTo({top:0,behavior:'smooth'});
}
// Both of these are bound on `document`, and stopPropagation() does NOT stop other listeners on
// the SAME node -- only stopImmediatePropagation() does, and only for ones registered after it.
// So a profile-edit control sitting inside a .goatJump row (a Collection card carries both) has
// to be excluded here, by the listener that would otherwise navigate. Anything else and clicking
// "Paperback" would set the format AND jump to the Global Controller in the same click.
document.addEventListener('click',e=>{
 if(e.target.closest('.profEditBtn')||e.target.closest('button,a,input,select,textarea'))return;
 const j=e.target.closest('.goatJump');if(j&&j.dataset.q)goatJumpTo(j.dataset.q);
});
document.addEventListener('click',e=>{const pe=e.target.closest('.profEditBtn');if(pe&&(pe.dataset.act==='setformat'||pe.dataset.act==='remove-owned'||pe.dataset.act==='remove-tier'||pe.dataset.act==='rate')){e.stopPropagation();handleProfileEditClick(pe);}});

/* ===================== ROUTING & BINDINGS ===================== */
// The nav badge counts what is still waiting (Up Next), not the whole list: a Completed history of
// a few hundred titles is a record, not a to-do, and should not read as a growing backlog.
function updateWlNav(){const c=Object.keys(WL).filter(wlQueued).length;const el=$('#wlNavCount');if(el)el.textContent=c?('('+c+')'):'';}
function wlItems(){return Object.keys(WL).map(id=>byId.get(id)).filter(Boolean);}
// Per-kind time-to-finish estimate. Movies use the real runtime field; TV assumes ~8hrs/season
// (a reasonable prestige-TV average); games strip the "~" the corpus already prefixes hour
// estimates with; books estimate from page count at a typical ~50 pages/hour reading pace.
// Previously this shared one formula across TV *and* books (season-count logic applied to a book's
// raw page count), which for a 400+ page novel multiplied by 8 into a wildly wrong four-digit
// "hours" figure -- and the result was never even displayed anywhere, so the bug was invisible.
function estimateHours(x){
 if(x.kind==='movie')return (x.mins||parseInt(x.span)||120)/60;
 if(x.kind==='tv')return (parseInt(x.span)||1)*8;
 if(x.kind==='game')return parseInt(String(x.span).replace('~',''))||20;
 if(x.kind==='book')return (parseInt(x.span)||300)/50;
 return 0;
}
function formatHours(h){return h>=48?Math.round(h/24)+' days':Math.round(h)+' hrs';}
// Local calendar date <-> the epoch-ms doneAt stored on an entry. Noon, so a date picked in one
// timezone never reads back as the day before in another.
function dateInputValue(ms){if(!ms)return '';const d=new Date(ms);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function msFromDateInput(v){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(v||'');return m?new Date(+m[1],+m[2]-1,+m[3],12).getTime():null;}
const CART_SVG='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.4 11.2a2 2 0 0 0 2 1.6h8.1a2 2 0 0 0 2-1.5L21 7H6"/></svg>';
function renderWatchlist(){
 const items=wlItems();
 const watched=items.filter(x=>WL[x.id].watched),buying=items.filter(x=>wlBuying(x.id)),todo=items.filter(x=>wlQueued(x.id));
 const backlogHrs=todo.reduce((s,x)=>s+estimateHours(x),0);
 const avg=items.length?Math.round(items.reduce((s,x)=>s+x.ovr,0)/items.length):0;
 const thisYear=new Date().getFullYear();
 const doneThisYear=watched.filter(x=>WL[x.id].doneAt&&new Date(WL[x.id].doneAt).getFullYear()===thisYear).length;
 var BACKLOG_TITLE='Estimated, not measured: movies use their actual runtime, TV uses ~8hrs/season, games use their listed playtime (or 20hrs if unlisted), books use pages\u00f750wpm. Treat this as a rough sense of scale, not a real countdown.';
 $('#wlStats').innerHTML=[['Up Next',todo.length,null],['Completed',watched.length,'Everything you have marked watched, read or played \u2014 from this tab or from the \u2713 on any card'],['Done in '+thisYear,doneThisYear,'Completed this calendar year (titles marked before completion dates were recorded are not counted)'],['Est. Backlog',todo.length?formatHours(backlogHrs):'\u2014',BACKLOG_TITLE],['Avg Quality',avg||'\u2014',null]]
  .map(s=>'<div class="panel p-3 text-center"'+(s[2]?' title="'+esc(s[2])+'"':'')+'><div class="text-xl font-extrabold text-slate-50 tabular-nums">'+s[1]+(s[2]===BACKLOG_TITLE?' <span style="font-size:9px;color:#64748b">(est.)</span>':'')+'</div><div class="lbl mt-1">'+s[0]+'</div></div>').join('');
 const wf=state.wlFilter||'todo',wt=state.wlType||'all',wq=(state.wlSearchQ||'').trim().toLowerCase(),ws=state.wlSort||'added';
 let list=wf==='todo'?todo:wf==='buy'?buying:wf==='done'?watched:items;
 if(wt!=='all')list=list.filter(x=>x.kind===wt);
 if(wq){const m=worksMatching(wq);if(m)list=list.filter(x=>m.has(x.id));}
 // "Recently completed" puts finished titles first, newest completion first (undated ones after
 // the dated), and leaves anything still in Up Next below them in the order it was added.
 const doneKey=x=>WL[x.id].watched?(WL[x.id].doneAt||1):0;
 list=list.slice().sort(ws==='title'?(a,b)=>a.title.localeCompare(b.title):ws==='match'?(a,b)=>b.gm-a.gm:ws==='rating'?(a,b)=>b.ovr-a.ovr:ws==='year'?(a,b)=>b.year-a.year:ws==='done'?(a,b)=>(doneKey(b)-doneKey(a))||((WL[b.id].added||0)-(WL[a.id].added||0)):(a,b)=>(WL[b.id].added||0)-(WL[a.id].added||0));
 // Filter-button labels carry their base text in data-label so counts can be appended on every
 // re-render without accumulating "(n) (n)" from the previous render.
 $$('#wlFilter button').forEach(b=>{const n=b.dataset.wf==='all'?items.length:b.dataset.wf==='todo'?todo.length:b.dataset.wf==='buy'?buying.length:watched.length;b.textContent=b.dataset.label+' ('+n+')';});
 $$('#wlTypeSeg button').forEach(b=>{const n=b.dataset.wt==='all'?items.length:items.filter(x=>x.kind===b.dataset.wt).length;b.textContent=b.dataset.label+' ('+n+')';});
 const today=dateInputValue(Date.now());
 const emptyMsg=!items.length?'Nothing saved yet \u2014 tap the \u2661 on any card to build your backlog, or \u2713 to log something you have finished.'
  :(wf==='done'&&!watched.length&&wt==='all'&&!wq)?'Nothing completed yet \u2014 tap \u2713 Watched / Read / Played on any card, or \u201cMark completed\u201d here.'
  :(wf==='buy'&&!buying.length&&wt==='all'&&!wq)?'Nothing to buy yet \u2014 tap the cart on any Up Next title to move it here.'
  :(wf==='todo'&&!todo.length&&wt==='all'&&!wq)?(buying.length?'Your Up Next is clear \u2014 what\u2019s left is on your To Buy list.':'Your Up Next is clear \u2014 everything here is completed. Tap the \u2661 on any card to queue something new, or switch to All or Completed to see your history.')
  :'Nothing matches this filter.';
 $('#wlGrid').innerHTML=list.length?list.map(x=>{const k=KM[x.kind];const e=WL[x.id];const done=e.watched;const verb=doneVerb(x);
  // The date is the input itself (no second, read-only copy of it beside it): stamped on
  // completion, editable for anything logged after the fact, and blank for titles completed
  // before dates were recorded.
  const doneLine=done?'<label class="flex items-center gap-1.5 flex-wrap mt-1.5 text-[11px]" style="color:'+DONE_COLOR+'" title="When you finished it \u2014 change it if you are logging something from before"><span>\u2713 '+verb+(e.doneAt?' on':' \u00b7 add a date')+'</span>'
   +'<input type="date" class="wlDoneDate inp" data-id="'+x.id+'" value="'+dateInputValue(e.doneAt)+'" max="'+today+'" aria-label="Date '+verb.toLowerCase()+'" style="width:auto;padding:1px 6px;font-size:11px"/></label>':'';
  const buy=wlBuying(x.id);
  // The cart sits in the card's top-right corner, on every card in this tab: tap it to put the title
  // on To Buy, tap it again to take it off (back to Up Next, or just off the list if it is completed).
  const offLabel=done?'On your To Buy list \u2014 tap to take it off':'On your To Buy list \u2014 tap to move back to Up Next';
  const buyBtn='<button type="button" class="wlBuyBtn'+(buy?' on':'')+'" data-id="'+x.id+'" aria-pressed="'+buy+'" aria-label="'+(buy?offLabel:'Add to To Buy')+'" title="'+(buy?offLabel:done?'Add to To Buy \u2014 you can still want to own it':'Move to To Buy')+'">'+CART_SVG+'</button>';
  return '<div class="panel p-3 flex gap-3 items-start wlItem'+(done?' wlItemDone':'')+(buy?' wlItemBuy':'')+'" data-id="'+x.id+'">'
   +buyBtn
   +matchRingHTML(x,k.c,38)
   +'<div class="wlBody flex-1 min-w-0"><div class="flex items-center gap-1.5 flex-wrap"><span class="goatJump text-[13px] font-semibold text-slate-100 cursor-pointer hover:text-teal-300" data-q="'+esc(x.title)+'" title="Open '+esc(x.title)+' in the Global Controller">'+esc(x.title)+'</span><span class="chip" style="color:'+k.c+';border-color:'+k.c+'44">'+k.label+'</span>'+(buy&&wf!=='buy'?'<span class="chip wlBuyChip" title="On your To Buy list">To Buy</span>':'')+'<span class="chip" style="color:#fbbf24;border-color:#fbbf2444" title="Your GOAT-fingerprint match score">\u2605'+x.gm+' match</span>'+(typeof x.myRating==='number'?'<span class="chip" style="color:#5eead4;border-color:#5eead455" title="Your rating">\u2605 '+x.myRating.toFixed(1)+'/10</span>':'')+'</div>'
   +'<div class="text-[11px] text-slate-400 mt-0.5 truncate">'+x.year+' \u00b7 '+esc(x.creator)+' \u00b7 <span title="Estimated from runtime/season count/playtime/page count \u2014 not a guarantee">~'+formatHours(estimateHours(x))+'</span></div>'
   +doneLine
   +'<div class="flex gap-1.5 mt-2 flex-wrap"><button type="button" class="wlDone presetBtn" data-id="'+x.id+'" aria-pressed="'+done+'" title="'+(done?'Click to mark as not yet '+verb.toLowerCase()+(e.logOnly&&!buy?' (removes it from this list \u2014 it was never in Up Next)':buy?' (it stays on To Buy)':' (back to Up Next)'):'Mark this '+verb.toLowerCase())+'" style="'+(done?'color:'+DONE_COLOR+';border-color:'+DONE_COLOR+'55':'')+'">'+(done?'\u2713 Completed \u00b7 click to undo':'\u2713 Mark '+verb.toLowerCase())+'</button>'
   +(buy?'<button type="button" class="wlUnbuy presetBtn" data-id="'+x.id+'" title="'+(done?'Take it off your To Buy list':'Take it off your To Buy list and put it back in Up Next')+'">'+(done?'\u2715 Off To Buy':'\u21a9 Back to Up Next')+'</button>':'')
   +(done&&x.myRating==null?'<button type="button" class="wlRate presetBtn" data-id="'+x.id+'" title="Rate it 0\u201310 \u2014 optional, and it sharpens your match scores">\u2606 Rate</button>':'')
   +'<button type="button" class="wlRemove presetBtn" data-id="'+x.id+'" title="Remove from your watchlist entirely'+(done?' (also forgets that you completed it)':'')+(buy?(done?' and takes it off To Buy':' (also takes it off To Buy)'):'')+'" style="color:#fca5a5;border-color:#fca5a544">Remove</button></div>'
   +'</div></div>';}).join(''):'<div class="col-span-full text-center text-slate-500 text-sm py-12">'+emptyMsg+'</div>';
 // Something to get to next: not already on the list (queued or finished), and not something you
 // have already told the app about -- owned, tiered or rated. Those used to fill this column (a
 // Gold favorite pins a 100 match, so the sample profile's first dozen "next" picks were its own
 // favorites), which is the one list that should never hand back what you already know.
 let recs=ALL.filter(x=>!WL[x.id]&&!x.owned&&!x.goat&&!x.silver&&!x.bronze&&x.myRating==null);
 if(wt!=='all')recs=recs.filter(x=>x.kind===wt);
 recs=recs.sort((a,b)=>(b.gm-a.gm)||(b.ovr-a.ovr)).slice(0,12);
 $('#wlRecs').innerHTML=recs.length?recs.map(x=>{const k=KM[x.kind];
  return '<button type="button" class="wlAdd panel p-2.5 w-full text-left flex items-center gap-2 hover:border-slate-600" data-id="'+x.id+'">'
   +'<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span>'
   +'<span class="flex-1 min-w-0 truncate text-[12px] text-slate-200">'+esc(x.title)+' <span class="text-slate-500 text-[10px]">'+x.year+'</span></span>'
   +'<span class="text-[11px] font-bold tabular-nums" style="color:#fbbf24">\u2605'+x.gm+'</span><span class="text-rose-400 text-sm">\u2661</span></button>';}).join(''):'<div class="text-center text-slate-500 text-[11px] py-6">'+(wt!=='all'?'Nothing left to recommend in this type \u2014 try "All types".':'You\u2019ve saved everything the engine would recommend.')+'</div>';
 updateWlNav();
}
/* ===== Collection Timeline ===== */
var tlScope='owned';
var tlMedium='all';
var tlZoomDecade=null;
function renderTimeline(){
 var scopeNoun=tlScope==='owned'?'Owned works':tlScope==='rated'?'Rated works':tlScope==='done'?'Completed works':'Total works';
 var items=(tlScope==='owned'?ALL.filter(x=>x.owned):tlScope==='rated'?ALL.filter(x=>x.goat||x.silver||x.bronze):tlScope==='done'?ALL.filter(x=>wlDone(x.id)):ALL).filter(x=>typeof x.year==='number'&&x.year!==0);
 if(tlMedium!=='all')items=items.filter(x=>x.kind===tlMedium);
 if(!items.length){
  $('#tlStats').innerHTML=[[scopeNoun,0,'#f0abfc'],['Spans','—','#22d3ee'],['Busiest decade','—','#fbbf24'],['Avg gap','—','#4ade80']]
   .map(x=>'<div class="panel p-3 text-center"><div class="text-lg font-extrabold text-slate-50 tabular-nums leading-tight">'+x[1]+'</div><div class="lbl mt-1" style="color:'+x[2]+'">'+x[0]+'</div></div>').join('');
  $('#tlChart').innerHTML='<div class="text-center text-slate-500 text-sm py-10">Nothing to show for this filter.</div>';
  $('#tlEras').innerHTML='';
  return;
 }
 // --- stats ---
 var years=items.map(x=>x.year);
 var earliest=Math.min.apply(null,years),latest=Math.max.apply(null,years);
 var modern=years.filter(y=>y>=1900);
 var span=(latest-(modern.length?Math.min.apply(null,modern):earliest));
 // busiest decade
 var dd={};items.forEach(x=>{var d=Math.floor(x.year/10)*10;dd[d]=(dd[d]||0)+1;});
 var peak=Object.entries(dd).sort((a,b)=>b[1]-a[1])[0];
 // average gap between distinct release years -- a pacing signal that reads the same way across
 // all three scopes, unlike a raw peak-count which just restates the tallest bar.
 var uYears=Array.from(new Set(years)).sort((a,b)=>a-b);
 var avgGap='\u2014';
 if(uYears.length>1){
  var gapSum=0;for(var gi=1;gi<uYears.length;gi++)gapSum+=uYears[gi]-uYears[gi-1];
  avgGap=(gapSum/(uYears.length-1)).toFixed(1)+' yrs';
 }
 $('#tlStats').innerHTML=[
  [scopeNoun,items.length,'#f0abfc'],
  ['Spans',(earliest<0?Math.abs(earliest)+' BC':earliest)+' \u2013 '+latest,'#22d3ee'],
  ['Busiest decade',(peak?peak[0]+'s':'\u2014'),'#fbbf24'],
  ['Avg gap',avgGap,'#4ade80']
 ].map(x=>'<div class="panel p-3 text-center"><div class="text-lg font-extrabold text-slate-50 tabular-nums leading-tight">'+x[1]+'</div><div class="lbl mt-1" style="color:'+x[2]+'">'+x[0]+'</div></div>').join('');
 // --- SVG histogram by decade (pre-1900 bucketed) ---
 var buckets={};var preCount=0,preItems=[];
 items.forEach(x=>{if(x.year<1900){preCount++;preItems.push(x);}else{var d=Math.floor(x.year/10)*10;(buckets[d]=buckets[d]||[]).push(x);}});
 var decades=Object.keys(buckets).map(Number).sort((a,b)=>a-b);
 var colOf=x=>KM[x.kind].c;
 var cols=[];if(preCount)cols.push(['Pre-1900',preItems,-9999,1900]);decades.forEach(d=>cols.push([d+'s',buckets[d],d,d+10]));
 // catalog counts (same medium filter, ignoring scope) so an owned/rated bar can be annotated
 // with how much of that era exists at all -- ALL already carries every field this needs.
 // Kept OUT of the height scale on purpose: catalog totals dwarf owned/rated counts, so sharing
 // one axis crushed the real bars down to slivers. The comparison is shown as a small "of N"
 // label instead, so the chart still reads at a glance as "your" data.
 var showGhost=tlScope!=='all';
 var catalogItems=ALL.filter(x=>typeof x.year==='number'&&x.year!==0&&(tlMedium==='all'||x.kind===tlMedium));
 var catalogCountFor=function(ymin,ymax){return catalogItems.filter(function(x){return x.year>=ymin&&x.year<ymax;}).length;};
 var maxCount=Math.max(1,Math.max.apply(null,cols.map(function(c){return c[1].length;})));
 var W=Math.max(700,cols.length*64),H=254,pad=30,bw=48,gap=16;
 var svg='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto" xmlns="http://www.w3.org/2000/svg">';
 cols.forEach(function(c,i){
  var x=pad+i*(bw+gap);
  var items2=c[1];var h=(items2.length/maxCount)*(H-70);
  svg+='<g class="tlBar" style="cursor:pointer" data-ymin="'+c[2]+'" data-ymax="'+c[3]+'" data-kind="'+(tlMedium!=='all'?tlMedium:'')+'" data-label="'+esc(c[0])+'"><title>'+c[0]+' — '+items2.length+' works · click to open in the Global Controller, or use the 🔍 to preview here</title><rect x="'+x+'" y="'+(H-30-h-4)+'" width="'+bw+'" height="'+(h+4)+'" fill="transparent"/>';
  // stacked by medium
  var order=['book','movie','tv','game'];
  var y=H-30;
  order.forEach(function(kind){
   var cnt=items2.filter(it=>it.kind===kind).length;if(!cnt)return;
   var seg=(cnt/items2.length)*h;
   svg+='<rect x="'+x+'" y="'+(y-seg)+'" width="'+bw+'" height="'+seg+'" fill="'+KM[kind].c+'" opacity="0.85" rx="2"/>';
   y-=seg;
  });
  svg+='<text x="'+(x+bw/2)+'" y="'+(H-14)+'" fill="#94a3b8" font-size="10" text-anchor="middle">'+c[0]+'</text>';
  var gCount=showGhost?catalogCountFor(c[2],c[3]):0;
  var countLabel=gCount>items2.length?items2.length+'<tspan fill="#64748b" font-weight="400" font-size="9">/'+gCount+'</tspan>':''+items2.length;
  svg+='<text x="'+(x+bw/2)+'" y="'+(H-38-h)+'" fill="#e2e8f0" font-size="11" font-weight="700" text-anchor="middle">'+countLabel+'</text>';
  var avgGm=Math.round(items2.reduce(function(s,it){return s+it.gm;},0)/items2.length);
  svg+='<text x="'+(x+bw/2)+'" y="'+(H-2)+'" fill="#fbbf24" font-size="9.5" font-weight="600" text-anchor="middle">★'+avgGm+'</text>';
  /* Zoom icon sits on its own row well above the count label (never the same y, regardless of bar
     height or column width) and is centered like the count rather than right-anchored against a
     narrow bw, so it can't collide with or get clipped by the number at any column count/width. A
     transparent circle behind it enlarges the tap target beyond the emoji glyph's own small hit box. */
  svg+='<circle cx="'+(x+bw/2)+'" cy="'+(H-38-h-16)+'" r="9" fill="transparent" class="tlZoomBtn" style="cursor:zoom-in"/>';
  svg+='<text class="tlZoomBtn" x="'+(x+bw/2)+'" y="'+(H-34-h-16)+'" fill="#7dd3fc" font-size="13" text-anchor="middle" style="cursor:zoom-in">🔍</text>';
  svg+='</g>';
 });
 svg+='</svg>';
 // legend
 var legend='<div class="flex gap-3 flex-wrap mt-2 text-[10px]">'+['movie','tv','game','book'].map(k=>'<span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-sm inline-block" style="background:'+KM[k].c+'"></span>'+KM[k].label+'</span>').join('')+'</div>';
 var ghostNote=showGhost?' · small number = full catalog size for that era':'';
 $('#tlChart').innerHTML=items.length?('<div class="lbl mb-2" style="color:#f0abfc">Works per decade · click a bar to open it in the Global Controller, or 🔍 to preview without leaving this tab'+ghostNote+'</div>'+svg+legend):'<div class="text-center text-slate-500 text-sm py-10">Nothing to show for this filter.</div>';
 // --- optional in-tab decade zoom/preview (no navigation away from Timeline) ---
 var zoomBox=$('#tlDecadeZoom');
 if(zoomBox){
  if(tlZoomDecade!=null){
   var col2=cols.filter(function(c){return c[2]===tlZoomDecade;})[0];
   if(col2){
    var top=col2[1].slice().sort(function(a,b){return b.gm-a.gm;}).slice(0,12);
    zoomBox.innerHTML='<div class="panel p-3 mt-3"><div class="flex items-center justify-between mb-2"><span class="lbl" style="color:#7dd3fc">🔍 '+esc(col2[0])+' — top '+top.length+' of '+col2[1].length+'</span><button type="button" id="tlZoomClose" class="text-[10.5px] text-slate-500 hover:text-slate-300">✕ close</button></div>'
     +'<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">'+top.map(function(it){var k=KM[it.kind];return '<div class="flex items-center gap-2 text-[11px] goatJump cursor-pointer hover:bg-slate-800/30 rounded px-1 -mx-1" data-q="'+esc(it.title)+'" title="Open '+esc(it.title)+' in the Global Controller"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span><span class="flex-1 truncate text-slate-200 hover:text-teal-300">'+esc(it.title)+'</span><span class="text-slate-500 tabular-nums">'+it.year+'</span><span class="tabular-nums font-semibold" style="color:'+k.c+'">'+it.gm+'</span></div>';}).join('')+'</div></div>';
   } else {zoomBox.innerHTML='';tlZoomDecade=null;}
  } else zoomBox.innerHTML='';
 }
 // --- era highlight rows (chronological), each era shows top works ---
 var ERAS=[[-9999,1900,'Antiquity & Classics'],[1900,1960,'The Mid-Century'],[1960,1980,'The New Wave'],[1980,2000,'The Modern Canon'],[2000,2015,'The Digital Age'],[2015,9999,'The Present']];
 var scopeLabel=tlScope==='owned'?'My Collection':tlScope==='rated'?'GOAT Profile':tlScope==='done'?'Completed':'All Works';
 var mediumLabel=tlMedium==='all'?'All Media':KM[tlMedium].label;
 var header='<div class="text-[11px] text-slate-500 -mb-1">Showing <span class="text-slate-300">'+esc(scopeLabel)+'</span> \u00b7 <span class="text-slate-300">'+esc(mediumLabel)+'</span></div>';
 var html='';
 ERAS.forEach(function(era){
  var evs=items.filter(x=>x.year>=era[0]&&x.year<era[1]).sort((a,b)=>b.gm-a.gm);
  if(!evs.length){
   // An empty era is itself a signal for owned/rated scope -- a blind spot worth naming instead
   // of silently vanishing -- but for the unscoped catalog it's just noise, so skip it there.
   if(tlScope!=='all')html+='<div class="panel p-4 opacity-60"><div class="flex items-center justify-between"><div class="lbl" style="color:#c084fc">'+esc(era[2])+'</div><div class="text-[11px] text-slate-500">no works yet</div></div></div>';
   return;
  }
  var chip=function(x){var k=KM[x.kind];return '<span class="cardTitle text-[11px] px-2 py-1 rounded-lg border flex items-center gap-1.5 cursor-pointer hover:border-slate-500" data-flip="'+x.id+'" style="border-color:'+k.c+'44" title="Click to open"><span class="w-1.5 h-1.5 rounded-full" style="background:'+k.c+'"></span>'+(x.owned?'<span style="color:#4ade80">\u2713</span> ':'')+esc(x.title)+' <span class="text-slate-500">'+x.year+'</span> <span style="color:#fbbf24">\u2605'+x.gm+'</span></span>';};
  var top=evs.slice(0,8),rest=evs.slice(8);
  var eid='era'+Math.abs(era[0]);
  // per-era medium mix bar -- reuses the same KM colors as the histogram/legend so an era's
  // medium makeup is readable at a glance without opening every chip.
  var mixOrder=['book','movie','tv','game'];
  var mixBar=mixOrder.map(function(kind){
   var cnt=evs.filter(function(x){return x.kind===kind;}).length;if(!cnt)return'';
   return '<span style="width:'+(cnt/evs.length*100)+'%;background:'+KM[kind].c+'" title="'+KM[kind].label+': '+cnt+'"></span>';
  }).join('');
  html+='<div class="panel p-4"><div class="flex items-center justify-between mb-1.5"><div class="lbl" style="color:#c084fc">'+esc(era[2])+'</div><div class="text-[11px] text-slate-500">'+evs.length+' works</div></div>'
   +'<div class="flex h-1 rounded-full overflow-hidden mb-2.5" style="background:rgba(148,163,184,.12)">'+mixBar+'</div>'
   +'<div class="flex flex-wrap gap-2">'+top.map(chip).join('')+'</div>'
   +(rest.length?'<div id="'+eid+'" class="flex flex-wrap gap-2 mt-2 hidden">'+rest.map(chip).join('')+'</div>'
     +'<button type="button" class="eraMore text-[10.5px] mt-2.5 px-2.5 py-1 rounded border border-slate-700 text-slate-400 hover:border-purple-500 hover:text-purple-300 transition-colors" data-era="'+eid+'" data-n="'+rest.length+'">\u2295 Show all '+evs.length+'</button>':'')
   +'</div>';
 });
 $('#tlEras').innerHTML=header+html;
}
/* ===== Taste Portrait dashboard ===== */
var FAMILY_COLORS={'Sci-Fi':'#67e8f9','Horror':'#f87171','Documentary':'#e2e8f0','Drama':'#cbd5e1','Thriller':'#fbbf24','Mystery / Detective':'#a5b4fc','Crime':'#fb923c','Psychological':'#c084fc','Action / Adventure':'#fb7185','Epic / Historical':'#fcd34d','Fantasy':'#818cf8','Western':'#d97706','Comedy / Satire':'#fde047','Anime / Animated':'#f0abfc','RPG':'#a78bfa','Open World / Survival':'#4ade80','Puzzle / Systems':'#34d399','Romance':'#f472b6','Superhero':'#38bdf8','War':'#a3a3a3','Physics & Cosmology':'#22d3ee','Philosophy & Ideas':'#c4b5fd','Science & Nature':'#86efac','Biography & History':'#a3e635','Literary & Poetry':'#93c5fd','Platformer':'#fb7185','Strategy & Tactics':'#f59e0b','Sports & Music':'#2dd4bf'};
function renderFamilyLens(){
 var el=$('#familyLens');if(!el)return;
 var ps=state.portraitScope||'all';
 var pool=ps==='all'?ALL:ALL.filter(function(x){return x.kind===ps;});
 var rows=GENRE_FAMILIES.map(function(f){
  var name=f[0];var members=pool.filter(function(x){return x.fam.includes(name);});
  if(!members.length)return null;
  var owned=members.filter(function(x){return x.owned;}).length;
  var topGm=Math.max.apply(null,members.map(function(x){return x.gm;}));
  return {name:name,total:members.length,owned:owned,topGm:topGm};
 }).filter(Boolean).sort(function(a,b){return a.name.localeCompare(b.name);});
 el.innerHTML=rows.map(function(r){
  var col=FAMILY_COLORS[r.name]||'#94a3b8';
  var pct=Math.round(r.owned/r.total*100);
  return '<button type="button" class="familyTile text-left p-3 rounded-xl border transition-colors" data-fam="'+esc(r.name)+'" style="border-color:'+col+'2e;background:'+col+'0d" title="Browse '+esc(r.name)+' across all media">'
   +'<div class="flex items-center gap-2"><span class="w-2 h-2 rounded-full shrink-0" style="background:'+col+'"></span><span class="text-[12.5px] font-semibold text-slate-100 leading-tight">'+esc(r.name)+'</span></div>'
   +'<div class="flex items-baseline gap-2 mt-1.5"><span class="text-[18px] font-extrabold tabular-nums" style="color:'+col+'">'+r.total+'</span><span class="text-[10px] text-slate-500">works · '+r.owned+' owned</span></div>'
   +'<div class="mt-1.5 h-1 rounded-full overflow-hidden" style="background:rgba(148,163,184,.15)"><div style="width:'+pct+'%;height:100%;background:'+col+'"></div></div>'
   +'<div class="text-[9.5px] text-slate-500 mt-1">top match <span style="color:#fbbf24">★'+r.topGm+'</span></div>'
   +'</button>';
 }).join('');
}
// --- helper: horizontal bar list (shared by every "most-owned X" / distribution panel) ---
function barList(entries,color,max){
 const mx=max||Math.max(1,...entries.map(e=>e[1]));
 return entries.map(e=>'<div class="flex items-center gap-2"><span class="text-[12px] text-slate-300 w-40 shrink-0 truncate">'+esc(e[0])+'</span>'
  +'<span class="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden"><span class="block h-full rounded-full" style="width:'+(e[1]/mx*100)+'%;background:'+color+'"></span></span>'
  +'<span class="text-[11px] font-bold tabular-nums w-6 text-right" style="color:'+color+'">'+e[1]+'</span></div>').join('');
}
function renderPortrait(){
 renderFamilyLens();
 const owned=ALL.filter(x=>x.owned);
 const films=owned.filter(x=>x.kind==='movie');
 const tv=owned.filter(x=>x.kind==='tv');
 const games=owned.filter(x=>x.kind==='game');
 const books=owned.filter(x=>x.kind==='book');
 // Headline stats, genre center-of-gravity and decade distribution all honor the same medium
 // scope picker -- previously they always summed across every medium at once, so "your" decade
 // distribution or genre gravity was really "your movies + TV + games + books" undifferentiated,
 // with no way to see just e.g. your book-collecting habits in isolation the way Blind Spots
 // already let you scope by medium.
 const ps=state.portraitScope||'all';
 const scoped=ps==='all'?owned:owned.filter(x=>x.kind===ps);
 // --- headline stats ---
 const ownedAvg=scoped.length?Math.round(scoped.reduce((s,x)=>s+x.ovr,0)/scoped.length):0;
 const decadeSpan=(function(){const ys=scoped.map(x=>x.year).filter(y=>y&&y>0);const modern=ys.filter(y=>y>=1900);return modern.length?(Math.min(...modern)+'\u2013'+Math.max(...modern)):(ys.length?Math.min(...ys)+'\u2013'+Math.max(...ys):'\u2014');})();
 // Top creator now scans whichever kind(s) are in scope, not just movies -- someone whose
 // collection is really a TV or book collection previously got either the wrong answer or "\u2014".
 const topCreator=(function(){const c={};scoped.forEach(x=>{if(x.creator)c[x.creator]=(c[x.creator]||0)+1;});const e=Object.entries(c).sort((a,b)=>b[1]-a[1])[0];return e?e[0]:'\u2014';})();
 $('#portraitStats').innerHTML=[
  ['Works owned',scoped.length,'#c4b5fd'],
  ['Avg quality',ownedAvg+' / 100','#4ade80'],
  ['Collection span',decadeSpan,'#22d3ee'],
  ['Top creator',topCreator,'#fbbf24']
 ].map(s=>'<div class="panel p-3 text-center"><div class="text-lg font-extrabold text-slate-50 tabular-nums leading-tight">'+s[1]+'</div><div class="lbl mt-1" style="color:'+s[2]+'">'+s[0]+'</div></div>').join('');
 // --- most-owned creators, one panel per medium (all four now, not just movies/books) ---
 // Only surfacing creators with 2+ owned works reads as broken (a dead "—") for anyone who
 // simply owns one film each from several different directors -- a completely normal collection
 // shape, not an edge case. Keep the >=2 bar as the *preferred* view (it's the more interesting
 // signal when it exists), but fall back to the top owned creators regardless of count so the
 // panel is never misleadingly empty just because nobody has been collected twice yet.
 function topCreatorsOf(list){
  const c={};list.forEach(x=>{if(x.creator)c[x.creator]=(c[x.creator]||0)+1;});
  // Sorted by count desc, so repeat creators naturally lead the list -- take the top 8 straight
  // from that instead of showing ONLY repeats, which previously hid every single-owned creator
  // the moment any one creator reached 2 (e.g. a TV panel with one 2x creator showed just that
  // one name even with seven more single-owned creators that had room to display).
  return Object.entries(c).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,8);
 }
 $('#portraitDirectors').innerHTML=barList(topCreatorsOf(films),'#a78bfa')||'<div class="text-slate-500 text-[12px]">\u2014</div>';
 $('#portraitAuthors').innerHTML=barList(topCreatorsOf(books),'#4ade80')||'<div class="text-slate-500 text-[12px]">\u2014</div>';
 $('#portraitTV').innerHTML=barList(topCreatorsOf(tv),'#22d3ee')||'<div class="text-slate-500 text-[12px]">\u2014</div>';
 $('#portraitGames').innerHTML=barList(topCreatorsOf(games),'#fbbf24')||'<div class="text-slate-500 text-[12px]">\u2014</div>';
 // --- genre center of gravity (owned, by family, scoped) ---
 const gc={};scoped.forEach(x=>(x.fam||[]).forEach(f=>gc[f]=(gc[f]||0)+1));
 $('#portraitGenres').innerHTML=barList(Object.entries(gc).sort((a,b)=>b[1]-a[1]).slice(0,10),'#22d3ee')||'<div class="text-slate-500 text-[12px]">\u2014</div>';
 // --- decade distribution (scoped) ---
 const dd={};let preCount=0;scoped.forEach(x=>{if(x.year&&x.year>0){if(x.year<1900){preCount++;}else{const d=Math.floor(x.year/10)*10;dd[d+'s']=(dd[d+'s']||0)+1;}}});
 let decEntries=Object.keys(dd).sort().map(d=>[d,dd[d]]);
 if(preCount)decEntries=[['Pre-1900',preCount]].concat(decEntries);
 $('#portraitDecades').innerHTML=barList(decEntries,'#fbbf24')||'<div class="text-slate-500 text-[12px]">\u2014</div>';
 // --- vibe center of gravity + physical-format breakdown (both scoped like the stats above) ---
 renderVibeGravity();
 renderFormatBreakdown();
 // --- blind spots (each has its own, independent medium filter -- deliberately not tied to
 // portraitScope, since "what am I missing in X" is a different question from "show me my Y stats") ---
 renderPortraitGaps();
 renderCreatorBlindSpots();
}
// A genre-level blind spot detector already existed (renderPortraitGaps: acclaimed works in
// families you own little of); there was no creator-level equivalent -- a way to see "creators
// you own literally nothing from, whose work actually matches your taste." Different from the
// Collection tab's "creators you collect with more to get" gap finder, which only ever looks at
// creators you already own 2+ works from.
function creatorBlindSpots(){
 var cf=state.creatorGapFilter||'all';
 var scopeAll=cf==='all'?ALL:ALL.filter(function(x){return x.kind===cf;});
 var ownedCreators={};
 scopeAll.filter(function(x){return x.owned;}).forEach(function(x){
  (x.creator||'').split(/,| and | & /).forEach(function(cr){cr=cr.trim();if(cr)ownedCreators[cr]=true;});
 });
 var byCreator={};
 scopeAll.forEach(function(x){
  if(!x.creator)return;
  x.creator.split(/,| and | & /).forEach(function(cr){
   cr=cr.trim();if(cr.length<3||ownedCreators[cr])return;
   (byCreator[cr]=byCreator[cr]||{creator:cr,kind:x.kind,works:[]}).works.push(x);
  });
 });
 /* Ranked on their best work AND on how much else of theirs would be worth having. Sorting on the
    single best title alone treated a director with one 88 and nothing else as exactly the same
    size of gap as one with an 88 and four more in the 80s -- and the second is plainly the bigger
    thing to be missing. Depth is deliberately capped (it tops out around +4.5) so a prolific
    creator cannot outrank a genuinely stronger one on volume alone. */
 return Object.values(byCreator)
  .map(function(c){
   var ranked=c.works.slice().sort(function(a,b){return b.gm-a.gm;});
   var strong=ranked.filter(function(w){return w.gm>=78;}).length;
   return {creator:c.creator,kind:c.kind,n:c.works.length,top:ranked[0],
     score:ranked[0].gm+Math.min(3,strong-1)*1.5};
  })
  .filter(function(r){return r.top.gm>=80;})
  .sort(function(a,b){return (b.score-a.score)||(b.top.gm-a.top.gm);})
  .slice(0,12);
}
function renderCreatorBlindSpots(){
 var el=$('#creatorBlindSpots');if(!el)return;
 var rows=creatorBlindSpots();
 el.innerHTML=rows.map(function(r){var k=KM[r.kind];
  return '<div class="panel p-2.5 goatJump cursor-pointer" data-q="'+esc(r.top.title)+'" title="Open '+esc(r.top.title)+' in the Global Controller">'
   +'<div class="flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span>'
   +'<span class="flex-1 min-w-0 truncate text-[12px] font-semibold text-slate-200">'+esc(r.creator)+'</span>'
   +'<span class="text-[11px] font-bold tabular-nums" style="color:#fbbf24">\u2605'+r.top.gm+'</span></div>'
   +'<div class="text-[10px] text-slate-500 mt-1 ml-3.5 truncate">'+esc(k.label)+' \u00b7 start with '+esc(r.top.title)+(r.n>1?' \u00b7 '+r.n+' works on ledger':'')+'</div></div>';
 }).join('')||'<div class="text-slate-500 text-[12px]">No strong-matching creators outside your collection right now.</div>';
}
function renderPortraitGaps(){
 const owned=ALL.filter(x=>x.owned);
 const gf=state.gapFilter||'all';
 // Scope the "thin family" analysis to the selected medium so gaps are medium-relevant.
 const scopeAll=gf==='all'?ALL:ALL.filter(x=>x.kind===gf);
 const scopeOwned=gf==='all'?owned:owned.filter(x=>x.kind===gf);
 const famOwned={};scopeOwned.forEach(x=>(x.fam||[]).forEach(f=>famOwned[f]=(famOwned[f]||0)+1));
 const allFams={};scopeAll.forEach(x=>(x.fam||[]).forEach(f=>allFams[f]=true));
 const thin=Object.keys(allFams).filter(f=>(famOwned[f]||0)<=2);
 const seen={};
 /* A blind spot is only useful as a suggestion if it is somewhere you would actually go. Ranking
    these by `ovr` handed back whatever the critics rated highest in each thin family regardless of
    whether it had anything to do with the person looking at it -- the one screen in the app
    entirely about a particular person's taste, answered without consulting it. Ranked by match
    now, with critical standing as the tie-break, so the twelve shown are the twelve openings into
    an under-covered family that this profile is most likely to want. Anything already tiered or
    already rated is dropped: a work you have judged is not a blind spot, whatever you decided. */
 const gaps=scopeAll.filter(x=>!x.owned&&!x.goat&&!x.silver&&!x.bronze&&x.myRating==null&&!wlDone(x.id)&&(x.fam||[]).some(f=>thin.includes(f)))
   .sort((a,b)=>(b.gm-a.gm)||(b.ovr-a.ovr))
   .filter(x=>{if(seen[x.title])return false;seen[x.title]=1;return true;})
   .slice(0,12);
 $('#portraitGaps').innerHTML=gaps.map(x=>{const k=KM[x.kind];const thinFam=(x.fam||[]).find(f=>thin.includes(f))||'';
  return '<div class="panel p-2.5 goatJump cursor-pointer" data-q="'+esc(x.title)+'" title="Open in Global Controller"><div class="flex items-center gap-2"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span>'
   +'<span class="flex-1 min-w-0 truncate text-[12px] text-slate-200">'+esc(x.title)+' <span class="text-slate-500 text-[10px]">'+x.year+'</span></span>'
   +'<span class="text-[11px] font-bold tabular-nums" style="color:#fbbf24" title="Your GOAT Match">\u2605'+x.gm+'</span></div>'
   +(thinFam?'<div class="text-[10px] text-slate-500 mt-1 ml-3.5 truncate">'+esc(k.label)+' \u00b7 '+esc(thinFam)+'</div>':'')+'</div>';}).join('')
   ||'<div class="text-slate-500 text-[12px]">No significant blind spots in this category \u2014 your collection covers it well.</div>';
}
/* ===== Franchise / Series grouping ===== */
// SERIES_DEFS (the curated series list) lives in data/series.js.
// Reverse lookup for the recommendations' one-per-franchise rule (recFranchise), which needs a
// work's place in its curated series: kind+'|'+title -> series name. The franchise chip and the
// franchise filter use franchiseOf() below instead.
const SERIES_BY_TITLE=new Map();
SERIES_DEFS.forEach(function(d){d.members.forEach(function(t){SERIES_BY_TITLE.set(d.kind+'|'+t,d.name);});});
// The first build of the generated recs: the earliest point it can run, since recFranchise()'s
// one-per-franchise rule needs the curated series above.
rebuildGeneratedRecs();
/* Which franchise a work belongs to -- the one answer behind both a card's franchise chip and the
   Global Controller's "Franchise / series" and "Standalone only" toggles, so the chip is on exactly
   the works the filter counts, and names what they belong to. (The two used to be separate: the
   chip read only the curated list, so Blade Runner, Avatar and even The Matrix counted as franchise
   for the filter but showed no chip.) A work belongs to a franchise when any of these holds, first
   match naming it:
   - the curated SERIES_DEFS list above names it (or it is the work a curated series is named for);
   - it shares a title root with another work of the same medium -- the seriesTitleRoot clustering
     Collection's series view uses, which catches Mass Effect 2, Deadpool 2 and Star Trek: Voyager.
     franchiseRoot() also drops a leading "The" and X-based Roman numerals (Final Fantasy X/XV/XVI),
     which seriesTitleRoot leaves on;
   - FRANCHISE_EXTRA below names it.
   Both automatic rules only ever look at titles, so they miss sequels and spin-offs whose titles
   share nothing (Better Call Saul, Words of Radiance, Glass Onion) and they can't see across media
   (Andor and the Star Wars films). FRANCHISE_EXTRA is the hand-checked list for those, with one
   rule: a work goes in when it is a sequel, prequel, spin-off, numbered or named entry of a series,
   or a shared-universe entry, AND the series has another entry in the ledger -- or the work is
   plainly not a first entry (Dishonored 2, Seize the Night). A one-off adaptation of a standalone
   book is not a franchise, so The Martian stays standalone. Every title here must exist in the
   corpus; initApp's integrity assert fails on one that doesn't, so a rename can't silently drop it.
   NOT_A_SERIES holds the franchiseRoot keys that cluster by coincidence (Apollo 11 and Apollo 13,
   Invisible Man and The Invisible Man) or pair an original with its retelling (Beowulf and
   Headley's translation). NOT_A_FRANCHISE (data/series.js) holds
   the curated groups that are a reading shelf rather than a franchise (Sagan's nonfiction).
   A curated series is named as FRANCHISE_LABEL says; a title-root cluster takes the name of any of
   its members' curated or listed franchise (Mad Max: Fury Road joins "Mad Max"), else the shared
   title with its subtitle and number dropped (Blade Runner 2049 -> "Blade Runner").
   The corpus never changes after boot, so the lookup is built once, on first use. */
// FRANCHISE_EXTRA (the hand-checked franchise list) lives in data/series.js.
const NOT_A_SERIES=new Set(['movie|apollo','movie|mother','book|beowulf','book|babel','book|jungle','book|invisible man','book|hunger']);
const FRANCHISE_KIND={m:'movie',t:'tv',g:'game',b:'book'};
function franchiseRoot(t){return seriesTitleRoot(t.replace(/^the\s+/i,'')).replace(/\s+[ivx]+$/,'').trim();}
// A title as a franchise name: its subtitle, volume/part and trailing number dropped.
function franchiseTitleName(t){return t.replace(/\s*[:\u2013\u2014].*$/,'').replace(/\s+(part|vol\.?|volume|book|season|chapter)\b.*$/i,'').replace(/\s+(\d+|[IVX]+)$/,'').trim();}
let FRANCHISE_NAME=null;
function franchiseOf(it){
 if(!FRANCHISE_NAME){
  FRANCHISE_NAME=new Map();
  const label=n=>FRANCHISE_LABEL[n]||n;
  const listed=new Map();
  SERIES_DEFS.forEach(d=>{if(NOT_A_FRANCHISE.has(d.name))return;const n=label(d.name);d.members.concat(d.name).forEach(t=>{const k=d.kind+'|'+t;if(!listed.has(k))listed.set(k,n);});});
  FRANCHISE_EXTRA.forEach(g=>g[1].forEach(e=>{const k=FRANCHISE_KIND[e[0]]+'|'+e.slice(2);if(!listed.has(k))listed.set(k,label(g[0]));}));
  const clusters=new Map();
  ALL.forEach(x=>{const r=franchiseRoot(x.title);if(r.length<4||NOT_A_SERIES.has(x.kind+'|'+r))return;const k=x.kind+'|'+r;if(!clusters.has(k))clusters.set(k,[]);clusters.get(k).push(x);});
  ALL.forEach(x=>{const n=listed.get(x.kind+'|'+x.title);if(n)FRANCHISE_NAME.set(x.id,n);});
  clusters.forEach(xs=>{
   if(xs.length<2)return;
   const known=xs.map(x=>FRANCHISE_NAME.get(x.id)).find(Boolean);
   let name=known;
   if(!name){const tally=new Map();xs.forEach(x=>{const n=franchiseTitleName(x.title);tally.set(n,(tally.get(n)||0)+1);});
    name=[...tally].sort((a,b)=>(b[1]-a[1])||(a[0].length-b[0].length))[0][0];}
   xs.forEach(x=>{if(!FRANCHISE_NAME.has(x.id))FRANCHISE_NAME.set(x.id,name);});
  });
 }
 return FRANCHISE_NAME.get(it.id)||null;
}
function inFranchise(it){return !!franchiseOf(it);}
// "How you own it" -- physFormat is already tracked per owned movie/TV/book (games are digital-only
// and carry no physFormat), so this is a pure readout of existing data, scoped like the other
// portraitScope-aware panels.
function renderFormatBreakdown(){
 var el=$('#portraitFormats');if(!el)return;
 var ps=state.portraitScope||'all';
 var scoped=ALL.filter(function(x){return x.owned&&x.physFormat&&(ps==='all'||x.kind===ps);});
 var fc={};scoped.forEach(function(x){fc[x.physFormat]=(fc[x.physFormat]||0)+1;});
 var entries=Object.entries(fc).sort(function(a,b){return b[1]-a[1];});
 el.innerHTML=barList(entries,'#38bdf8')||'<div class="text-slate-500 text-[12px]">'+(ps==='game'?'Games are digital — no physical formats to show.':'—')+'</div>';
}
// Vibe center of gravity -- the mood/vibe counterpart to the existing genre center of gravity
// panel, using it.vibe which every item already carries.
function renderVibeGravity(){
 var el=$('#portraitVibes');if(!el)return;
 var ps=state.portraitScope||'all';
 var owned=ALL.filter(function(x){return x.owned;});
 var scoped=ps==='all'?owned:owned.filter(function(x){return x.kind===ps;});
 var vc={};scoped.forEach(function(x){if(x.vibe)vc[x.vibe]=(vc[x.vibe]||0)+1;});
 var entries=Object.entries(vc).sort(function(a,b){return b[1]-a[1];}).slice(0,10);
 el.innerHTML=barList(entries,'#f0abfc')||'<div class="text-slate-500 text-[12px]">—</div>';
}
function formatRank(fmt){
 if(!fmt)return 0;var f=fmt.toLowerCase();
 if(f.indexOf('4k')>=0||f.indexOf('uhd')>=0)return 4;
 if(f.indexOf('blu')>=0||f.indexOf('bd')>=0)return 3;
 if(f.indexOf('hardcover')>=0)return 3;
 if(f.indexOf('dvd')>=0)return 2;
 if(f.indexOf('paperback')>=0)return 2;
 if(f.indexOf('box')>=0)return 3;
 return 1;
}
function collectionGaps(){
 // Auto-detect collection gaps: (A) creators you collect where strong works sit unowned,
 // (B) same-root franchise/series entries you're missing. Honors the medium segment filter.
 var cs=state.collSeg||'all';
 var owned=ALL.filter(function(x){return x.owned&&(cs==='all'||x.kind===cs);});
 var out={creators:[],series:[]};
 // (A) Creators you own 2+ from, with unowned high-match works available
 var byCreator={};
 owned.forEach(function(x){if(!x.creator)return;x.creator.split(/,| and | & /).forEach(function(cr){cr=cr.trim();if(cr.length<3)return;(byCreator[cr]=byCreator[cr]||[]).push(x);});});
 Object.keys(byCreator).forEach(function(cr){
  if(byCreator[cr].length<2)return; // you "collect" this creator
  var missing=ALL.filter(function(x){return !x.owned&&(cs==='all'||x.kind===cs)&&x.creator&&x.creator.indexOf(cr)>=0;})
    .sort(function(a,b){return (b.gm-a.gm)||(b.ovr-a.ovr);});
  if(!missing.length)return;
  out.creators.push({creator:cr,ownedN:byCreator[cr].length,missing:missing.slice(0,5),topGm:missing[0].gm});
 });
 /* Ordering purely by how many of a creator you own put the person you collect hardest at the top
    even when everything still missing from them is weak, and buried a creator you own two of with
    a 95 behind them. Both halves matter, so both are in the sort: how clearly you collect this
    creator (with diminishing returns past a handful -- owning twelve is not twice the signal of
    owning six) and how strong the best thing you are missing actually is. */
 out.creators.forEach(function(c){c.score=c.topGm+Math.min(6,c.ownedN)*2.5;});
 out.creators.sort(function(a,b){return (b.score-a.score)||(b.topGm-a.topGm)||(b.ownedN-a.ownedN);});
 out.creators=out.creators.slice(0,10);
 // (B) Same-root franchise gaps: cluster by a normalized title root (before ':' or a number)
 function root(t){return t.toLowerCase().replace(/[:\-\u2013].*$/,'').replace(/\b(part|vol|volume|book)\b.*$/,'').replace(/\b(i{1,3}|iv|v|vi{0,3}|\d+)\b\s*$/,'').replace(/[^a-z0-9 ]/g,'').trim();}
 var byRoot={};
 ALL.forEach(function(x){if(cs!=='all'&&x.kind!==cs)return;var r=root(x.title);if(r.length<4)return;(byRoot[r]=byRoot[r]||[]).push(x);});
 Object.keys(byRoot).forEach(function(r){
  var grp=byRoot[r];if(grp.length<2)return;
  var own=grp.filter(function(x){return x.owned;});
  var miss=grp.filter(function(x){return !x.owned;});
  if(!own.length||!miss.length)return; // own some, missing some = a real gap
  out.series.push({root:r,name:own[0].title.split(/[:\-\u2013]/)[0].trim(),kind:own[0].kind,ownedN:own.length,total:grp.length,missing:miss.sort(function(a,b){return (a.year||0)-(b.year||0);}).slice(0,6)});
 });
 out.series.sort(function(a,b){return (b.ownedN-a.ownedN)||(a.missing.length-b.missing.length);});
 out.series=out.series.slice(0,12);
 return out;
}
function collectionGapsHTML(){
 var g=collectionGaps();
 if(!g.creators.length&&!g.series.length)return '';
 var html='<div class="panel p-4 mb-4 mt-6"><div class="flex items-center gap-2 flex-wrap"><h3 class="text-base font-bold" style="color:#c084fc">🧩 Collection Intelligence \u2014 Gaps</h3>'
  +'<span class="text-[11px] text-slate-500 ml-auto">what your shelf is missing</span></div>'
  +'<p class="text-[11px] text-slate-500 mt-1.5 max-w-3xl">Series you\u2019ve started but haven\u2019t finished, and creators you clearly collect with acclaimed works still unowned \u2014 all drawn from the ledger.</p></div>';
 if(g.series.length){
  html+='<div class="mb-2 text-[11px] uppercase tracking-[.14em] text-slate-500">\u25e6 Franchise / series gaps</div><div class="space-y-2 mb-5">';
  g.series.forEach(function(sg){
   var k=KM[sg.kind];
   html+='<div class="panel p-3"><div class="flex items-center gap-2 mb-1"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span>'
    +'<span class="text-[12.5px] font-semibold text-slate-100">'+esc(sg.name)+'</span>'
    +'<span class="text-[10px] text-slate-500">own '+sg.ownedN+' of '+sg.total+'</span></div>'
    +'<div class="flex flex-wrap gap-1.5">'+sg.missing.map(function(x){return '<span class="text-[10.5px] px-2 py-0.5 rounded goatJump cursor-pointer" data-q="'+esc(x.title)+'" style="background:#1e293b;color:#cbd5e1" title="'+esc(x.creator||'')+' \u2014 open in Global Controller">\u25e6 '+esc(x.title)+' <span style="color:#fbbf24">\u2605'+x.gm+'</span></span>';}).join('')+'</div></div>';
  });
  html+='</div>';
 }
 if(g.creators.length){
  html+='<div class="mb-2 text-[11px] uppercase tracking-[.14em] text-slate-500">\u25c8 Creators you collect \u2014 acclaimed works you\u2019re missing</div><div class="space-y-2">';
  g.creators.forEach(function(cg){
   var k=KM[cg.missing[0].kind];
   html+='<div class="panel p-3"><div class="flex items-center gap-2 mb-1">'
    +'<span class="text-[12.5px] font-semibold" style="color:'+k.c+'">'+esc(cg.creator)+'</span>'
    +'<span class="text-[10px] text-slate-500">you own '+cg.ownedN+'</span></div>'
    +'<div class="flex flex-wrap gap-1.5">'+cg.missing.map(function(x){var kk=KM[x.kind];return '<span class="text-[10.5px] px-2 py-0.5 rounded goatJump cursor-pointer" data-q="'+esc(x.title)+'" title="Open in Global Controller" style="background:#1e293b;color:#cbd5e1">'+esc(x.title)+' <span style="color:'+kk.c+'">'+kk.label+'</span> <span style="color:#fbbf24">\u2605'+x.gm+'</span></span>';}).join('')+'</div></div>';
  });
  html+='</div>';
 }
 return html;
}
function renderUpgradeAudit(){
 var owned=ALL.filter(x=>x.owned&&x.kind!=='game');
 var cs=state.collSeg||'all';
 if(cs!=='all')owned=owned.filter(x=>x.kind===cs);
 // An upgrade candidate = owned, and suggested best edition ranks higher than what you own.
 var cands=[];
 owned.forEach(function(x){
  var f=suggestedFormat(x);if(!f)return;
  var have=formatRank(x.physFormat),want=formatRank(f.fmt);
  if(want>have){
   // upgrade value: how much the format matters for THIS work (visual/craft driven) + quality
   var matter;
   if(x.kind==='movie'||x.kind==='tv'){var cine=(x.fid&&x.fid[2])?x.fid[2][1]:x.tech;var trans=(x.fid&&x.fid[0])?x.fid[0][1]:x.tech;matter=Math.max(cine,trans,x.awe||0);}
   else if(x.kind==='book'){matter=Math.max(x.crit||0,x.aud||0);}
   else matter=x.ovr;
   var mv=matter>10?matter:matter*10;var ov=x.ovr>10?x.ovr:x.ovr*10;var value=Math.min(100,Math.round((mv*0.6+ov*0.3+(want-have)*8)*10)/10);
   cands.push({x:x,from:x.physFormat,to:f.fmt,why:f.why,value:value,gap:want-have});
  }
 });
 cands.sort((a,b)=>b.value-a.value);
 var el=$('#collUpgrade');
 var head='<div class="panel p-4 mb-4"><div class="flex items-center gap-2 flex-wrap"><h3 class="text-base font-bold" style="color:#7dd3fc">\u2b06 Format Upgrade Audit</h3>'
  +'<span class="text-[11px] text-slate-500 ml-auto">'+cands.length+' worth upgrading</span></div>'
  +'<p class="text-[11px] text-slate-500 mt-1.5 max-w-3xl">Titles you own where a better edition would meaningfully improve the experience \u2014 ranked by how much the upgrade matters for that specific work.</p></div>';
 if(cs==='game'){el.innerHTML=head+'<div class="panel p-6 text-center text-slate-500 text-sm">Games aren\u2019t tracked for format upgrades \u2014 most are digital, so there\u2019s no physical edition to audit. \u2b06 Switch to Film / TV / Books above.</div>'+collectionGapsHTML();return;}
 if(!cands.length){el.innerHTML=head+'<div class="panel p-6 text-center text-slate-500 text-sm">Nothing to upgrade in this category \u2014 you own the best editions. \u2728</div>'+collectionGapsHTML();return;}
 var rows=cands.map(function(c,i){
  var k=KM[c.x.kind];
  var band=c.value>=88?'#4ade80':c.value>=78?'#fbbf24':'#94a3b8';
  // Mobile-first: title row on top (full width, wraps), then a transition/value row beneath.
  return '<div class="panel p-3">'
   +'<div class="flex items-start gap-2.5">'
   +'<div class="text-[12px] font-bold tabular-nums w-5 text-center shrink-0 mt-0.5" style="color:'+band+'">'+(i+1)+'</div>'
   +'<span class="w-2 h-2 rounded-full shrink-0 mt-1.5" style="background:'+k.c+'"></span>'
   +'<div class="flex-1 min-w-0">'
   +'<div class="text-[13px] text-slate-100 font-semibold leading-snug">'+esc(c.x.title)+' <span class="text-slate-500 text-[10px] font-normal">'+c.x.year+'</span> <span class="chip" style="color:'+k.c+';border-color:'+k.c+'44;font-size:8.5px;padding:1px 6px">'+k.label+'</span></div>'
   +'<div class="text-[11px] text-slate-400 mt-1 leading-relaxed">'+esc(c.why)+'</div>'
   +'<div class="flex items-center flex-wrap gap-2 mt-2">'
   +'<span class="text-[10.5px] px-2 py-1 rounded" style="background:#1e293b;color:#cbd5e1">'+esc(c.from||'\u2014')+'</span>'
   +'<span style="color:'+band+';font-weight:700">\u2192</span>'
   +'<span class="text-[10.5px] px-2 py-1 rounded font-semibold" style="background:'+band+'22;color:'+band+'">'+esc(c.to)+'</span>'
   +'<span class="ml-auto flex items-baseline gap-1"><span class="text-[15px] font-extrabold tabular-nums" style="color:'+band+'">'+c.value+'</span><span class="lbl" style="color:'+band+'">value</span></span>'
   +'</div>'
   +'</div>'
   +'</div>'
   +'</div>';
 }).join('');
 el.innerHTML=head+'<div class="space-y-2">'+rows+'</div>'+collectionGapsHTML();
}
function renderCollectionShelf(){
 var owned=ALL.filter(x=>x.owned);
 var cs=state.collSeg||'all';
 if(cs!=='all')owned=owned.filter(x=>x.kind===cs);
 var searchQ=(state.collSearchQ||'').trim().toLowerCase();
 if(searchQ){var sm=worksMatching(searchQ);if(sm)owned=owned.filter(function(x){return sm.has(x.id);});}
 // Group into shelves by medium; each item is a spine whose height/color reflect the work.
 var groups=[['movie','Films'],['tv','Series'],['book','Books'],['game','Games']];
 var html='<p class="text-[11px] text-slate-500 mb-3">Your physical collection as a shelf \u2014 spine height reflects quality, colour marks the medium. Hover a spine for the title.</p>';
 groups.forEach(function(g){
  var items=owned.filter(x=>x.kind===g[0]).sort(collSortFn());
  if(!items.length)return;
  var k=KM[g[0]];
  // shelf
  html+='<div class="mb-5"><div class="flex items-center gap-2 mb-1.5"><span class="lbl" style="color:'+k.c+'">'+esc(g[1])+'</span><span class="text-[10px] text-slate-500">'+items.length+' on the shelf</span></div>';
  html+='<div class="relative rounded-t-sm px-2 pt-3 pb-0 flex items-end gap-[3px] flex-wrap" style="background:linear-gradient(180deg,#0b0f19,#0d1220);min-height:120px">';
  items.forEach(function(x){
   var q=Math.max(60,Math.min(100,x.ovr));
   var hgt=70+(q-60)*1.6; // 70-134px
   var hue=x.gm; // subtle brightness by taste match
   var goldRing=x.goat?'box-shadow:0 0 6px #fcd34d,inset 0 0 0 1px #fcd34d;':'';
   var lbl=esc(x.title);
   var initials=(x.title||'').split(' ').filter(w=>/[A-Za-z0-9]/.test(w[0])).slice(0,3).map(w=>w[0]).join('');
   html+='<div class="group relative cursor-pointer goatJump" data-q="'+esc(x.title)+'" style="width:16px;height:'+hgt+'px;border-radius:2px 2px 0 0;background:linear-gradient(180deg,'+k.c+'ee,'+k.c+'99);'+goldRing+'" title="'+lbl+' ('+x.year+')'+(x.physFormat?' \u00b7 '+esc(x.physFormat):'')+' \u2014 open in Global Controller">'
    +'<span class="absolute inset-0 flex items-center justify-center text-[7px] font-bold text-black/60" style="writing-mode:vertical-rl;transform:rotate(180deg);letter-spacing:0.5px">'+esc(initials)+'</span>'
    +'</div>';
  });
  // shelf board
  html+='</div><div style="height:8px;background:linear-gradient(180deg,#3a2a1a,#241a10);border-radius:0 0 3px 3px;box-shadow:0 4px 8px rgba(0,0,0,0.4)"></div></div>';
 });
 if(owned.length===0)html+='<div class="panel p-6 text-center text-slate-500 text-sm">'+(searchQ?'Nothing on the shelf matches “'+esc(state.collSearchQ.trim())+'”.':'No owned items in this category.')+'</div>';
 $('#collShelf').innerHTML=html;
}
// Shared by both the hand-curated SERIES_DEFS list and the auto-detected franchises below --
// same card shape either way, so a TV or game franchise reads identically to a curated movie/book
// trilogy instead of looking like a bolted-on second system.
function seriesCardHTML(k,name,ownedMembers,missing,total,complete){
 var pct=Math.round(ownedMembers.length/total*100);
 var rows=ownedMembers.slice().sort((a,b)=>(a.year||0)-(b.year||0)).map(x=>
  '<div class="flex items-center gap-2 py-1 goatJump cursor-pointer rounded px-1 -mx-1 hover:bg-slate-800/30" data-q="'+esc(x.title)+'" title="Open '+esc(x.title)+' in the Global Controller"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span>'
  +'<span class="flex-1 min-w-0 truncate text-[12px] text-slate-200">'+esc(x.title)+' <span class="text-slate-500 text-[10px]">'+x.year+'</span></span>'
  +'<span class="text-[10px] text-emerald-400">\u2713 '+esc(x.physFormat||'owned')+'</span>'
  +'<span class="text-[11px] font-bold tabular-nums ml-1" style="color:'+k.c+'">'+x.ovr+'</span></div>').join('');
 var missingHTML=missing.length?'<div class="mt-2 pt-2 border-t border-slate-800/70"><div class="text-[10px] text-amber-400/80 mb-1">To complete \u2014 in ledger, not owned:</div>'
  +missing.map(x=>'<div class="text-[11px] text-slate-400 truncate goatJump cursor-pointer rounded px-1 -mx-1 hover:bg-slate-800/30 hover:text-slate-200" data-q="'+esc(x.title)+'" title="Open '+esc(x.title)+' in the Global Controller">\u25e6 '+esc(x.title)+'</div>').join('')+'</div>':'';
 return '<div class="panel p-4"><div class="flex items-center justify-between gap-2 mb-2">'
  +'<div class="lbl" style="color:'+k.c+'">'+k.label+' \u00b7 '+esc(name)+'</div>'
  +'<div class="text-[11px] font-bold tabular-nums '+(complete?'text-emerald-400':'text-slate-400')+'">'+ownedMembers.length+' / '+total+(complete?' \u2713 complete':'')+'</div></div>'
  +'<div class="h-1.5 rounded-full bg-slate-800 overflow-hidden mb-3"><div class="h-full rounded-full" style="width:'+pct+'%;background:'+(complete?'#34d399':k.c)+'"></div></div>'
  +rows+missingHTML+'</div>';
}
// Same normalized-title-root clustering already used by collectionGaps() below, for the same
// reason: TV shows and games get zero entries in the hand-curated SERIES_DEFS list (it only
// covers movies and books), so franchises like a TV series' seasons or a game trilogy never
// grouped here at all. Auto-detecting fills that gap instead of hand-curating two more lists.
function seriesTitleRoot(t){return t.toLowerCase().replace(/[:\-\u2013].*$/,'').replace(/\b(part|vol|volume|book|season)\b.*$/,'').replace(/\b(i{1,3}|iv|v|vi{0,3}|\d+)\b\s*$/,'').replace(/[^a-z0-9 ]/g,'').trim();}
function renderCollectionSeries(){
 const cs=state.collSeg||'all';
 const q=(state.collSearchQ||'').trim().toLowerCase(),qm=worksMatching(q);
 // Keyed by kind+title, not title alone: a book and its film adaptation share a title often
 // enough that a title-only map silently resolved a book series' member to the movie record
 // (and then reported it unowned because the disc isn't on the shelf).
 const byKindTitle=new Map(ALL.map(x=>[x.kind+'|'+x.title,x]));
 const byId2={get:function(t){return byKindTitle.get(SERIES_LOOKUP_KIND+'|'+t);}};
 let SERIES_LOOKUP_KIND='movie';
 // Build series cards: only show series where you own >=2, honoring the medium filter.
 const cards=[];
 SERIES_DEFS.forEach(def=>{
  if(cs!=='all'&&def.kind!==cs) return;
  SERIES_LOOKUP_KIND=def.kind;
  const ownedMembers=def.members.map(t=>byId2.get(t)).filter(x=>x&&x.owned);
  const hasBox=def.boxSet&&(function(){const b=byId2.get(def.boxSet);return b&&b.owned;})();
  if(ownedMembers.length<2&&!hasBox) return; // only meaningful multi-item series (or a complete box set)
  if(q&&!textMatchesQuery(def.name,q)&&!ownedMembers.some(x=>qm&&qm.has(x.id)))return;
  const k=KM[def.kind];
  const missing=hasBox?[]:def.members.map(t=>byId2.get(t)).filter(x=>x&&!x.owned);
  const complete=hasBox||ownedMembers.length>=def.total;
  const effOwned=hasBox?def.members.map(t=>byId2.get(t)).filter(Boolean):ownedMembers;
  cards.push({kind:def.kind,pct:Math.round((hasBox?def.total:ownedMembers.length)/def.total*100),name:def.name,html:seriesCardHTML(k,def.name,hasBox?effOwned:ownedMembers,missing,def.total,complete)});
 });
 const curatedTitles=new Set(SERIES_DEFS.flatMap(d=>d.members.concat(d.boxSet?[d.boxSet]:[]).map(t=>d.kind+'|'+t)));
 // Auto-detected franchises. Originally tv/game only -- but the curated list covers a handful of
 // movie and book series and nothing else, so a film or book franchise outside it never grouped
 // at all. Same conservative rule for every medium: skip anything the curated list already owns,
 // require a shared title root of real length, and require two or more owned entries.
 ['movie','tv','book','game'].forEach(function(kind){
  if(cs!=='all'&&cs!==kind)return;
  const byRoot={};
  ALL.forEach(function(x){if(x.kind!==kind||curatedTitles.has(x.kind+'|'+x.title))return;const r=seriesTitleRoot(x.title);if(r.length<4)return;(byRoot[r]=byRoot[r]||[]).push(x);});
  Object.keys(byRoot).forEach(function(r){
   const grp=byRoot[r];
   const ownedMembers=grp.filter(function(x){return x.owned;});
   if(ownedMembers.length<2)return;
   const name=grp[0].title.split(/[:\-\u2013]/)[0].trim();
   if(q&&!textMatchesQuery(name,q)&&!ownedMembers.some(x=>qm&&qm.has(x.id)))return;
   const missing=grp.filter(function(x){return !x.owned;});
   const k=KM[kind];
   cards.push({kind:kind,pct:Math.round(ownedMembers.length/grp.length*100),name:name,html:seriesCardHTML(k,name,ownedMembers,missing,grp.length,ownedMembers.length>=grp.length)});
  });
 });
 // Group the cards by medium first (same Films / Series / Books / Games order the Collection's
 // format view uses), then alphabetically inside each -- so film franchises don't interleave with
 // book series just because of where their names fall in the alphabet.
 const kindRank=k=>{const i=COLL_MEDIA.findIndex(m=>m[0]===k);return i<0?99:i;};
 cards.sort((a,b)=>(kindRank(a.kind)-kindRank(b.kind))||a.name.localeCompare(b.name));
 const el=$('#collSeries');
 if(!cards.length){el.innerHTML='<div class="panel p-6 text-center text-slate-500 text-sm">'+(q?'No series match \u201c'+esc(state.collSearchQ.trim())+'\u201d.':'No multi-item series in this category yet. Own two or more from a franchise to see it grouped here.')+'</div>';return;}
 el.innerHTML='<p class="text-[11px] text-slate-500 mb-1">Your collection grouped by franchise \u2014 completion at a glance. \u25e6 marks entries in the ledger you don\u2019t yet own.</p>'+cards.map(c=>c.html).join('');
}
/* ===== Collection, grouped medium -> format =====
   The flat "one bucket per format" list mixed 4K discs and Hardcovers into one alphabet of
   groups, so a shelf of films and a shelf of books read as the same undifferentiated stream.
   Now the medium is the outer grouping (Films / Series / Books / Games) and the edition is the
   inner one, with BOTH levels collapsible -- collapse Books to skim the discs, or open Books and
   collapse Hardcover to see just the paperbacks. Games have no physical edition worth tracking
   (most are digital), so they stay a single flat list rather than growing a fake format tier. */
const COLL_MEDIA=[['movie','Films'],['tv','Series'],['book','Books'],['game','Games']];
// Per-medium edition order: best/most-prized edition first, so the top of an open medium is the
// part of the shelf you're proudest of. "Not set" is appended last by the renderer.
function collFormatOrder(kind){
 if(kind==='game')return [];
 if(kind==='book')return ['Hardcover','Paperback','Box Set'];
 return ['4K','Blu-ray','DVD','Box Set'];
}
const COLL_NO_FORMAT='Format not set';
/* Which sections are open is a UI preference, not profile data, so it lives in its own
   localStorage key rather than riding the profile blob out to every export and cloud sync.
   Default is open: a first visit shows the whole collection, and collapsing is opt-in. */
let COLL_OPEN={};
try{COLL_OPEN=JSON.parse(localStorage.getItem('omniLedgerCollOpen')||'{}')||{};}catch(e){COLL_OPEN={};}
function collIsOpen(key){return COLL_OPEN[key]!==false;}
function collSetOpen(key,open){
 if(open)delete COLL_OPEN[key];else COLL_OPEN[key]=false;
 try{localStorage.setItem('omniLedgerCollOpen',JSON.stringify(COLL_OPEN));}catch(e){console.warn('omniLedgerCollOpen failed',e);}
}
function collSetAllOpen(open){
 if(open){COLL_OPEN={};}
 else{$$('#collFormats details[data-ck]').forEach(function(d){COLL_OPEN[d.dataset.ck]=false;});}
 try{localStorage.setItem('omniLedgerCollOpen',JSON.stringify(COLL_OPEN));}catch(e){console.warn('omniLedgerCollOpen failed',e);}
 $$('#collFormats details[data-ck]').forEach(function(d){d.open=open;});
}
// The same ☆ Rate / ★ N.N control tierRowHTML puts on every Global Controller card -- same classes,
// same data-act="rate" dispatch (handleProfileEditClick -> openRateGate), same popup. Rating
// something from the Collection updates the exact same PERSONAL_PROFILE.ratings field, so it shows
// up back in the Global Controller (and everywhere else) immediately, nothing separate to keep in
// sync.
function collRateBtnHTML(x){
 var rv=x.myRating;
 return (typeof rv==='number')
  ?'<button type="button" class="profEditBtn rateBtn rated shrink-0" data-act="rate" data-id="'+x.id+'" title="Your rating: '+rv.toFixed(1)+'/10 — click to change">★ '+rv.toFixed(1)+'</button>'
  :'<button type="button" class="profEditBtn rateBtn shrink-0" data-act="rate" data-id="'+x.id+'" title="Rate this 0–10 — entirely optional, click to add">☆ Rate</button>';
}
function collItemCardHTML(x,col){
 const k=KM[x.kind];
 // The whole card jumps to Global Controller (same as every other cross-linked row in the app);
 // the format buttons inside stop propagation, so picking an edition never navigates away.
 return '<div class="panel p-2.5 flex items-center gap-2.5 goatJump cursor-pointer hover:border-slate-600 transition-colors group" data-q="'+esc(x.title)+'" title="Open '+esc(x.title)+' in the Global Controller">'
  +'<div class="w-1 self-stretch rounded" style="background:'+col+'"></div>'
  +'<div class="flex-1 min-w-0"><div class="text-[12px] font-semibold text-slate-100 truncate">'+esc(x.title)+'</div>'
  +'<div class="text-[10px] text-slate-500 truncate">'+x.year+' · '+esc(x.creator)+' · <span style="color:'+k.c+'">'+k.label+'</span></div>'+formatPickerHTML(x)+'</div>'
  +collRateBtnHTML(x)
  +'<button type="button" class="profEditBtn removeItemBtn shrink-0 text-slate-500 hover:text-rose-300 text-[13px] leading-none px-1" data-act="remove-owned" data-id="'+x.id+'" data-kind="'+x.kind+'" data-title="'+esc(x.title)+'" title="Remove from your collection">✕</button>'
  +'</div>';
}
function collCaret(){return '<span class="collCaret text-slate-500 shrink-0">▸</span>';}
function collSortFn(){
 var mode=state.collSort||'az';
 if(mode==='quality')return (a,b)=>b.ovr-a.ovr||a.title.localeCompare(b.title);
 if(mode==='myrating')return (a,b)=>((b.myRating==null?-1:b.myRating)-(a.myRating==null?-1:a.myRating))||a.title.localeCompare(b.title);
 if(mode==='year')return (a,b)=>(b.year||0)-(a.year||0)||a.title.localeCompare(b.title);
 if(mode==='oldest')return (a,b)=>(a.year||0)-(b.year||0)||a.title.localeCompare(b.title);
 return (a,b)=>a.title.localeCompare(b.title);
}
function renderCollection(){
 const owned=ALL.filter(x=>x.owned);
 const cs=state.collSeg||'all';
 const q=(state.collSearchQ||'').trim().toLowerCase(),qm=worksMatching(q);
 const scope=(cs==='all'?owned:owned.filter(x=>x.kind===cs)).filter(x=>!qm||qm.has(x.id));
 const avg=scope.length?Math.round(scope.reduce((s,x)=>s+x.ovr,0)/scope.length):0;
 const topFmt={movie:'4K',tv:'4K',book:'Hardcover'};
 const bestEdition=owned.filter(x=>x.kind!=='game'&&x.physFormat===topFmt[x.kind]).length;
 $('#collStats').innerHTML=[
  ['Total Owned',owned.length],['Films',owned.filter(x=>x.kind==='movie').length],
  ['Series',owned.filter(x=>x.kind==='tv').length],['Games',owned.filter(x=>x.kind==='game').length],['Books',owned.filter(x=>x.kind==='book').length],
  ['GOAT Owned',owned.filter(x=>x.goat).length],['Best Edition',bestEdition],
  ['Avg Quality',avg]
 ].map(s=>'<div class="panel p-3 text-center"><div class="text-xl font-extrabold text-slate-50 tabular-nums">'+s[1]+'</div><div class="lbl mt-1">'+s[0]+'</div></div>').join('');

 let html='';
 COLL_MEDIA.forEach(function(g){
  const kind=g[0],label=g[1];
  const items=scope.filter(x=>x.kind===kind);
  if(!items.length)return;
  const k=KM[kind];
  const mKey='m:'+kind;
  // Bucket by edition, honoring this medium's own edition vocabulary; anything unrecognized
  // (an old profile's one-off label) still gets its own bucket rather than being dropped.
  const buckets={};
  items.forEach(function(x){const f=(kind==='game')?'Games':(x.physFormat||COLL_NO_FORMAT);(buckets[f]=buckets[f]||[]).push(x);});
  let fOrder;
  if(kind==='game')fOrder=['Games'];
  else{
   const pref=collFormatOrder(kind).filter(f=>buckets[f]);
   const extra=Object.keys(buckets).filter(f=>pref.indexOf(f)<0&&f!==COLL_NO_FORMAT).sort();
   fOrder=pref.concat(extra).concat(buckets[COLL_NO_FORMAT]?[COLL_NO_FORMAT]:[]);
  }
  // Medium header carries a per-format tally, so a collapsed medium still tells you what's in it.
  const tally=(kind==='game')?'':fOrder.map(function(f){const fs=fmtStyle(f);
   return '<span class="text-[9.5px] px-1.5 py-0.5 rounded-full" style="background:'+fs.bg+'22;color:'+fs.ac+';border:1px solid '+fs.bd+'55">'+esc(f)+' '+buckets[f].length+'</span>';}).join('');
  let inner;
  if(kind==='game'){
   inner='<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">'+buckets['Games'].slice().sort(collSortFn()).map(x=>collItemCardHTML(x,fmtStyle('Games').ac)).join('')+'</div>';
  }else{
   inner=fOrder.map(function(f){
    const list=buckets[f].slice().sort(collSortFn());
    const fs=fmtStyle(f);const col=fs.ac;const fKey='f:'+kind+'|'+f;
    return '<details class="collGroup" data-ck="'+esc(fKey)+'"'+(collIsOpen(fKey)?' open':'')+'>'
     +'<summary class="collSum flex items-center gap-2 py-1.5 cursor-pointer select-none">'+collCaret()
     +'<span class="chip" style="color:'+fs.fg+';background:'+fs.bg+';border-color:'+fs.bd+';font-weight:700">'+esc(f)+'</span>'
     +'<span class="lbl">'+list.length+' title'+(list.length===1?'':'s')+'</span></summary>'
     +'<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 pb-2">'+list.map(x=>collItemCardHTML(x,col)).join('')+'</div></details>';
   }).join('');
  }
  html+='<details class="collMedium panel px-3.5 py-2.5" data-ck="'+esc(mKey)+'"'+(collIsOpen(mKey)?' open':'')+' style="border-left:3px solid '+k.c+'">'
   +'<summary class="collSum flex items-center gap-2 flex-wrap cursor-pointer select-none">'+collCaret()
   +'<span class="text-[13px] font-bold" style="color:'+k.c+'">'+esc(label)+'</span>'
   +'<span class="lbl">'+items.length+' title'+(items.length===1?'':'s')+'</span>'
   +'<span class="flex items-center gap-1 flex-wrap ml-auto">'+tally+'</span></summary>'
   +'<div class="mt-2 pt-2 border-t border-slate-800/70 space-y-1">'+inner+'</div></details>';
 });
 if(!html){
  $('#collFormats').innerHTML='<div class="text-center text-slate-500 text-sm py-10">'+(q?'Nothing in your collection matches “'+esc(state.collSearchQ.trim())+'”.':'No owned items in this category.')+'</div>';
 }else{
  $('#collFormats').innerHTML='<div class="flex items-center gap-2 justify-end">'
   +'<button type="button" class="collAll text-[10.5px] px-2.5 py-1 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-500 transition-colors" data-open="1">⬌ Expand all</button>'
   +'<button type="button" class="collAll text-[10.5px] px-2.5 py-1 rounded-lg border border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-500 transition-colors" data-open="0">⬍ Collapse all</button></div>'
   +'<div class="space-y-3">'+html+'</div>';
 }
 // gaps: top-rated NOT owned, grouped by medium (same Films/Series/Books/Games grouping as the
 // main list above), honoring the active medium segment and search so this section stays in sync
 // with the rest of the tab instead of always showing every medium regardless of filter.
 const gapPool=ALL.filter(x=>!x.owned&&(cs==='all'||x.kind===cs)&&(!qm||qm.has(x.id)));
 let gapsHTML='';
 COLL_MEDIA.forEach(function(g){
  const kind=g[0],label=g[1];
  const items=gapPool.filter(x=>x.kind===kind).sort((a,b)=>b.ovr-a.ovr).slice(0,6);
  if(!items.length)return;
  const k=KM[kind];
  gapsHTML+='<div><div class="text-[11px] font-bold mb-1.5" style="color:'+k.c+'">'+esc(label)+'</div>'
   +'<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">'+items.map(function(x){
    return '<div class="panel p-2.5 flex items-center gap-2 goatJump cursor-pointer" data-q="'+esc(x.title)+'" title="Open in Global Controller"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k.c+'"></span>'
     +'<span class="flex-1 min-w-0 truncate text-[12px] text-slate-200">'+esc(x.title)+' <span class="text-slate-500 text-[10px]">'+x.year+'</span></span>'
     +'<span class="text-[11px] font-bold tabular-nums" style="color:'+k.c+'">'+x.ovr+'</span></div>';
   }).join('')+'</div></div>';
 });
 $('#collGaps').innerHTML=gapsHTML||'<div class="text-center text-slate-500 text-sm py-6">No gaps in this category.</div>';
}
/* ===== Shareable / bookmarkable URL state =====
   Encodes which tab you're on plus the Global Controller's active filters into the query string,
   via history.replaceState -- not pushState, since the goal is "this exact page is bookmarkable
   right now," not a back/forward trail through every slider drag. Only non-default values are
   written, so an untouched search keeps a clean URL. Hooked into refresh() (called by virtually
   every filter/view change already) rather than sprinkled across every individual handler. */
function stateToParams(){
 var p=new URLSearchParams();
 if(state.view&&state.view!=='controller')p.set('view',state.view);
 if(state.q)p.set('q',state.q);
 if(state.types&&state.types.length)p.set('type',state.types.join('|'));
 if(state.plats&&state.plats.length)p.set('plat',state.plats.join('|'));
 if(state.genres&&state.genres.length)p.set('g',state.genres.join('|'));
 if(state.genresExclude&&state.genresExclude.length)p.set('gx',state.genresExclude.join('|'));
 if(state.ratings&&state.ratings.length)p.set('rt',state.ratings.join('|'));
 if(state.tierFilter&&state.tierFilter.length)p.set('tier',state.tierFilter.join('|'));
 if(state.tierFilterExclude&&state.tierFilterExclude.length)p.set('tierx',state.tierFilterExclude.join('|'));
 if(state.ownedOnly)p.set('owned','1');
 if(state.notOwnedOnly)p.set('notowned','1');
 if(state.doneOnly)p.set('done','1');
 if(state.notDoneOnly)p.set('notdone','1');
 if(state.franchiseOnly)p.set('franchise','1');
 if(state.standaloneOnly)p.set('standalone','1');
 if(state.minGoat)p.set('goat',state.minGoat);
 if(state.minMyRating)p.set('myr',state.minMyRating);
 if(state.ratedOnly)p.set('rated','1');
 if(state.unratedOnly)p.set('unrated','1');
 if(state.idx.dread)p.set('dread',state.idx.dread);
 if(state.idx.myst)p.set('myst',state.idx.myst);
 if(state.idx.runtime)p.set('runtime',state.idx.runtime);
 if(state.struct&&state.struct!=='all')p.set('struct',state.struct);
 if(state.combine)p.set('and','1');
 if(state.yearMin!=null)p.set('ymin',state.yearMin);
 if(state.yearMax!=null)p.set('ymax',state.yearMax);
 if(state.sort&&state.sort!=='overall')p.set('sort',state.sort);
 if(state.limit&&state.limit!==100)p.set('n',state.limit);
 IDX_KEYS.forEach(function(k){if(state.idx[k]>0)p.set('i_'+k,state.idx[k]);});
 if(state.goatType&&state.goatType!=='all')p.set('goatType',state.goatType);
 if(state.goatTierFilter&&state.goatTierFilter!=='all')p.set('goatTier',state.goatTierFilter);
 if(state.goatSort&&state.goatSort!=='match')p.set('goatSort',state.goatSort);
 if(state.goatDeclaredQ)p.set('goatQ',state.goatDeclaredQ);
 if(state.portraitScope&&state.portraitScope!=='all')p.set('portScope',state.portraitScope);
 if(state.collSearchQ)p.set('collQ',state.collSearchQ);
 if(state.collSort&&state.collSort!=='az')p.set('collSort',state.collSort);
 if(state.wlType&&state.wlType!=='all')p.set('wlType',state.wlType);
 if(state.wlSort&&state.wlSort!=='added')p.set('wlSort',state.wlSort);
 if(state.wlSearchQ)p.set('wlQ',state.wlSearchQ);
 if(state.creatorSearchScope&&state.creatorSearchScope!=='all')p.set('crScope',state.creatorSearchScope);
 if(state.creatorSort&&state.creatorSort!=='overall')p.set('crSort',state.creatorSort);
 if(state.creatorTab&&state.creatorTab!=='directors')p.set('crTab',state.creatorTab);
 if(state.creatorSearch)p.set('crQ',state.creatorSearch);
 if(state.creatorCareer&&state.creatorCareer!=='all')p.set('crCareer',state.creatorCareer);
 if(state.creatorOwn&&state.creatorOwn!=='all')p.set('crOwn',state.creatorOwn);
 if(state.creatorMatch&&state.creatorMatch!=='all')p.set('crMatch',state.creatorMatch);
 if(state.creatorCrit&&state.creatorCrit!=='all')p.set('crCrit',state.creatorCrit);
 if(state.creatorAud&&state.creatorAud!=='all')p.set('crAud',state.creatorAud);
 if(state.creatorThen&&state.creatorThen!=='none')p.set('crThen',state.creatorThen);
 if(typeof contMedium!=='undefined'&&contMedium!=='all')p.set('contMed',contMedium);
 if(typeof contSort!=='undefined'&&contSort!=='foryou')p.set('contSort',contSort);
 if(typeof contSearchQ!=='undefined'&&contSearchQ)p.set('contQ',contSearchQ);
 if(typeof matrixOwn!=='undefined'&&matrixOwn!=='all')p.set('mxOwn',matrixOwn);
 if(typeof matrixNavQ!=='undefined'&&matrixNavQ)p.set('mxQ',matrixNavQ);
 if(typeof matrixMedium!=='undefined'&&matrixMedium!=='all')p.set('mxMed',matrixMedium);
 if(typeof bubbleMinScore!=='undefined'&&bubbleMinScore>0)p.set('bMin',bubbleMinScore);
 if(typeof tlMedium!=='undefined'&&tlMedium!=='all')p.set('tlMed',tlMedium);
 return p;
}
// `p` defaults to the page's own query string, `s` to the live state; the restore offer below
// parses a saved snapshot into a scratch object with it too, to label it without applying it.
function paramsToState(p,s){
 s=s||state;
 try{
  p=p||new URLSearchParams(location.search);
  if(!Array.from(p.keys()).length)return null;
  if(p.has('q'))s.q=p.get('q');
  if(p.has('type'))s.types=p.get('type').split('|').filter(k=>KM[k]);
  if(p.has('plat'))s.plats=p.get('plat').split('|').filter(Boolean);
  if(p.has('g'))s.genres=p.get('g').split('|').filter(Boolean);
  if(p.has('gx'))s.genresExclude=p.get('gx').split('|').filter(Boolean);
  if(p.has('rt'))s.ratings=p.get('rt').split('|').filter(Boolean);
  if(p.has('tier'))s.tierFilter=p.get('tier').split('|').filter(Boolean);
  if(p.has('tierx'))s.tierFilterExclude=p.get('tierx').split('|').filter(Boolean);
  if(p.has('owned'))s.ownedOnly=p.get('owned')==='1';
  if(p.has('notowned'))s.notOwnedOnly=p.get('notowned')==='1';
  if(p.has('done'))s.doneOnly=p.get('done')==='1';
  if(p.has('notdone'))s.notDoneOnly=p.get('notdone')==='1';
  if(p.has('franchise'))s.franchiseOnly=p.get('franchise')==='1';
  if(p.has('standalone'))s.standaloneOnly=p.get('standalone')==='1';
  if(p.has('goat'))s.minGoat=+p.get('goat')||0;
  if(p.has('myr'))s.minMyRating=+p.get('myr')||0;
  if(p.has('rated'))s.ratedOnly=p.get('rated')==='1';
  if(p.has('unrated'))s.unratedOnly=p.get('unrated')==='1';
  if(p.has('dread'))s.idx.dread=+p.get('dread')||0;
  if(p.has('myst'))s.idx.myst=+p.get('myst')||0;
  if(p.has('runtime'))s.idx.runtime=+p.get('runtime')||0;
  if(p.has('struct'))s.struct=p.get('struct');
  if(p.has('and'))s.combine=p.get('and')==='1';
  if(p.has('ymin'))s.yearMin=+p.get('ymin');
  if(p.has('ymax'))s.yearMax=+p.get('ymax');
  if(p.has('sort'))s.sort=p.get('sort');
  if(p.has('n'))s.limit=+p.get('n')||100;
  IDX_KEYS.forEach(function(k){if(p.has('i_'+k))s.idx[k]=+p.get('i_'+k)||0;});
  if(p.has('goatType'))s.goatType=p.get('goatType');
  if(p.has('goatTier'))s.goatTierFilter=p.get('goatTier');
  if(p.has('goatSort'))s.goatSort=p.get('goatSort');
  if(p.has('goatQ'))s.goatDeclaredQ=p.get('goatQ');
  if(p.has('portScope'))s.portraitScope=p.get('portScope');
  if(p.has('collQ'))s.collSearchQ=p.get('collQ');
  if(p.has('collSort'))s.collSort=p.get('collSort');
  if(p.has('wlType'))s.wlType=p.get('wlType');
  if(p.has('wlSort'))s.wlSort=p.get('wlSort');
  if(p.has('wlQ'))s.wlSearchQ=p.get('wlQ');
  if(p.has('crScope'))s.creatorSearchScope=p.get('crScope');
  // Retired sort keys (rating, unowned, the old Curated order) land on their replacements.
  if(p.has('crSort'))s.creatorSort=creatorSortKey(p.get('crSort'));
  if(p.has('crTab'))s.creatorTab=p.get('crTab');
  if(p.has('crQ'))s.creatorSearch=p.get('crQ');
  if(p.has('crCareer'))s.creatorCareer=p.get('crCareer');
  if(p.has('crOwn'))s.creatorOwn=p.get('crOwn');
  if(p.has('crMatch'))s.creatorMatch=p.get('crMatch');
  if(p.has('crCrit'))s.creatorCrit=p.get('crCrit');
  if(p.has('crAud'))s.creatorAud=p.get('crAud');
  if(p.has('crThen'))s.creatorThen=creatorThenKey(p.get('crThen'));
  // Links from before the Collection facet carried two checkboxes; map them onto it.
  if(!p.has('crOwn')&&p.get('crOwned')==='1')s.creatorOwn='some';
  else if(!p.has('crOwn')&&p.get('crLedger')==='1')s.creatorOwn='ledger';
  if(p.has('contMed')&&typeof contMedium!=='undefined')contMedium=p.get('contMed');
  if(p.has('contSort')&&typeof contSort!=='undefined')contSort=p.get('contSort');
  if(p.has('contQ')&&typeof contSearchQ!=='undefined')contSearchQ=p.get('contQ');
  // mxOwned=1 is how links saved before the Not owned step said "Owned only".
  if(typeof matrixOwn!=='undefined'){if(p.has('mxOwn'))matrixOwn=matrixOwnValid(p.get('mxOwn'))?p.get('mxOwn'):'all';else if(p.has('mxOwned'))matrixOwn=p.get('mxOwned')==='1'?'owned':'all';}
  if(p.has('mxQ')&&typeof matrixNavQ!=='undefined')matrixNavQ=p.get('mxQ');
  if(p.has('mxMed')&&typeof matrixMedium!=='undefined')matrixMedium=matrixMediumValid(p.get('mxMed'))?p.get('mxMed'):'all';
  if(p.has('bMin')&&typeof bubbleMinScore!=='undefined')bubbleMinScore=+p.get('bMin')||0;
  if(p.has('tlMed')&&typeof tlMedium!=='undefined')tlMedium=p.get('tlMed');
  return p.get('view')||null;
 }catch(e){return null;}
}
/* ===== Pick up where you left off =====
   The URL above is what makes a refresh, a reopened tab or a bookmark keep its filters. Opening the
   app fresh -- typing the address, or the home-screen icon, whose start_url carries no query --
   starts clean, and that is deliberate: filters are a question ("standalone, not owned, scariest
   80+"), and landing days later on a list silently narrowed to 38 results reads as lost data. So
   rather than restoring them unasked, the last set is kept on this device for a week and offered
   back as one chip in the active-filter bar: tap to restore it, ✕ to forget it, or just start
   filtering and it steps aside for the new set. Only the Global Controller's own filters (plus the
   sort that came with them) are kept -- not the tab, not the other tabs' filters -- and only for
   the account that set them, so a shared device never offers one person's filters to another.
   The "Show" count is the one setting remembered outright: it's a display preference, not part of
   the question. Neither key is in the account layer's TRACKED list; both stay on this device. */
const LAST_FILTERS_KEY='omniLedgerLastFilters',LAST_FILTERS_TTL=7*24*3600*1000,SHOW_LIMIT_KEY='omniLedgerShowLimit';
const FILTER_PARAM=/^(q|type|plat|g|gx|rt|tier|tierx|owned|notowned|done|notdone|franchise|standalone|goat|myr|rated|unrated|dread|myst|runtime|struct|and|ymin|ymax|i_\w+)$/;
// The Global Controller filters out of a full set of URL params (plus sort, if any filter is on),
// or null when there are none.
function controllerFilterParams(p){
 const out=new URLSearchParams();
 p.forEach((v,k)=>{if(FILTER_PARAM.test(k))out.set(k,v);});
 if(!out.toString())return null;
 if(p.has('sort'))out.set('sort',p.get('sort'));
 return out;
}
function acctHandle(){try{return localStorage.getItem('omniLedgerHandle')||'';}catch(e){return '';}}
let restoreOffer=null; // {qs, at, labels} while a saved set is on offer
function loadRestoreOffer(){
 restoreOffer=null;
 if(controllerFilterParams(new URLSearchParams(location.search)))return; // arrived with filters already
 let saved;
 try{saved=JSON.parse(localStorage.getItem(LAST_FILTERS_KEY)||'null');}catch(e){console.warn('reading last filters failed',e);return;}
 if(!saved||typeof saved.qs!=='string'||typeof saved.at!=='number')return;
 if(Date.now()-saved.at>LAST_FILTERS_TTL||(saved.handle||'')!==acctHandle()){
  try{localStorage.removeItem(LAST_FILTERS_KEY);}catch(e){console.warn('dropping last filters failed',e);}
  return;
 }
 // Label it the way the active-filter bar would, from a scratch copy -- nothing is applied yet.
 const scratch={q:'',types:[],struct:'all',plats:[],genres:[],genresExclude:[],ratings:[],tierFilter:[],tierFilterExclude:[],minGoat:0,minMyRating:0,yearMin:null,yearMax:null,idx:Object.fromEntries(Object.keys(state.idx).map(k=>[k,0]))};
 paramsToState(new URLSearchParams(saved.qs),scratch);
 const labels=activeFilterList(scratch).map(l=>l[0]);
 if(labels.length)restoreOffer={qs:saved.qs,at:saved.at,labels:labels};
}
// Called on every URL sync. A new set of filters replaces the saved one (and retires the offer);
// deliberately clearing them forgets it. While an offer is showing, an unfiltered page is just
// the fresh start it was offered on, so it leaves the saved set alone.
function rememberFilters(p){
 const f=controllerFilterParams(p);
 try{
  if(f){restoreOffer=null;localStorage.setItem(LAST_FILTERS_KEY,JSON.stringify({qs:f.toString(),at:Date.now(),handle:acctHandle()}));}
  else if(!restoreOffer)localStorage.removeItem(LAST_FILTERS_KEY);
 }catch(e){console.warn('saving last filters failed',e);}
}
function restoreLastFilters(){
 if(!restoreOffer)return;
 const p=new URLSearchParams(restoreOffer.qs);
 restoreOffer=null;
 paramsToState(p);
 applyStateToStaticControls();
 refresh();
}
function forgetLastFilters(){
 restoreOffer=null;
 try{localStorage.removeItem(LAST_FILTERS_KEY);}catch(e){console.warn('forgetting last filters failed',e);}
 renderActiveBar();
}
function sinceText(at){
 const d=Math.floor((Date.now()-at)/864e5);
 if(d<=0)return new Date(at).toDateString()===new Date().toDateString()?'earlier today':'yesterday';
 return d===1?'yesterday':d+' days ago';
}
function restoreOfferHTML(){
 const o=restoreOffer,SHOWN=2,rest=o.labels.length-SHOWN;
 return '<span class="lbl mr-1">Last time · '+sinceText(o.at)+'</span>'
  +'<span id="restoreOffer"><button type="button" id="restoreFilters" class="chip" title="Restore: '+o.labels.join(' · ')+'">'
  +'<span class="restoreIcon" aria-hidden="true">↺</span><span class="restoreWord">Restore</span><span class="restoreSummary">'+o.labels.slice(0,SHOWN).join(' · ')+'</span>'
  +(rest>0?'<span class="restoreMore">+'+rest+'</span>':'')+'</button>'
  +'<button type="button" id="forgetFilters" class="chip" title="Forget these filters" aria-label="Forget last filters">✕</button></span>';
}
var _urlSyncT=null;
function scheduleURLSync(){
 clearTimeout(_urlSyncT);
 _urlSyncT=setTimeout(function(){
  try{
   var p=stateToParams(),qs=p.toString();
   history.replaceState(null,'',location.pathname+(qs?'?'+qs:'')+location.hash);
   rememberFilters(p);
  }catch(e){console.warn('URL state sync failed',e);}
 },250);
}
// Pushes every restored value into the controls that aren't already rebuilt fresh from `state`
// (genre/rating chips and the index sliders are -- see buildGenreChips/buildRatingChips/
// buildIndexSliders, all of which read state directly) -- the plain HTML inputs, selects and
// checkboxes need their DOM state set explicitly to match.
function applyStateToStaticControls(){
 var qi=$('#q');if(qi)qi.value=state.q;
 syncTypeSeg();
 var mg=$('#minGoat');if(mg){mg.value=state.minGoat;var mgv=$('#minGoatV');if(mgv)mgv.textContent=state.minGoat;}
 var mmr=$('#minMyRating');if(mmr){mmr.value=state.minMyRating;var mmrv=$('#minMyRatingV');if(mmrv)mmrv.textContent=state.minMyRating.toFixed(1);}
 var ss=$('#structSel');if(ss)ss.value=state.struct;
 var cm=$('#combineMode');if(cm)cm.checked=state.combine;
 var ot=$('#ownedToggle');if(ot)ot.checked=state.ownedOnly;
 var nt=$('#notOwnedToggle');if(nt)nt.checked=state.notOwnedOnly;
 var dt=$('#doneToggle');if(dt)dt.checked=state.doneOnly;
 var ndt=$('#notDoneToggle');if(ndt)ndt.checked=state.notDoneOnly;
 var frt=$('#franchiseToggle');if(frt)frt.checked=state.franchiseOnly;
 var sat=$('#standaloneToggle');if(sat)sat.checked=state.standaloneOnly;
 var rt=$('#ratedToggle');if(rt)rt.checked=state.ratedOnly;
 var urt=$('#unratedToggle');if(urt)urt.checked=state.unratedOnly;
 buildTierFilterChips();
 var ymin=$('#yearMin');if(ymin)ymin.value=state.yearMin!=null?state.yearMin:'';
 var ymax=$('#yearMax');if(ymax)ymax.value=state.yearMax!=null?state.yearMax:'';
 var sortSel=$('#sortSel');if(sortSel)sortSel.value=state.sort;
 var limitSel=$('#limitSel');if(limitSel)limitSel.value=state.limit;
 if(typeof updatePlatLabel==='function')updatePlatLabel();
 if(typeof buildGenreChips==='function')buildGenreChips();
 if(typeof buildRatingChips==='function')buildRatingChips();
 if(typeof buildIndexSliders==='function')buildIndexSliders();
 if(typeof syncAdvCount==='function')syncAdvCount();
 // If restoring the URL turned on anything that lives inside the collapsed Advanced Filters panel,
 // open it -- otherwise a bookmark that filtered on e.g. content rating looks like it silently lost
 // that filter until you happen to expand the panel yourself.
 var advCount=$('#advCount');
 if(advCount&&advCount.style.display!=='none'){
  var pnl=$('#advPanel');if(pnl&&pnl.classList.contains('hidden')){pnl.classList.remove('hidden');var caret=$('#advCaret');if(caret)caret.style.transform='rotate(90deg)';}
 }
 // Per-tab filters restored from a bookmarked URL: push into their controls, and re-render each
 // tab's list (their own initial render already ran before the URL was parsed).
 $$('#goatTypeSeg button').forEach(function(b){b.classList.toggle('on',b.dataset.t===state.goatType);});
 $$('#goatTierSeg button').forEach(function(b){b.classList.toggle('on',b.dataset.tf===state.goatTierFilter);});
 var goatSortSel=$('#goatSortSel');if(goatSortSel)goatSortSel.value=state.goatSort;
 var goatQ=$('#goatDeclaredSearch');if(goatQ)goatQ.value=state.goatDeclaredQ;
 $$('#portraitScopeSeg button').forEach(function(b){b.classList.toggle('on',b.dataset.ps===state.portraitScope);});
 var collQ=$('#collSearch');if(collQ)collQ.value=state.collSearchQ;
 var collSortSel=$('#collSortSel');if(collSortSel)collSortSel.value=state.collSort;
 $$('#wlTypeSeg button').forEach(function(b){b.classList.toggle('on',b.dataset.wt===state.wlType);});
 var wlSortSel=$('#wlSortSel');if(wlSortSel)wlSortSel.value=state.wlSort;
 var wlQ=$('#wlSearch');if(wlQ)wlQ.value=state.wlSearchQ;
 $$('#creatorSearchScope button').forEach(function(b){b.classList.toggle('on',b.dataset.scope===state.creatorSearchScope);});
 var crSortSel=$('#creatorSortSel');if(crSortSel)crSortSel.value=state.creatorSort;
 $$('#creatorSeg button').forEach(function(b){b.classList.toggle('on',b.dataset.tab===state.creatorTab);});
 var crQEl=$('#creatorSearch');if(crQEl)crQEl.value=state.creatorSearch;
 if(typeof contMedium!=='undefined'){$$('.contMedBtn').forEach(function(b){b.classList.toggle('on',b.dataset.med===contMedium);});}
 if(typeof contSort!=='undefined'){$$('.contSortBtn').forEach(function(b){b.classList.toggle('on',b.dataset.sort===contSort);});}
 if(typeof contSearchQ!=='undefined'){var contQEl=$('#contSearch');if(contQEl)contQEl.value=contSearchQ;}
 if(typeof syncMatrixOwnBtn==='function')syncMatrixOwnBtn($);
 if(typeof matrixNavQ!=='undefined'){var mxq=$('#matrixNavSearch');if(mxq)mxq.value=matrixNavQ;}
 if(typeof bubbleMinScore!=='undefined'){var bMinEl=$('#bubbleMin');if(bMinEl)bMinEl.value=bubbleMinScore;var bMinLbl=$('#bubbleMinLbl');if(bMinLbl)bMinLbl.textContent=bubbleMinScore>0?bubbleMinScore+'+':'Any';}
 if(typeof tlMedium!=='undefined'){$$('#tlMedium button').forEach(function(b){b.classList.toggle('on',b.dataset.tm===tlMedium);});}
 // What these controls just changed reaches each tab the next time it is drawn -- and only the tab
 // on screen is drawn now. The others are marked stale and drawn once, by switchView, when they
 // are opened (DEFERRED_PROFILE_VIEWS); refresh() already redraws the Collection and Watchlist
 // lists on the way in. This used to draw all six here, on every boot, for tabs nobody had opened
 // yet: Reference Matrices alone built ~56,000 of the page's ~72,000 elements.
 DEFERRED_PROFILE_VIEWS.forEach(function(v){if(v===state.view)renderDeferredProfileView(v);else profileDirtyViews[v]=true;});
 if(state.view==='collection'&&typeof renderCollection==='function')renderCollection();
 if(state.view==='watchlist'&&typeof renderWatchlist==='function')renderWatchlist();
}
// `changedIds`, when given, is the set of works whose derived state this render is reacting to --
// it lets the controller grid patch just those cards instead of rebuilding all of them. Every
// other caller omits it and gets the full redraw it always got.
function refresh(changedIds){const list=filtered();
 if(state.view==='controller')renderController(list,changedIds);
 else if(state.view==='viz'){initCharts();updateCharts(list);}
 else if(state.view==='watchlist')renderWatchlist();
 else if(state.view==='collection')renderCollection();
 scheduleURLSync();
}
function switchView(v){state.view=v;
 window.scrollTo(0,0);
 // #nav scrolls horizontally on mobile (see the MOBILE media-query block) rather than wrapping
 // into several rows -- keeps whichever tab is now active from getting stuck off to the side out
 // of view. Scrolled by hand rather than the native scrollIntoView({inline:'nearest'}): .navBtn
 // has `transition:.18s` (see its CSS), and .active makes a tab bold/wider, so a scroll calculated
 // in the same tick as the class toggle -- native or hand-rolled -- reads the pre-transition width
 // and lands short for any tab that isn't already the rightmost one in the strip. Deferred to just
 // after that transition settles instead of racing it. This bug only ever went unnoticed because
 // the tab it was most commonly tested with used to be the last one in nav order, where scrolling
 // to "nearest" clamps to the scroller's true max regardless of the mismeasured width.
 $$('#nav .navBtn').forEach(b=>{b.classList.toggle('active',b.dataset.view===v);});
 setTimeout(function(){
  var activeBtn=$('#nav .navBtn.active'),navEl=$('#nav');
  if(!activeBtn||!navEl)return;
  var navRect=navEl.getBoundingClientRect(),btnRect=activeBtn.getBoundingClientRect();
  if(btnRect.right>navRect.right)navEl.scrollLeft+=Math.ceil(btnRect.right-navRect.right);
  else if(btnRect.left<navRect.left)navEl.scrollLeft-=Math.ceil(navRect.left-btnRect.left);
 },200);
 $$('main > section').forEach(s=>s.classList.toggle('hidden',s.dataset.sec!==v));
 // Pay for a tab that went stale while it was hidden, once, on the way in (see
 // rerenderAfterProfileChange). Nothing happens for a tab that is already current.
 if(profileDirtyViews[v]){delete profileDirtyViews[v];renderDeferredProfileView(v);}
 refresh();
 if(v==='collection'&&collectionExtrasDirty){collectionExtrasDirty=false;renderCollectionExtras();}
 if(v==='viz'){graphChips();if(!graphCenter)renderGraph(defaultGraphCenter(),true);else renderGraph(graphCenter,true);renderSankey();(window.requestAnimationFrame||setTimeout)(()=>{['bubble','radar'].forEach(k=>{if(CH[k])CH[k].resize();});renderSankey();if(graphCenter)renderGraph(graphCenter,true);});setTimeout(function(){['bubble','radar'].forEach(k=>{if(CH[k])CH[k].resize();});renderSankey();if(graphCenter&&state.view==='viz')renderGraph(graphCenter,true);},260);}
 if(v==='portrait')renderPortrait();
 if(v==='timeline')renderTimeline();
}
on('#nav','click',e=>{const b=e.target.closest('.navBtn');if(b)switchView(b.dataset.view);});
// Clicking a card's title used to only flip a quick-summary face; clicking the rest of the head
// used to only toggle the full stats breakdown -- two separate panels, only ever one visible at a
// time, depending on exactly where you clicked. Unified per explicit feedback: either click now
// opens (or closes) both the quick summary AND the full breakdown together, as one expanded unit.
// Swaps a card's empty panel shells for the real summary + breakdown. Idempotent: a card that is
// already filled has no [data-lazy] shells left.
function fillCardPanels(card){
 const shell=card&&card.querySelector('.summaryFace[data-lazy]');
 if(!shell)return;
 const it=byId.get(shell.dataset.lazy);if(!it)return;
 const tmp=document.createElement('div');
 tmp.innerHTML=cardPanelsHTML(it);
 const dShell=card.querySelector('.detail[data-lazy]');
 const sf=tmp.querySelector('.summaryFace'),dd=tmp.querySelector('.detail');
 if(sf)shell.replaceWith(sf);
 if(dd&&dShell)dShell.replaceWith(dd);
}
function setCardExpanded(card,open){
 if(open)fillCardPanels(card);
 const sf=card&&card.querySelector('.summaryFace'),dd=card&&card.querySelector('.detail');
 if(sf)sf.classList.toggle('hidden',!open);
 if(dd)dd.classList.toggle('hidden',!open);
}
function toggleCardExpanded(card){
 const sf=card&&card.querySelector('.summaryFace');
 setCardExpanded(card,!!(sf&&sf.classList.contains('hidden')));
}
on('#grid','click',e=>{const pc=e.target.closest('.pairingChip');if(pc){e.stopPropagation();const px=byId.get(pc.dataset.flipJump);if(px){state.q=px.title;const qinput=$('#q');if(qinput)qinput.value=px.title;refresh();}return;}const pe=e.target.closest('.profEditBtn');if(pe){e.stopPropagation();handleProfileEditClick(pe);return;}const w=e.target.closest('.wlBtn');if(w){e.stopPropagation();const wid=w.dataset.wl;if(wlDone(wid))setDoneFromUI(wid,false);else{wlToggle(wid);afterWatchStateChange(wid);}return;}const fb=e.target.closest('.flipBack');if(fb){e.stopPropagation();const card=fb.closest('.panel');if(card)setCardExpanded(card,false);return;}const h=e.target.closest('.cardHead');if(!h)return;const card=h.closest('.panel');if(card)toggleCardExpanded(card);});
let qT=null;
on('#q','input',e=>{clearTimeout(qT);qT=setTimeout(()=>{state.q=e.target.value;refresh();},120);});
// Media Type is multi-select: each kind toggles in or out, All clears the lot. An empty list means
// every kind, so picking all four collapses back to All rather than leaving four buttons lit.
function syncTypeSeg(){$$('#typeSeg button').forEach(b=>{const lit=b.dataset.type==='all'?!state.types.length:state.types.includes(b.dataset.type);b.classList.toggle('on',lit);b.setAttribute('aria-pressed',lit);});}
on('#typeSeg','click',e=>{const b=e.target.closest('button');if(!b)return;const k=b.dataset.type;
 if(k==='all')state.types=[];
 else{state.types=state.types.includes(k)?state.types.filter(x=>x!==k):state.types.concat(k);if(state.types.length===Object.keys(KM).length)state.types=[];}
 syncTypeSeg();refresh();});
on('#structSel','change',e=>{state.struct=e.target.value;refresh();});
on('#sortSel','change',e=>{state.sort=e.target.value;refresh();});
on('#limitSel','change',e=>{state.limit=+e.target.value;try{if(state.limit===100)localStorage.removeItem(SHOW_LIMIT_KEY);else localStorage.setItem(SHOW_LIMIT_KEY,String(state.limit));}catch(err){console.warn('saving Show count failed',err);}refresh();});
/* ===== Surprise Me spin engine ===== */
var spinScope={medium:'any',pool:'all'};
var MOOD_DIMS={cosmic:['ch','scary','dread'],comfort:['cozy'],mind:['reality','myst'],epic:['awe'],cry:['emo'],fun:['funny'],scary:['scary'],any:null};
function spinCandidates(){
 // Start from the active-filtered set so the spin respects the controller's filters.
 var pool=filtered();
 if(spinScope.medium!=='any')pool=pool.filter(x=>x.kind===spinScope.medium);
 if(spinScope.pool==='owned')pool=pool.filter(x=>x.owned);
 else if(spinScope.pool==='discover')pool=pool.filter(isUntried);
 else if(spinScope.pool==='queue')pool=pool.filter(x=>wlQueued(x.id));
 var timeMax=$('#spinTime')?parseInt($('#spinTime').value,10)||0:0;
 if(timeMax>0)pool=pool.filter(x=>x.kind!=='movie'||!x.mins||x.mins<=timeMax);
 var mood=$('#spinMood')?$('#spinMood').value:'any';
 var dims=MOOD_DIMS[mood];
 // weight = gm (taste match), amplified by mood dimensions when a mood is chosen.
 return pool.map(function(x){
  var w=Math.max(1,x.gm);
  if(dims){var mv=Math.max.apply(null,dims.map(function(d){return x[d]||0}));w=w*0.4+mv*1.1;if(mv<55)w*=0.25;}
  return {x:x,w:w};
 }).filter(function(o){return o.w>0});
}
function weightedPick(cands){
 var total=cands.reduce(function(s,o){return s+o.w},0);if(total<=0)return null;
 var r=Math.random()*total;for(var i=0;i<cands.length;i++){r-=cands[i].w;if(r<=0)return cands[i].x;}
 return cands[cands.length-1].x;
}
function renderSpinResult(it,cands){
 var k=KM[it.kind];var f=suggestedFormat(it);
 var badge=it.owned?'<span class="text-[10px] px-1.5 py-0.5 rounded" style="background:#14532d;color:#4ade80">\u2713 OWNED'+(it.physFormat?' \u00b7 '+esc(it.physFormat):'')+'</span>':'<span class="text-[10px] px-1.5 py-0.5 rounded" style="background:#3b0764;color:#e879f9">DISCOVER</span>';
 // A finished title is not a "discovery", owned or not.
 if(wlDone(it.id))badge=(it.owned?badge+' ':'')+'<span class="text-[10px] px-1.5 py-0.5 rounded" style="background:#0c4a6e;color:#7dd3fc">\u2713 '+doneVerb(it).toUpperCase()+'</span>';
 else if(wlQueued(it.id))badge+=' <span class="text-[10px] px-1.5 py-0.5 rounded" style="background:#4c0519;color:#fda4af">\u2665 UP NEXT</span>';
 var whyR=whyRecommended(it);
 var el=$('#surprisePanel');
 el.classList.remove('hidden');el.dataset.mode='spin';
 el.innerHTML='<div class="panel p-5" style="border-color:'+k.c+'66;box-shadow:0 0 40px '+k.c+'22">'
  +'<div class="flex items-center justify-between gap-2 mb-2"><span class="lbl" style="color:#e879f9">\uD83C\uDFB2 Your pick</span>'
  +'<button type="button" id="spinAgain" class="text-[10px] px-2.5 py-1 rounded border border-fuchsia-500/50 text-fuchsia-300 hover:bg-fuchsia-500/10">\u21bb Spin again</button></div>'
  +'<div class="flex items-start gap-3 flex-wrap">'
  +'<div class="flex-1 min-w-0">'
  +'<div class="flex items-center gap-2 flex-wrap"><span class="lbl" style="color:'+k.c+'">'+k.label+'</span>'+badge+'</div>'
  +'<h3 class="text-xl font-extrabold text-slate-50 mt-1 leading-tight">'+esc(it.title)+' <span class="text-slate-500 text-sm font-normal">'+it.year+'</span></h3>'
  +'<p class="text-[12px] text-slate-400 mt-0.5">'+esc(it.creator||'')+(it.genres&&it.genres.length?' \u00b7 '+esc(it.genres.slice(0,3).join(', ')):'')+'</p>'
  +'<p class="text-[12.5px] text-slate-300 italic mt-2 leading-relaxed">\u201c'+esc(it.just||'')+'\u201d</p>'
  +(whyR?'<p class="text-[11px] mt-2" style="color:#7dd3fc">\u21b3 '+whyR+'</p>':'')
  +(f?'<p class="text-[11px] mt-1" style="color:#fbbf24">\u25c8 Best edition: <b>'+esc(f.fmt)+'</b> \u2014 '+f.why+'</p>':'')
  +'</div>'
  +'<div class="flex flex-col items-center gap-1 shrink-0">'
  +'<div class="relative w-16 h-16 rounded-full grid place-items-center" style="background:conic-gradient('+k.c+' '+(it.gm*3.6)+'deg,#1e293b 0)"><div class="w-12 h-12 rounded-full bg-[#0F1626] grid place-items-center"><span class="text-lg font-extrabold" style="color:'+k.c+'">'+it.gm+'</span></div></div>'
  +'<span class="text-[9px] text-slate-500" title="'+esc(matchTitle(it))+'">'+(tasteBasis().personal?'TASTE MATCH':'SCORE')+'</span>'
  +'</div>'
  +'</div>'
  +'<p class="text-[10px] text-slate-500 mt-3">Picked from '+cands.length+' works in your current scope, '+(tasteBasis().personal?'weighted toward your taste (based on '+tasteBasis().text+').':'weighted toward the most acclaimed \u2014 rate or tier a few titles to make it personal.')+'</p>'
  +'</div>';
 // wire spin again
 var sa=$('#spinAgain');if(sa)sa.onclick=doSpin;
 if(el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function doSpin(){
 var cands=spinCandidates();
 var panel=$('#surprisePanel');panel.dataset.mode='spin';
 if(!cands.length){panel.classList.remove('hidden');panel.innerHTML='<div class="panel p-4 text-center text-slate-400 text-sm">'+(spinScope.pool==='queue'&&!Object.keys(WL).some(wlQueued)?'Your Up Next is empty \u2014 tap the \u2661 on anything you want to get to, then spin from it here.':'No works match this scope \u2014 loosen a filter and spin again.')+'</div>';return;}
 // brief spin animation cycling titles, then settle
 panel.classList.remove('hidden');
 var frames=10,i=0;
 var timer=setInterval(function(){
  var r=cands[Math.floor(Math.random()*cands.length)].x;
  panel.innerHTML='<div class="panel p-5 text-center"><span class="lbl" style="color:#e879f9">\uD83C\uDFB2 Spinning\u2026</span><h3 class="text-lg font-bold text-slate-300 mt-2">'+esc(r.title)+'</h3></div>';
  i++;
  if(i>=frames){clearInterval(timer);renderSpinResult(weightedPick(cands),cands);}
 },70);
}
on('#densityBtn','click',()=>{var on=document.body.classList.toggle('compact');var b=$('#densityBtn');b.textContent=on?'\u25a4 Comfortable':'\u25a6 Compact';b.classList.toggle('border-teal-500',on);b.classList.toggle('text-teal-300',on);try{localStorage.setItem('omniLedgerDensity',on?'1':'0');}catch(e){console.warn('omniLedgerDensity failed',e);}});
(function initDensity(){var v='0';try{v=localStorage.getItem('omniLedgerDensity')||'0';}catch(e){console.warn('omniLedgerDensity failed',e);}if(v==='1'){document.body.classList.add('compact');var b=$('#densityBtn');if(b){b.textContent='\u25a4 Comfortable';b.classList.add('border-teal-500','text-teal-300');}}})();

/* Compact header, mobile only: a toggle next to the account chip collapses the header down to just
   the account chip + tab nav (see body.headerCompact rules in the max-width:767px CSS block),
   hiding the title/last-updated block, the stats strip, and the theme/tips/profile controls row --
   freeing up vertical space on a short phone screen. #headerCompactToggle itself is display:none by
   default in the base stylesheet and only switches on inside that same mobile media query, so
   nothing here can ever show or trigger on desktop even though this init function always runs --
   the matchMedia check below is what actually gates the behavior. Persisted the same simple way
   #densityBtn/initDensity already persists its own per-viewer flag. */
(function initHeaderCompact(){
 var btn=$('#headerCompactToggle');if(!btn)return;
 var isMobile=!!(window.matchMedia && window.matchMedia('(max-width:767px)').matches);
 function apply(on){
  document.body.classList.toggle('headerCompact',on);
  btn.title=on?'Expand header back to full view':'Collapse header to just the account and tabs';
  btn.setAttribute('aria-label',btn.title);
  btn.setAttribute('aria-expanded',on?'false':'true');
  var icon=$('#headerCompactIcon'),label=$('#headerCompactLabel');
  if(icon)icon.textContent=on?'\u25bc':'\u25b2';
  if(label)label.textContent=on?'Expand header':'Compact header';
 }
 var v='0';try{v=localStorage.getItem('omniLedgerHeaderCompact')||'0';}catch(e){console.warn('omniLedgerHeaderCompact failed',e);}
 apply(isMobile&&v==='1');
 if(!isMobile)return; // toggle stays inert (and invisible, via CSS) off mobile
 btn.addEventListener('click',function(){
  var on=!document.body.classList.contains('headerCompact');
  apply(on);
  try{localStorage.setItem('omniLedgerHeaderCompact',on?'1':'0');}catch(e){console.warn('omniLedgerHeaderCompact failed',e);}
 });
})();

/* ===== Quick Tips: a small "?" button next to the theme selector, opening a popup on demand =====
   Not tied to onboarding -- someone can finish onboarding and still not know cards expand, or
   that the row under each card can tier/own without opening it. Deliberately not a banner or a nav
   tab (both compete for space/attention on every visit) -- just one quiet, always-in-the-same-place
   button that's there when wanted and invisible otherwise. */
/* Quick Tips now opens onto a tab picker first (see TAB_LABELS below, and the .tipCat data-tabs
   attributes in index.html) instead of dumping every tip for the whole app in one wall of text.
   Picking a tab (or "★ General", the tips marked data-tabs="all") filters which .tipCat blocks
   show; the tab you're currently viewing is pre-selected so the popup is useful immediately.
   Deliberately not built until the button is first clicked -- TAB_LABELS is defined further down
   the file, and by the time a person can click "?" the whole script has already run once. */
var _tipsPickerBuilt=false;
// null = nothing picked yet -> show the intro message, no tip content, no pill highlighted.
// '__general__' shows only tips marked data-tabs="all"; any other value is a TAB_LABELS key.
var _tipsSelectedTab=null;
function tipsApplyFilter(){
 var intro=$('#tipsIntroMsg');
 if(intro)intro.classList.toggle('hidden',_tipsSelectedTab!==null);
 var cats=$$('#tipsGate .tipCat');
 cats.forEach(function(c){
  var show;
  if(_tipsSelectedTab===null)show=false;
  else{
   var tabs=(c.dataset.tabs||'').split(/\s+/);
   // A specific tab shows ONLY its own tips -- General's cross-cutting content ("all") no longer
   // bleeds into every other tab's view, so picking e.g. Watchlist shows just Watchlist tips.
   show=_tipsSelectedTab==='__general__'?tabs.indexOf('all')>=0:tabs.indexOf(_tipsSelectedTab)>=0;
  }
  c.classList.toggle('hidden',!show);
 });
 $$('#tipsTabPicker button').forEach(function(b){b.classList.toggle('on',b.dataset.tab===_tipsSelectedTab);});
}
function tipsBuildPicker(){
 var picker=$('#tipsTabPicker');if(!picker||_tipsPickerBuilt)return;
 _tipsPickerBuilt=true;
 var html='<button type="button" class="tipsTabBtn" data-tab="__general__">★ General</button>';
 Object.keys(TAB_LABELS).forEach(function(k){html+='<button type="button" class="tipsTabBtn" data-tab="'+k+'">'+esc(TAB_LABELS[k])+'</button>';});
 picker.innerHTML=html;
 on('#tipsTabPicker','click',function(e){var b=e.target.closest('.tipsTabBtn');if(!b)return;_tipsSelectedTab=b.dataset.tab;tipsApplyFilter();});
 // #tipsTabPicker scrolls sideways on mobile instead of wrapping (see the max-width:767px CSS),
 // but its content is built here, on demand, well after the page-load-time #nav wiring above --
 // so the scroll hint has to be wired here too, once the pills it fades actually exist.
 if(window.matchMedia && window.matchMedia('(max-width:767px)').matches)initMobileScrollHint(picker);
}
(function initQuickTips(){
 var gate=$('#tipsGate');if(!gate)return;
 on('#tipsBtn','click',function(){
  tipsBuildPicker();
  // Open onto the intro message (see tipsApplyFilter) instead of auto-picking a tab -- the point is
  // for someone to consciously choose which part of the app they want tips for, one at a time.
  _tipsSelectedTab=null;
  tipsApplyFilter();
  gate.classList.remove('hidden');
 });
 on('#tipsClose','click',function(){gate.classList.add('hidden');});
})();

/* Quick Tips on mobile only: turn each category (the "Cards & tiering" / "Filtering & sorting" /
   "Collection" / etc. divs -- a label + its paragraph block) into a collapsible <details> so the
   phone screenshot's "wall of text with no way to collapse" stops being one long scroll. Desktop
   never runs this -- matchMedia is checked once at load, matching the max-width:767px breakpoint
   already used for every other mobile-only rule in index.html -- so desktop's DOM and behavior
   are untouched. Purely a DOM restructure (label -> <summary>, rest -> wrapped body); no content
   is changed. First section starts open so the panel isn't empty at a glance; the rest start
   collapsed. */
(function initMobileTipsAccordion(){
 if(!window.matchMedia || !window.matchMedia('(max-width:767px)').matches)return;
 var gate=$('#tipsGate');if(!gate)return;
 // Only the per-tab .tipCat blocks become an accordion -- the header row and the tab picker
 // (added for item 5, filtered by tipsApplyFilter via the same .hidden class) are left alone.
 var kids=Array.prototype.slice.call(gate.querySelectorAll('.tipCat'));
 var sectionIdx=0;
 kids.forEach(function(kid){
  var label=kid.querySelector(':scope > div:first-child');
  var rest=Array.prototype.slice.call(kid.children).slice(1);
  if(!label||!rest.length)return; // not a "label + body" category block -- leave as-is
  var details=document.createElement('details');
  details.className='tipCat';
  details.dataset.tabs=kid.dataset.tabs||'';
  if(sectionIdx===0)details.open=true;
  var summary=document.createElement('summary');
  summary.appendChild(label);
  details.appendChild(summary);
  rest.forEach(function(el){details.appendChild(el);});
  kid.replaceWith(details);
  sectionIdx++;
 });
})();

/* Nav tab strip on mobile only: #nav already scrolls sideways instead of wrapping (see the
   max-width:767px CSS block), but nothing about it visually says "there's more, swipe" to a
   first-time phone user -- it just looks like it ends at the edge of the screen. Add sticky edge
   fades (CSS .navFade*, gated the same as everything else in that mobile block) that mask the
   next button's text into the background, plus a scroll listener that hides the left fade until
   you've actually scrolled and hides the right fade once you've reached the end. Desktop never
   runs this (matchMedia checked once at load) and its DOM/behavior are untouched. */
// Shared by #nav (wired at load) and #tipsTabPicker (wired each time its content is (re)built --
// see tipsBuildPicker -- since that strip is populated dynamically, not present at load). Mobile-
// only (checked once by each caller before this runs); idempotent per element via a dataset flag
// so calling it again on the same element (e.g. Quick Tips reopened) is a harmless no-op.
function initMobileScrollHint(el){
 if(!el||el.dataset.scrollHintWired)return;
 el.dataset.scrollHintWired='1';
 // Fades are siblings in a non-scrolling wrapper, not children of the scrolling flex strip itself:
 // iOS Safari doesn't reliably keep position:sticky pinned on a flex item inside a horizontally
 // scrolling flex container (the sticky child can render inline/out of place instead of pinned to
 // the edge), which showed up as a stray letter/chevron floating mid-strip on iPhone. Absolutely
 // positioning the fades against a plain wrapper sidesteps that WebKit flex+sticky bug entirely and
 // renders identically on Android and iOS.
 var wrap=document.createElement('div');
 wrap.className='navScrollWrap';
 el.parentNode.insertBefore(wrap,el);
 wrap.appendChild(el);
 var fadeL=document.createElement('span');fadeL.className='navFade navFadeL';fadeL.setAttribute('aria-hidden','true');
 var fadeR=document.createElement('span');fadeR.className='navFade navFadeR';fadeR.setAttribute('aria-hidden','true');
 wrap.insertBefore(fadeL,el);
 wrap.appendChild(fadeR);
 function update(){
  var atStart=el.scrollLeft<=2;
  var atEnd=el.scrollLeft+el.clientWidth>=el.scrollWidth-2;
  // State classes live on both el and wrap: el keeps them for any existing #nav/#tipsTabPicker
  // selectors, wrap gets them too since the fades now live there instead of inside el.
  el.classList.toggle('nav-at-start',atStart);
  el.classList.toggle('nav-at-end',atEnd);
  wrap.classList.toggle('nav-at-start',atStart);
  wrap.classList.toggle('nav-at-end',atEnd);
 }
 el.addEventListener('scroll',update,{passive:true});
 update();
 // Content (nav buttons, e.g. the watchlist count) can change scrollWidth after load.
 setTimeout(update,300);
 // One-time attention pulse on first load so a phone user notices the strip scrolls before they've
 // touched it; stops permanently once they scroll (start listener below), never repeats after.
 if(!el.classList.contains('nav-at-end')){
  el.classList.add('nav-hint-pulse');
  wrap.classList.add('nav-hint-pulse');
  el.addEventListener('scroll',function stopHint(){el.classList.remove('nav-hint-pulse');wrap.classList.remove('nav-hint-pulse');el.removeEventListener('scroll',stopHint);},{passive:true,once:true});
  setTimeout(function(){el.classList.remove('nav-hint-pulse');wrap.classList.remove('nav-hint-pulse');},3500);
 }
}
(function initMobileNavScrollHint(){
 if(!window.matchMedia || !window.matchMedia('(max-width:767px)').matches)return;
 initMobileScrollHint($('#nav'));
 // Export/Import/Clear Ratings/Reset is the same kind of side-scrolling strip as #nav (more
 // buttons than fit at 390px, #profileBtnRow already scrolls -- see its mobile CSS), but it never
 // got the fade+chevron treatment #nav and #tipsTabPicker share, so there was nothing on screen
 // hinting it scrolls at all: Reset just silently existed off the visible edge. Same affordance,
 // same reason to notice it.
 initMobileScrollHint($('#profileBtnRow'));
})();
on('#surpriseBtn','click',()=>{const sc=$('#surpriseScope');sc.classList.toggle('hidden');var opening=!sc.classList.contains('hidden');var panel=$('#surprisePanel');
 if(opening){if(panel.dataset.mode==='rabbit'){panel.classList.add('hidden');panel.innerHTML='';panel.dataset.mode='';$('#rabbitBtn').setAttribute('aria-expanded','false');}if(sc.scrollIntoView)sc.scrollIntoView({behavior:'smooth',block:'nearest'});}
 else if(panel.dataset.mode==='spin'){/* closing Surprise Me clears its result too */panel.classList.add('hidden');panel.innerHTML='';panel.dataset.mode='';}
 $('#surpriseBtn').setAttribute('aria-expanded',opening?'true':'false');});
on('#spinMedium','click',e=>{const b=e.target.closest('button');if(!b)return;spinScope.medium=b.dataset.m;$$('#spinMedium button').forEach(x=>x.classList.toggle('on',x===b));});
on('#spinPool','click',e=>{const b=e.target.closest('button');if(!b)return;spinScope.pool=b.dataset.p;$$('#spinPool button').forEach(x=>x.classList.toggle('on',x===b));});
on('#spinGo','click',doSpin);
on('#rabbitBtn','click',()=>{var panel=$('#surprisePanel');var sc=$('#surpriseScope');if(sc)sc.classList.add('hidden');var showing=!panel.classList.contains('hidden')&&panel.dataset.mode==='rabbit';if(showing){panel.classList.add('hidden');panel.innerHTML='';panel.dataset.mode='';$('#rabbitBtn').setAttribute('aria-expanded','false');return;}var pool=filtered();if(!pool.length)pool=ALL;var top=pool.slice().sort((a,b)=>b.gm-a.gm).slice(0,20);var seed=top[Math.floor(Math.random()*top.length)];renderRabbitHole(seed.id);$('#rabbitBtn').setAttribute('aria-expanded','true');});

on('#minGoat','input',e=>{state.minGoat=+e.target.value;$('#minGoatV').textContent=e.target.value;maybeAutoSort();refresh();});
on('#minMyRating','input',e=>{state.minMyRating=+e.target.value;$('#minMyRatingV').textContent=(+e.target.value).toFixed(1);refresh();});
// Live match-count preview: a small floating bubble that tracks the thumb of whichever threshold
// slider you're dragging (mouse or keyboard), showing how many works match right now -- so you can
// feel where a threshold matters without looking away to the result count under the search bar.
// One shared bubble/listener for every such slider rather than one per slider: `input` events
// bubble, and by the time this document-level (bubble-phase, not capture) listener runs, the
// slider's own listener above has already updated `state` and called refresh() -- so filtered()
// here reflects the change this exact keystroke/drag just made.
(function initSliderCountBubble(){
 var bubble=document.createElement('div');
 bubble.id='sliderCountBubble';
 bubble.style.cssText='position:fixed;z-index:1200;pointer-events:none;left:0;top:0;transform:translate(-50%,-135%);background:#0f1626;border:1px solid #334155;border-radius:8px;padding:4px 10px;font-size:11px;font-weight:700;color:#5eead4;box-shadow:0 4px 14px rgba(0,0,0,.45);white-space:nowrap;display:none;opacity:0;transition:opacity .12s ease';
 document.body.appendChild(bubble);
 var hideT=null;
 function isLiveSlider(t){return !!(t&&t.tagName==='INPUT'&&t.type==='range'&&(t.classList.contains('idxSlider')||t.id==='minGoat'||t.id==='minMyRating'));}
 document.addEventListener('input',function(e){
  var t=e.target;if(!isLiveSlider(t))return;
  var r=t.getBoundingClientRect();
  var min=+t.min||0,max=+t.max||100,val=+t.value;
  var frac=max>min?(val-min)/(max-min):0;
  bubble.style.left=Math.round(r.left+frac*r.width)+'px';
  bubble.style.top=Math.round(r.top)+'px';
  var n=filtered().length;
  bubble.textContent=n.toLocaleString()+' work'+(n===1?'':'s')+' match';
  bubble.style.display='block';bubble.style.opacity='1';
  clearTimeout(hideT);
  hideT=setTimeout(function(){bubble.style.opacity='0';hideT=setTimeout(function(){bubble.style.display='none';},150);},1000);
 });
})();
on('#resetBtn','animationend',e=>e.currentTarget.classList.remove('resetPulse'));
on('#resetBtn','click',()=>{state.sort='overall';$('#sortSel').value='overall';clearAllFilters();});
// Radar searchable comboboxes (this now also governs #platCombo -- it used to be excluded here and
// run its own separate, differently-scoped "click outside" listener below, which is exactly the
// kind of two-systems-doing-the-same-job setup that produces "sometimes won't close" bugs. One
// registry (closeAllCombos), one outside-click listener, one Escape-key fallback, for every combo.
function closeAllCombos(except){$$('.radarCombo').forEach(function(c){if(c!==except){c.classList.remove('open');var pop=c.querySelector('.rcPop');if(pop)pop.classList.add('hidden');}});}
// Opening a combo focuses its search input, which can trigger the browser's own scroll-into-view
// (a field near the viewport edge, or the 30ms-delayed focus() below) -- that scroll fires AFTER
// open() already ran, and without this guard the close-on-scroll handler further down would close
// the combo immediately after it opens. Ignore scroll events in the brief window right after opening.
var lastComboOpenAt=0;
$$('.radarCombo:not(#platCombo):not(#acctMenu)').forEach(function(combo){
 var field=combo.querySelector('.rcField'),pop=combo.querySelector('.rcPop'),search=combo.querySelector('.rcSearch');
 function open(){closeAllCombos(combo);combo.classList.add('open');pop.classList.remove('hidden');lastComboOpenAt=Date.now();renderRadarList(combo,'');search.value='';setTimeout(function(){search.focus();},30);}
 function close(){combo.classList.remove('open');pop.classList.add('hidden');}
 field.addEventListener('click',function(e){e.stopPropagation();combo.classList.contains('open')?close():open();});
 field.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});
 search.addEventListener('input',function(){renderRadarList(combo,this.value);});
 search.addEventListener('keydown',function(e){if(e.key==='Escape'){close();field.focus();}else if(e.key==='Enter'){var first=combo.querySelector('.rcOpt');if(first){setRadarSlot(combo.dataset.slot,first.dataset.v);close();}}});
 combo.querySelector('.rcList').addEventListener('click',function(e){var opt=e.target.closest('.rcOpt');if(!opt)return;setRadarSlot(combo.dataset.slot,opt.dataset.v);close();});
});
document.addEventListener('click',function(e){if(!e.target.closest('.radarCombo'))closeAllCombos(null);});
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeAllCombos(null);});
// An open combo's popup tracks its field correctly while the page scrolls (it's absolutely
// positioned in normal flow), but that just means it keeps following the field and covering
// whatever content ends up underneath as you scroll past it. Close on scroll instead -- capture
// phase so this also fires for scrolling inside any nested scrollable container, not just window.
// Except the combo's own option list (.rcList) itself: it has its own internal scrollbar for long
// lists, and closing on every scroll tick inside it would make it impossible to ever scroll down
// to an option below the fold.
window.addEventListener('scroll',function(e){
 if(e.target&&e.target.closest&&e.target.closest('.rcList'))return;
 if(Date.now()-lastComboOpenAt<300)return;
 closeAllCombos(null);
},true);
// Bubble field medium filter
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.bubbleMedBtn');if(!b)return;bubbleMed=b.dataset.bm;$$('.bubbleMedBtn').forEach(function(x){x.classList.toggle('on',x===b);});if(typeof renderBubble==='function')renderBubble();});
on('#bubbleMin','input',e=>{bubbleMinScore=+e.target.value;const lbl=$('#bubbleMinLbl');if(lbl)lbl.textContent=bubbleMinScore>0?bubbleMinScore+'+':'Any';renderBubble();scheduleURLSync();});
document.addEventListener('change',function(e){var sel=e.target.closest&&e.target.closest('.radarAxisSel');if(!sel)return;setRadarAxis(+sel.dataset.axisI,sel.value);});
// Relationship graph: node + chip clicks
document.addEventListener('click',function(e){
 var node=e.target.closest&&e.target.closest('.gnode');
 if(node){renderGraph({type:node.dataset.gtype,key:node.dataset.gkey});return;}
 var chip=e.target.closest&&e.target.closest('.graphChip');
 if(chip){renderGraph({type:chip.dataset.gtype,key:chip.dataset.gkey});return;}
 var crumb=e.target.closest&&e.target.closest('.graphCrumb');
 if(crumb){var i=+crumb.dataset.i;var target=graphTrail[i];if(target){graphTrail=graphTrail.slice(0,i);renderGraph(target,true);}return;}
 var back=e.target.closest&&e.target.closest('#graphBack');
 if(back){if(graphTrail.length){var prev=graphTrail[graphTrail.length-1];graphTrail=graphTrail.slice(0,-1);renderGraph(prev,true);}return;}
 var home=e.target.closest&&e.target.closest('#graphHome');
 if(home){if(graphTrail.length){var first=graphTrail[0];graphTrail=[];renderGraph(first,true);}return;}
});
// Graph search: resolve a creator name or work title and center on it
(function(){var gs=$('#graphSearch');if(gs)gs.addEventListener('input',function(){var v=this.value.trim().toLowerCase();if(v.length<2)return;
 var cr=null;[directorsPantheon,gamingAuteurs,(typeof authorsPantheon!=='undefined'?authorsPantheon:[])].forEach(function(arr){arr.forEach(function(c){if(!cr&&c.name.toLowerCase().indexOf(v)>=0)cr=c.name;});});
 if(!cr){var byC={};ALL.forEach(function(x){if(x.creator&&x.creator.toLowerCase().indexOf(v)>=0)byC[x.creator]=(byC[x.creator]||0)+1;});var best=Object.keys(byC).sort(function(a,b){return byC[b]-byC[a];})[0];if(best)cr=best;}
 var work=ALL.find(function(x){return x.title.toLowerCase().indexOf(v)>=0;});
 // prefer exact-ish creator match if the query looks like a name; else prefer title
 if(cr&&(!work||v.split(' ').length>=2))renderGraph({type:'creator',key:cr});
 else if(work)renderGraph({type:'work',key:work.id});
 else if(cr)renderGraph({type:'creator',key:cr});
});})();
on('#creatorSeg','click',e=>{const b=e.target.closest('button');if(!b)return;state.creatorTab=b.dataset.tab;state.creatorSearch='';var cs=$('#creatorSearch');if(cs)cs.value='';renderCreators(state,ALL,$,$$);scheduleURLSync();});
on('#creatorSearch','input',e=>{state.creatorSearch=e.target.value;renderCreators(state,ALL,$,$$);scheduleURLSync();});
on('#creatorSearchScope','click',e=>{const b=e.target.closest('button');if(!b)return;state.creatorSearchScope=b.dataset.scope;$$('#creatorSearchScope button').forEach(x=>x.classList.toggle('on',x===b));renderCreators(state,ALL,$,$$);scheduleURLSync();});
// Creator Archives filters stack: Career AND You AND Match narrow the grid, then Sort + "then" order it.
function rerenderCreators(){renderCreators(state,ALL,$,$$);scheduleURLSync();}
on('#creatorSortSel','change',e=>{state.creatorSort=e.target.value;if(state.creatorThen===state.creatorSort)state.creatorThen='none';rerenderCreators();});
// The three score sliders (GOAT Match, Critical, Audience): far left is Any.
CREATOR_SLIDERS.forEach(d=>on('#'+d.el+'Range','input',e=>{const v=creatorMatchMin(e.target.value);state[d.state]=v?String(v):'all';rerenderCreators();}));
on('#creatorThenSel','change',e=>{state.creatorThen=e.target.value;rerenderCreators();});
on('#creatorCareerSeg','click',e=>{const b=e.target.closest('button[data-career]');if(!b)return;state.creatorCareer=b.dataset.career;rerenderCreators();});
on('#creatorOwnSel','change',e=>{state.creatorOwn=e.target.value;rerenderCreators();});
function resetCreatorFilters(){state.creatorCareer='all';state.creatorOwn='all';state.creatorMatch='all';state.creatorCrit='all';state.creatorAud='all';state.creatorSort='overall';state.creatorThen='none';rerenderCreators();}
on('#creatorReset','click',resetCreatorFilters);
on('#creatorGrid','click',e=>{if(e.target.closest('.creatorResetInline')){resetCreatorFilters();return;}const db=e.target.closest('.crDossierBtn');if(db){openCreatorDossier(db.dataset.name,ALL,$);return;}if(e.target.closest('.goatJump'))return;const f=e.target.closest('.flip');if(f)f.classList.toggle('flipped');});
// A button inside a card (Dossier) handles its own Enter/Space as a click; only the card itself flips.
on('#creatorGrid','keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;if(e.target.closest('.goatJump,button'))return;const f=e.target.closest('.flip');if(!f)return;e.preventDefault();f.classList.toggle('flipped');});
// Creator dossier: close on the backdrop, the close button, Esc, or any link into the Controller
// (the document-level .goatJump handler then does the jump); the Order/Show controls re-render it.
on('#creatorDossier','click',e=>{
 const el=$('#creatorDossier');
 if(e.target===el||e.target.closest('#crDosClose')){closeCreatorDossier($);return;}
 const sb=e.target.closest('#crDosSort button[data-v]');if(sb){crDossierSet('sort',sb.dataset.v);return;}
 const fb=e.target.closest('#crDosShow button[data-v]');if(fb){crDossierSet('show',fb.dataset.v);return;}
 if(e.target.closest('.goatJump'))closeCreatorDossier($);
});
function crDossierSet(k,v){dossierState[k]=v;const sc=$('#crDosScroll'),top=sc?sc.scrollTop:0;renderCreatorDossier(ALL,$);if(sc)sc.scrollTop=top;const b=$('#crDos'+(k==='sort'?'Sort':'Show')+' button[data-v="'+v+'"]');if(b)b.focus();}
document.addEventListener('keydown',e=>{
 const el=$('#creatorDossier');if(!el||el.classList.contains('hidden'))return;
 if(e.key==='Escape'){e.preventDefault();closeCreatorDossier($);return;}
 // Keep Tab inside the dialog while it is open.
 if(e.key==='Tab'){const f=Array.from(el.querySelectorAll('button,[tabindex]:not([tabindex="-1"])')).filter(x=>x.offsetParent!==null);if(!f.length)return;const first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
});
on('#collSeg','click',e=>{const b=e.target.closest('button');if(!b)return;state.collSeg=b.dataset.cs;$$('#collSeg button').forEach(x=>x.classList.toggle('on',x===b));renderCollection();if(state.collGroup==='series')renderCollectionSeries();if(state.collShelf)renderCollectionShelf();if(state.collUpgrade)renderUpgradeAudit();});
let collSearchT=null;
on('#collSearch','input',e=>{clearTimeout(collSearchT);const v=e.target.value;collSearchT=setTimeout(()=>{state.collSearchQ=v;renderCollection();if(state.collGroup==='series')renderCollectionSeries();if(state.collShelf)renderCollectionShelf();scheduleURLSync();},120);});
on('#collSortSel','change',e=>{state.collSort=e.target.value;renderCollection();if(state.collShelf)renderCollectionShelf();scheduleURLSync();});
// Collapse state for the Collection's medium / format sections. <details> fires `toggle` on the
// element itself and it doesn't bubble, so it's captured at the container instead of bound per
// section (the sections are re-rendered on every filter change). The .collAll buttons live inside
// the same container and are handled here too, before the goatJump delegate can see them.
on('#collFormats','click',e=>{
 const a=e.target.closest('.collAll');
 if(a){e.stopPropagation();collSetAllOpen(a.dataset.open==='1');return;}
});
$('#collFormats').addEventListener('toggle',e=>{
 const d=e.target;
 if(d&&d.tagName==='DETAILS'&&d.dataset.ck)collSetOpen(d.dataset.ck,d.open);
},true);
on('#seriesToggle','click',()=>{state.collGroup=state.collGroup==='series'?'format':'series';const on=state.collGroup==='series';const btn=$('#seriesToggle');btn.classList.toggle('border-cyan-500',on);btn.classList.toggle('text-cyan-300',on);btn.classList.toggle('bg-cyan-500/10',on);btn.textContent=on?'▤ Grouped by Series':'▤ Group by Series';$('#collSeries').classList.toggle('hidden',!on);if(on){state.collShelf=false;state.collUpgrade=false;$('#collShelf').classList.add('hidden');$('#collUpgrade').classList.add('hidden');var sb=$('#shelfToggle');sb.textContent='📚 Shelf View';sb.classList.remove('border-amber-500','text-amber-300','bg-amber-500/10');var ub=$('#upgradeToggle');ub.textContent='⬆ Upgrade Audit';ub.classList.remove('border-sky-500','text-sky-300','bg-sky-500/10');}$('#collFormats').classList.toggle('hidden',on||state.collShelf);if(on)renderCollectionSeries();});
on('#shelfToggle','click',()=>{state.collShelf=!state.collShelf;const on=state.collShelf;const btn=$('#shelfToggle');btn.classList.toggle('border-amber-500',on);btn.classList.toggle('text-amber-300',on);btn.classList.toggle('bg-amber-500/10',on);btn.textContent=on?'📚 Shelf View ✓':'📚 Shelf View';$('#collShelf').classList.toggle('hidden',!on);if(on){state.collGroup='format';$('#collSeries').classList.add('hidden');var gb=$('#seriesToggle');gb.textContent='▤ Group by Series';gb.classList.remove('border-cyan-500','text-cyan-300','bg-cyan-500/10');}if(on){state.collUpgrade=false;$('#collUpgrade').classList.add('hidden');var ub=$('#upgradeToggle');ub.textContent='⬆ Upgrade Audit';ub.classList.remove('border-sky-500','text-sky-300','bg-sky-500/10');}$('#collFormats').classList.toggle('hidden',on||state.collGroup==='series'||state.collUpgrade);if(on)renderCollectionShelf();});
on('#upgradeToggle','click',()=>{state.collUpgrade=!state.collUpgrade;const on=state.collUpgrade;const btn=$('#upgradeToggle');btn.classList.toggle('border-sky-500',on);btn.classList.toggle('text-sky-300',on);btn.classList.toggle('bg-sky-500/10',on);btn.textContent=on?'⬆ Upgrade Audit ✓':'⬆ Upgrade Audit';$('#collUpgrade').classList.toggle('hidden',!on);if(on){state.collGroup='format';state.collShelf=false;$('#collSeries').classList.add('hidden');$('#collShelf').classList.add('hidden');var gb=$('#seriesToggle');gb.textContent='▤ Group by Series';gb.classList.remove('border-cyan-500','text-cyan-300','bg-cyan-500/10');var sb=$('#shelfToggle');sb.textContent='📚 Shelf View';sb.classList.remove('border-amber-500','text-amber-300','bg-amber-500/10');}$('#collFormats').classList.toggle('hidden',on||state.collGroup==='series'||state.collShelf);if(on)renderUpgradeAudit();});
on('#exportBtn','click',()=>{try{const owned=ALL.filter(x=>x.owned).map(x=>({id:x.id,title:x.title,kind:x.kind,format:x.physFormat}));const wl=(typeof WL!=='undefined')?Object.keys(WL):[];const wlItems=wl.map(id=>{const x=byId.get(id);return x?{id:id,title:x.title,kind:x.kind}:{id:id};});const data={exported:new Date().toISOString(),app:'Omni-Media Ledger',totals:{works:ALL.length,owned:owned.length,watchlist:wl.length},watchlist:wlItems,ownedCollection:owned};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='omni-ledger-backup-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();document.body.removeChild(a);setTimeout(()=>URL.revokeObjectURL(url),1000);const btn=$('#exportBtn');const t=btn.textContent;btn.textContent='✓ Downloaded';setTimeout(()=>{btn.textContent=t;},1800);}catch(err){const btn=$('#exportBtn');btn.textContent='Export failed';setTimeout(()=>{btn.textContent='⬇ Export / Backup';},1800);}});
on('#familyLens','click',e=>{var b=e.target.closest('.familyTile');if(b)focusFamily(b.dataset.fam);});
on('#gapSeg','click',e=>{const b=e.target.closest('button');if(!b)return;state.gapFilter=b.dataset.gap;$$('#gapSeg button').forEach(x=>x.classList.toggle('on',x===b));renderPortraitGaps();});
on('#creatorGapSeg','click',e=>{const b=e.target.closest('button');if(!b)return;state.creatorGapFilter=b.dataset.cgap;$$('#creatorGapSeg button').forEach(x=>x.classList.toggle('on',x===b));renderCreatorBlindSpots();});
on('#portraitScopeSeg','click',e=>{const b=e.target.closest('button');if(!b)return;state.portraitScope=b.dataset.ps;$$('#portraitScopeSeg button').forEach(x=>x.classList.toggle('on',x===b));renderPortrait();scheduleURLSync();});
on('#tlScope','click',e=>{const b=e.target.closest('button');if(!b)return;tlScope=b.dataset.t;$$('#tlScope button').forEach(x=>x.classList.toggle('on',x===b));renderTimeline();});
on('#tlMedium','click',e=>{const b=e.target.closest('button');if(!b)return;tlMedium=b.dataset.tm;$$('#tlMedium button').forEach(x=>x.classList.toggle('on',x===b));renderTimeline();scheduleURLSync();});
on('#tlChart','click',e=>{
 const z=e.target.closest('.tlZoomBtn');
 if(z){e.stopPropagation();const g2=z.closest('.tlBar');if(g2){const ym=+g2.dataset.ymin;tlZoomDecade=(tlZoomDecade===ym)?null:ym;renderTimeline();var zb=$('#tlDecadeZoom');if(zb&&tlZoomDecade!=null)zb.scrollIntoView({behavior:'smooth',block:'nearest'});}return;}
 const g=e.target.closest('.tlBar');if(!g)return;
 const ymin=+g.dataset.ymin,ymax=+g.dataset.ymax,kind=g.dataset.kind;
 state.yearMin=ymin<=-9999?null:ymin;state.yearMax=ymax-1;
 const yminEl=$('#yearMin'),ymaxEl=$('#yearMax');if(yminEl)yminEl.value=state.yearMin!=null?state.yearMin:'';if(ymaxEl)ymaxEl.value=state.yearMax;
 if(kind){state.types=[kind];syncTypeSeg();}
 state.q='';const qi=$('#q');if(qi)qi.value='';
 const ap=$('#advPanel');if(ap&&ap.classList.contains('hidden')){ap.classList.remove('hidden');const caret=$('#advCaret');if(caret)caret.style.transform='rotate(90deg)';}
 syncAdvCount();switchView('controller');window.scrollTo({top:0,behavior:'smooth'});
});
on('#tlDecadeZoom','click',e=>{if(e.target.closest('#tlZoomClose')){tlZoomDecade=null;renderTimeline();}});
on('#tlEras','click',e=>{var b=e.target.closest('.eraMore');if(b){var box=$('#'+b.dataset.era);if(box){var open=!box.classList.contains('hidden');box.classList.toggle('hidden');b.textContent=open?'\u2295 Show all '+(parseInt(b.dataset.n)+8):'\u2296 Show less';}return;}var t=e.target.closest('.cardTitle');if(t&&t.dataset.flip){var it=byId.get(t.dataset.flip);if(it){clearAllFilters();state.q=it.title;var qinput=$('#q');if(qinput)qinput.value=it.title;switchView('controller');refresh();}}});
/* ===== Theme system ===== */
function applyTheme(t){
 if(t){document.body.setAttribute('data-theme',t);}else{document.body.removeAttribute('data-theme');}
 try{localStorage.setItem('omniLedgerTheme',t||'');}catch(e){console.warn('omniLedgerTheme failed',e);}
 var sel=$('#themeSel');if(sel&&sel.value!==(t||''))sel.value=t||'';
}
(function initTheme(){
 var saved='';try{saved=localStorage.getItem('omniLedgerTheme')||'';}catch(e){console.warn('omniLedgerTheme failed',e);}
 applyTheme(saved);
})();
on('#themeSel','change',e=>{applyTheme(e.target.value);});

/* ===== Personal profile: export / import / reset (Phase 2 of the sharing roadmap) =====
   Everything the taste engine reads lives on PERSONAL_PROFILE (see the PERSONAL PROFILE comment
   near the top of this script). This is the swap point for a new person: Export hands you that
   object (plus the watchlist, theme, and density prefs, so one file is a complete snapshot of a
   person, not just their taste weights) as JSON, Import overwrites it from a file and reloads,
   Reset writes an empty object and reloads. Once a profile has been saved this way, the hardcoded
   defaults baked into this specific copy of the file never re-apply -- see PROFILE_FROM_STORAGE
   above. Import accepts both this snapshot shape ({profile, watchlist, theme, density}) and a
   bare profile object with no wrapper (what PROFILE_TEMPLATE.md documents, and what every export
   before this feature produced) -- detected by whether the parsed JSON has a `profile` key. */
function applyImportedSnapshot(parsed){
 const isSnapshot=parsed&&typeof parsed.profile==='object'&&parsed.profile!==null&&!Array.isArray(parsed.profile);
 const profile=isSnapshot?parsed.profile:parsed;
 localStorage.setItem('omniLedgerProfile',JSON.stringify(profile));
 if(isSnapshot){
  if(parsed.watchlist&&typeof parsed.watchlist==='object'&&!Array.isArray(parsed.watchlist))localStorage.setItem('omniLedgerWatchlist',JSON.stringify(parsed.watchlist));
  if(typeof parsed.theme==='string')localStorage.setItem('omniLedgerTheme',parsed.theme);
  if(typeof parsed.density==='string')localStorage.setItem('omniLedgerDensity',parsed.density);
 }
}
on('#profileExportBtn','click',()=>{try{
 let watchlist={};try{watchlist=JSON.parse(localStorage.getItem('omniLedgerWatchlist')||'{}')||{};}catch(e){console.warn('omniLedgerWatchlist failed',e);}
 let theme='';try{theme=localStorage.getItem('omniLedgerTheme')||'';}catch(e){console.warn('omniLedgerTheme failed',e);}
 let density='0';try{density=localStorage.getItem('omniLedgerDensity')||'0';}catch(e){console.warn('omniLedgerDensity failed',e);}
 const snapshot={version:1,exported:new Date().toISOString(),profile:PERSONAL_PROFILE,watchlist:watchlist,theme:theme,density:density};
 const blob=new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='omni-ledger-profile.json';document.body.appendChild(a);a.click();document.body.removeChild(a);
}catch(e){alert('Export failed: '+e.message);}});
on('#profileImportInput','change',e=>{const file=e.target.files&&e.target.files[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const parsed=JSON.parse(reader.result);if(typeof parsed!=='object'||parsed===null||Array.isArray(parsed))throw new Error('File is not a profile object');applyImportedSnapshot(parsed);reloadWithMediaSync(PERSONAL_PROFILE);}catch(err){alert('Could not import that file: '+err.message);}};reader.readAsText(file);e.target.value='';});
on('#profileResetBtn','click',()=>{if(typeof confirm!=='undefined'&&!confirm('Reset your profile to blank? This clears your owned collection, declared canon, taste weights and watchlist in this browser. Export first if you want to keep a copy.'))return;localStorage.setItem('omniLedgerProfile','{}');localStorage.setItem('omniLedgerWatchlist','{}');reloadWithMediaSync(PERSONAL_PROFILE);});
// "Start from the PK Sample" onboarding copies PK's own ~70 pre-rated books (see the
// !PROFILE_FROM_STORAGE seed ratings above) into whoever picks it as a starting point, same as it
// copies the sample's tiers/owned collection/taste weights -- by design, so a fresh account isn't
// staring at an empty app. But a rating is a much more personal, specific claim ("I give this a
// 9.5") than a starter tier or genre weight, and someone who took the sample as a base to build
// their OWN account on may want every one of those ratings gone without also losing the owned
// collection, tiers, or taste weights the full Reset above would wipe. This clears only
// PERSONAL_PROFILE.ratings, through the normal mutateProfile path (same local save + cloud sync +
// re-render as every other profile edit), so a user's own ratings are always exactly, and only,
// what they entered through the Rate popup themselves from that point on.
on('#profileClearRatingsBtn','click',()=>{
 const n=Object.keys(PERSONAL_PROFILE.ratings||{}).length;
 if(!n){alert('No personal ratings to clear.');return;}
 if(typeof confirm!=='undefined'&&!confirm('Clear all '+n+' personal rating'+(n===1?'':'s')+' (the 0-10 scores from the Rate popup)? Your owned collection, tiers, and taste weights are untouched. This cannot be undone.'))return;
 mutateProfile(p=>{p.ratings={};});
});

/* ===== Normalized gold/silver/bronze/owned sync (supabase/schema.sql media_status) =====
   Every reload site below writes a new omniLedgerProfile to localStorage and then reloads the
   page for the scoring pipeline to recompute from -- this diffs the profile just written against
   the one still live in memory (PERSONAL_PROFILE, not yet overwritten since the write goes
   straight to localStorage) and turns the change into a handful of media_status upserts/deletes,
   so the exact gold/silver/bronze/owned status driving recommendations locally is also queryable
   per title in the DB, not just locked inside the profiles.data jsonb blob. */
function computeMediaStatusMap(p){
 var m={};
 function ensure(id){return m[id]||(m[id]={tier:null,owned:false,rating:null});}
 (p.declaredGoatIds||[]).forEach(function(id){ensure(id).tier='gold';});
 (p.silverTierIds||[]).forEach(function(id){var e=ensure(id);if(!e.tier)e.tier='silver';});
 (p.bronzeTierIds||[]).forEach(function(id){var e=ensure(id);if(!e.tier)e.tier='bronze';});
 Object.keys(p.ownedMedia||{}).forEach(function(id){ensure(id).owned=true;});
 (p.ownedGameIds||[]).forEach(function(id){ensure(id).owned=true;});
 Object.keys(p.ownedBooksExtra||{}).forEach(function(id){ensure(id).owned=true;});
 Object.keys(p.ratings||{}).forEach(function(id){var rv=p.ratings[id];if(typeof rv==='number')ensure(id).rating=rv;});
 return m;
}
function diffMediaStatus(oldProfile,newProfile){
 var before=computeMediaStatusMap(oldProfile||{}),after=computeMediaStatusMap(newProfile||{});
 var ids={};
 Object.keys(before).forEach(function(id){ids[id]=1;});
 Object.keys(after).forEach(function(id){ids[id]=1;});
 var rows=[];
 Object.keys(ids).forEach(function(id){
  var b=before[id]||{tier:null,owned:false,rating:null},a=after[id]||{tier:null,owned:false,rating:null};
  if(b.tier!==a.tier||b.owned!==a.owned||b.rating!==a.rating)rows.push({id:id,tier:a.tier,owned:a.owned,rating:a.rating});
 });
 return rows;
}
// `oldProfile` is whatever the change should be diffed against -- PERSONAL_PROFILE for a normal
// edit to the user's own already-loaded profile, or {} for a first-run/onboarding write where
// PERSONAL_PROFILE on index.html still holds Payton's hardcoded sample data rather than this
// visitor's (still-blank) actual profile. Reads the freshly written omniLedgerProfile straight
// back out of localStorage rather than taking it as a parameter, so every reload site can call
// this the same way regardless of how it built its new profile.
function reloadWithMediaSync(oldProfile){
 var newProfile={};
 try{newProfile=JSON.parse(localStorage.getItem('omniLedgerProfile')||'{}');}catch(e){console.warn('omniLedgerProfile failed',e);}
 var rows=diffMediaStatus(oldProfile,newProfile);
 if(typeof window.__omniReloadAfterSync==='function')window.__omniReloadAfterSync(rows);
 else location.reload();
}

/* ===== In-app profile editor: declare / own / boost from any card, no JSON editing required =====
   PERSONAL_PROFILE at this point in execution already holds the fully resolved current profile,
   whether that came from defaults or from localStorage -- so mutating a clone of it, saving that
   clone, and then adopting it in place is correct either way, without needing to special-case
   PROFILE_FROM_STORAGE.

   This used to write the profile and then reload the whole page, because the scoring pipeline
   only ran once, at module evaluation: a reload was the only way to get it to run again. That
   made the most-used interaction in the app -- clicking Gold, or Owned, on a card -- cost a full
   navigation: a white flash, every script and stylesheet re-parsed, all 700-odd corpus items
   re-scored from scratch, every tab re-rendered, expanded cards collapsed, and (when signed in)
   up to fifteen seconds of blocking cloud sync first, because the reload would otherwise race the
   write. Marking a shelf's worth of films owned meant sitting through that once per film.

   The pipeline is now a function (recomputeProfileDerived), so the click does what it looks like
   it does: update the profile, recompute the scores, re-render what is on screen. Same result,
   same numbers -- the recompute resets every field it derives, so a run of it is identical to a
   fresh boot -- but instantly, without losing the tab, the scroll position, the filters, or the
   card you had open. The cloud sync is no longer in the critical path either: it is fired in the
   background and reports itself in the sync pill, since with no navigation coming there is
   nothing to race. */
/* Which hidden tabs are showing pre-edit state and need re-rendering before they are looked at.
   Re-rendering all of them on every click is the obvious thing to do and it is what this did
   first, but it cost about 600ms of blocked main thread per click on a 2,500-item corpus -- most
   of it spent rebuilding six tabs nobody was looking at, and all of it paid again on the next
   click. Marking them instead defers that work to the moment a tab is actually opened, where it
   is one render the person is waiting for anyway rather than a stall between every click.

   Only the tabs switchView does NOT already rebuild belong here. refresh() re-renders the
   controller, viz, watchlist and the Collection's main list from live data every time a tab is
   opened, and switchView calls renderPortrait/renderTimeline itself, so those are never stale. */
const DEFERRED_PROFILE_VIEWS=['goat','creators','contenders','matrix'];
const profileDirtyViews={};
// The Collection's alternate layouts (Group by Series, Shelf View, Upgrade Audit) are rendered
// into their own containers and are not touched by refresh(), so they are tracked alongside.
let collectionExtrasDirty=false;
function renderCollectionExtras(){
 if(state.collGroup==='series'&&typeof renderCollectionSeries==='function')renderCollectionSeries();
 if(state.collShelf&&typeof renderCollectionShelf==='function')renderCollectionShelf();
 if(state.collUpgrade&&typeof renderUpgradeAudit==='function')renderUpgradeAudit();
}
function renderDeferredProfileView(v){
 if(v==='goat'){
  if(typeof renderGoat==='function')renderGoat();
  // The GOAT tab's "Search & Build Your Favorites" pane is driven by whatever is typed into it and
  // renderGoat does not touch it -- and it is exactly where a run of tier clicks happens.
  if(typeof renderGoatSearchResults==='function')renderGoatSearchResults();
 }
 else if(v==='creators'&&typeof renderCreators==='function')renderCreators(state,ALL,$,$$);
 else if(v==='contenders'&&typeof renderContenders==='function'){syncPkWatchlist();renderContenders();renderHeadStats();}
 else if(v==='matrix'&&typeof renderMatrices==='function')renderMatrices(ALL,$,$$);
}
/* Everything cardHTML reads straight off the profile rather than off the work it is drawing:
   boosted-genre and boosted-vibe stars, the creator weight stepper, a book's affinity button. A
   change to any of them can alter a card whose own score never moved, so when one of these differs
   the whole grid is redrawn and no changed-set shortcut is taken. */
const CARD_PROFILE_KEYS=['genreBoost','vibeBoost','creatorBoost','bookCreatorBoost'];
function cardProfileFingerprint(p){
 return CARD_PROFILE_KEYS.map(function(k){try{return JSON.stringify(p[k]||null);}catch(e){return '?';}}).join('\u0001');
}
// Per-work derived state, in the form a card actually renders it. Compared before and after a
// recompute to find the works that changed -- for a tier or own click that is exactly one.
function derivedStateOf(x){
 return x.gm+'|'+(x.goat?1:0)+(x.silver?1:0)+(x.bronze?1:0)+(x.owned?1:0)+(x.ownedBoost?1:0)
  +'|'+(x.physFormat||'')+'|'+(x.gmOverride||'')+'|'+x.gmBoostTotal
  // whyRecommended cites only what one of these backs, so a change in them redraws the card.
  +'|'+(x.gmBoosts||[]).filter(b=>b[2]>0).map(b=>b[0]+':'+b[1]).join(',');
}
function derivedSnapshot(){
 const m=new Map();
 ALL.forEach(function(x){m.set(x.id,derivedStateOf(x));});
 return m;
}
/* A card does not only render its own work. Exactly two things on it read the rest of the corpus,
   and both have to be accounted for or a patched grid drifts out of step with a full redraw:

     whyRecommended(it)     -- cites a Gold/Silver/Bronze/owned work that shares it's creator, a
                               genre family, or its vibe. Tiering anything can therefore change the
                               "because you liked ..." line on OTHER cards.
     crossMediumPairings(it)-- ranks works of a DIFFERENT medium that share a genre tag or the vibe,
                               ordered partly by their match score. Moving one work's score can
                               reorder the three pairings shown on those cards.

   Nothing else in cardHTML or its helpers touches ALL or byId (checked one by one), so widening
   the changed set along exactly those relationships makes the patched grid provably identical to
   a full redraw -- which the regression suite then asserts directly, per sort and per tier button,
   so this stops being a claim and becomes a test. */
function expandChangedIds(changed){
 if(!changed||!changed.size)return changed;
 const creators=new Set(),fams=new Set(),vibes=new Set(),genresByKind={};
 changed.forEach(function(id){
  const x=byId.get(id);if(!x)return;
  if(x.creator)creators.add(x.creator);
  (x.fam||[]).forEach(function(f){fams.add(f);});
  if(x.vibe)vibes.add(x.vibe);
  const g=genresByKind[x.kind]||(genresByKind[x.kind]=new Set());
  (x.genres||[]).forEach(function(t){g.add(t);});
 });
 const otherKinds=Object.keys(genresByKind);
 const out=new Set(changed);
 ALL.forEach(function(x){
  if(out.has(x.id))return;
  if(creators.has(x.creator)||vibes.has(x.vibe)){out.add(x.id);return;}
  if((x.fam||[]).some(function(f){return fams.has(f);})){out.add(x.id);return;}
  for(let i=0;i<otherKinds.length;i++){
   if(otherKinds[i]===x.kind)continue; // pairings only ever look at a different medium
   const g=genresByKind[otherKinds[i]];
   if((x.genres||[]).some(function(t){return g.has(t);})){out.add(x.id);return;}
  }
 });
 return out;
}
function changedSince(before){
 const out=new Set();
 ALL.forEach(function(x){if(before.get(x.id)!==derivedStateOf(x))out.add(x.id);});
 return out;
}
// Render whatever is on screen right now, and mark the rest as owing a render.
function rerenderAfterProfileChange(changedIds){
 const y=window.scrollY||window.pageYOffset||0;
 // Cards the person has opened. patchControllerGrid carries this across its own rebuilds, but a
 // full redraw replaces the grid wholesale, so remember them here and put them back afterwards --
 // clicking a medal on an expanded card should never close it, whichever path renders it.
 const openIds=[];
 try{
  $$('#grid .panel').forEach(function(card){
   const sf=card.querySelector('.summaryFace'),head=card.querySelector('.cardHead');
   if(sf&&head&&!sf.classList.contains('hidden'))openIds.push(head.dataset.id);
  });
 }catch(e){console.warn('open panel id collection failed',e);}
 try{
  DEFERRED_PROFILE_VIEWS.forEach(function(v){if(v!==state.view)profileDirtyViews[v]=true;});
  collectionExtrasDirty=(state.view!=='collection');
  refresh(changedIds);
  renderHeadStats();
  if(state.view==='collection')renderCollectionExtras();
  if(state.view==='portrait'&&typeof renderPortrait==='function')renderPortrait();
  if(state.view==='timeline'&&typeof renderTimeline==='function')renderTimeline();
  renderDeferredProfileView(state.view);
  openIds.forEach(function(id){
   const head=$('#grid .cardHead[data-id="'+id+'"]');
   if(head)setCardExpanded(head.closest('.panel'),true);
  });
 }catch(e){console.warn('Re-render after profile change failed:',e);}
 // A re-render replaces innerHTML, which can briefly change the page height; restoring the offset
 // keeps a click on a card deep in a long list from jumping the viewport.
 window.scrollTo(0,y);
}
/* ===== Changes saved somewhere else: another tab, or another device merged in by the cloud sync =====
   Every write stores this tab's whole profile or watchlist, so a tab working from an older copy used
   to erase whatever another tab -- or a merge with another device (mergeAndWrite in index.html) --
   had saved since. Each writer now remembers the stored string it last read or wrote, and anything
   else found in storage is adopted first: when another tab's write fires the storage event, when
   account-sync announces a merge (omni:stored-state-changed), and at the start of every edit, as a
   backstop for an event that has not arrived yet. The edit then lands on top of the newer copy. */
function noteStoredState(){
 try{_profileRawSeen=localStorage.getItem('omniLedgerProfile');_wlRawSeen=localStorage.getItem('omniLedgerWatchlist');}catch(e){console.warn('reading stored state failed',e);}
}
function adoptStoredState(){
 const out={profile:false,watchlist:null};
 // A tab whose account is no longer the one stored in this browser (another tab signed into someone
 // else -- see ownsStorage in index.html) must not take that other account's profile into memory.
 if(typeof window.__omniStorageOwned==='function'&&!window.__omniStorageOwned())return out;
 let raw,wraw;
 try{raw=localStorage.getItem('omniLedgerProfile');wraw=localStorage.getItem('omniLedgerWatchlist');}catch(e){return out;}
 if(raw!==_profileRawSeen){
  _profileRawSeen=raw;
  let p;
  try{p=raw==null?null:JSON.parse(raw);}catch(e){p=null;}
  if(p&&typeof p==='object'&&!Array.isArray(p)&&raw!==JSON.stringify(PERSONAL_PROFILE)){
   Object.keys(PERSONAL_PROFILE).forEach(function(k){delete PERSONAL_PROFILE[k];});
   Object.assign(PERSONAL_PROFILE,p);
   try{recomputeProfileDerived();}catch(e){console.error('recomputeProfileDerived failed adopting a profile saved elsewhere:',e);}
   out.profile=true;
  }
 }
 if(wraw!==_wlRawSeen){
  _wlRawSeen=wraw;
  let w;
  try{w=wraw==null?{}:JSON.parse(wraw);}catch(e){w=null;}
  if(w&&typeof w==='object'&&!Array.isArray(w)){
   const changed=new Set();
   Object.keys(WL).concat(Object.keys(w)).forEach(function(id){if(JSON.stringify(WL[id])!==JSON.stringify(w[id]))changed.add(id);});
   WL=w;
   if(changed.size)out.watchlist=changed;
  }
 }
 return out;
}
function showAdoptedState(ch){
 if(!ch.profile&&!ch.watchlist)return;
 if(ch.watchlist){
  ch.watchlist.forEach(function(id){refreshDoneUI(id);});
  updateWlNav();
  // Recommendations skip finished titles; a profile change already rebuilt them.
  if(!ch.profile){try{rebuildGeneratedRecs();}catch(e){console.warn('rebuildGeneratedRecs failed',e);}}
 }
 if(state.view==='goat')renderDeferredProfileView('goat');else profileDirtyViews.goat=true;
 rerenderAfterProfileChange(null);
}
function applyStoredLook(){
 let t,d;
 try{t=localStorage.getItem('omniLedgerTheme')||'';d=localStorage.getItem('omniLedgerDensity')||'0';}catch(e){return;}
 if((document.body.getAttribute('data-theme')||'')!==t)applyTheme(t);
 const on=d==='1';
 if(document.body.classList.contains('compact')!==on){
  document.body.classList.toggle('compact',on);
  const b=$('#densityBtn');if(b){b.textContent=on?'▤ Comfortable':'▦ Compact';b.classList.toggle('border-teal-500',on);b.classList.toggle('text-teal-300',on);}
 }
}
function syncFromStorage(){const ch=adoptStoredState();showAdoptedState(ch);applyStoredLook();return ch;}
window.addEventListener('storage',function(e){
 if(e.storageArea===localStorage&&(e.key===null||/^omniLedger(Profile|Watchlist|Theme|Density)$/.test(e.key)))syncFromStorage();
});
window.addEventListener('omni:stored-state-changed',function(){syncFromStorage();});
function mutateProfile(mutatorFn,forceFullRender){
 // Start from the newest stored copy: another tab (or a merge with another device) may have saved
 // since this one last read it, and this edit must land on top of that, not over it.
 const adopted=adoptStoredState();
 if(adopted.watchlist)showAdoptedState({watchlist:adopted.watchlist});
 if(adopted.profile)forceFullRender=true;
 let snapshot;
 try{snapshot=JSON.parse(JSON.stringify(PERSONAL_PROFILE));}catch(e){alert('Could not read current profile: '+e.message);return;}
 try{mutatorFn(snapshot);}catch(e){alert('Could not apply that change: '+e.message);return;}
 // "Not interested" was removed; a list left over from it has nothing left to read it.
 delete snapshot.notInterested;
 // Diffed before PERSONAL_PROFILE is overwritten, so the media_status rows describe what actually
 // changed in this one edit rather than the whole profile.
 let rows=[];
 try{rows=diffMediaStatus(PERSONAL_PROFILE,snapshot);}catch(e){console.warn('diffMediaStatus failed',e);}
 // Taken before the recompute, compared after, so the re-render knows which cards can possibly
 // look different. A tier or own click moves exactly one work; redrawing the other 99 on screen
 // is most of what a click used to cost.
 const beforeDerived=derivedSnapshot();
 const cardKeysMoved=(cardProfileFingerprint(PERSONAL_PROFILE)!==cardProfileFingerprint(snapshot));
 try{const written=JSON.stringify(snapshot);localStorage.setItem('omniLedgerProfile',written);_profileRawSeen=written;localStorage.setItem('omniLedgerOnboarded','1');}catch(e){alert('Could not save: '+e.message);return;}
 // Adopted in place rather than rebound: PERSONAL_PROFILE is referenced directly by name all over
 // this file, so the object identity has to survive the edit.
 Object.keys(PERSONAL_PROFILE).forEach(function(k){delete PERSONAL_PROFILE[k];});
 Object.assign(PERSONAL_PROFILE,snapshot);
 // Unlike every step above, a throw here used to propagate straight out of the click handler:
 // the profile write had already landed, but the derived fields (x.owned, x.gm, ...) that cards
 // actually read never got recomputed and no re-render ever ran, so the click looked like a
 // total no-op -- correct underneath, frozen on screen -- with nothing but a console error to
 // show for it. Caught here so a bad derived-state edge case degrades to a stale-but-recoverable
 // screen (the next click re-enters this same function and gets another chance) instead of a
 // silently dead one.
 try{recomputeProfileDerived();}catch(e){console.error('recomputeProfileDerived failed after a profile change -- the edit was saved, but on-screen state may be stale until this is fixed:',e);}
 // null means "assume anything may have changed" -- the honest answer whenever a profile key the
 // cards read directly has moved. Owned toggles force it too: the green "Owned" pill wasn't
 // reliably repainting through the partial patch path, so own/unown always gets a full redraw
 // of whatever's on screen instead of chasing that patch bug.
 rerenderAfterProfileChange((cardKeysMoved||forceFullRender)?null:expandChangedIds(changedSince(beforeDerived)));
 // A monotonic "the profile changed and the app has caught up" counter. With no navigation to
 // watch for any more, this is what the regression suite waits on to know a tier click actually
 // landed, and it is a useful thing to watch from a console for the same reason.
 try{window.__omniProfileRevision=(window.__omniProfileRevision||0)+1;}catch(e){console.warn('profile revision counter failed',e);}
 // Fire-and-forget: the local write above already landed, and the sync pill in the header reports
 // success or failure. Falls back to the debounced sync that the localStorage write itself
 // schedules if this hook isn't present.
 if(typeof window.__omniSyncAfterChange==='function')window.__omniSyncAfterChange(rows);
}
function toggleDeclaredFavorite(id){
 mutateProfile(p=>{
  p.declaredGoatIds=p.declaredGoatIds||[];
  const i=p.declaredGoatIds.indexOf(id);
  if(i>=0)p.declaredGoatIds.splice(i,1);else p.declaredGoatIds.push(id);
 });
}
function toggleOwned(id,kind){
 mutateProfile(p=>{
  if(kind==='movie'||kind==='tv'){
   p.ownedMedia=p.ownedMedia||{};
   if(p.ownedMedia[id])delete p.ownedMedia[id];else p.ownedMedia[id]='Owned';
  }else if(kind==='book'){
   p.ownedBooksExtra=p.ownedBooksExtra||{};
   if(p.ownedBooksExtra[id])delete p.ownedBooksExtra[id];else p.ownedBooksExtra[id]='Owned';
  }else if(kind==='game'){
   p.ownedGameIds=p.ownedGameIds||[];
   const i=p.ownedGameIds.indexOf(id);
   if(i>=0)p.ownedGameIds.splice(i,1);else p.ownedGameIds.push(id);
  }
 },true);
}
// Nudges a creator's weight up OR down (delta can be negative -- "the opposite of boosting"):
// bounded to [-20,20], and an entry that lands back on exactly 0 is removed rather than kept
// around as a no-op weight, so a creator you've never touched shows no boost/bury state at all.
function bumpCreatorBoost(name,kind,delta){
 mutateProfile(p=>{
  const key=kind==='book'?'bookCreatorBoost':'creatorBoost';
  p[key]=p[key]||[];
  const existing=p[key].find(e=>e[0]===name);
  if(existing){
   existing[1]=Math.max(-20,Math.min(20,existing[1]+delta));
   if(existing[1]===0)p[key]=p[key].filter(e=>e!==existing);
  }else if(delta!==0){
   p[key].push([name,Math.max(-20,Math.min(20,delta))]);
  }
 });
}
function toggleGenreBoost(genre){
 mutateProfile(p=>{
  p.genreBoost=p.genreBoost||[];
  const key=genre.toLowerCase();
  const i=p.genreBoost.findIndex(g=>g[0]===key);
  if(i>=0)p.genreBoost.splice(i,1);else p.genreBoost.push([key,5]);
 });
}
function toggleVibeBoost(vibe){
 mutateProfile(p=>{
  p.vibeBoost=p.vibeBoost||{};
  if(p.vibeBoost[vibe])delete p.vibeBoost[vibe];else p.vibeBoost[vibe]=5;
 });
}
function toggleSilverTier(id){
 mutateProfile(p=>{
  p.silverTierIds=p.silverTierIds||[];
  const i=p.silverTierIds.indexOf(id);
  if(i>=0)p.silverTierIds.splice(i,1);else p.silverTierIds.push(id);
 });
}
function toggleBronzeTier(id){
 mutateProfile(p=>{
  p.bronzeTierIds=p.bronzeTierIds||[];
  const i=p.bronzeTierIds.indexOf(id);
  if(i>=0)p.bronzeTierIds.splice(i,1);else p.bronzeTierIds.push(id);
 });
}
// Hiding a recommendation: some picks are permanently uninteresting to you (a creator you're just
// not into, an approximate hand-curated guess that missed) and re-seeing them every visit is worse
// than useless -- it's a taste signal the recs panel ignores. Identity is per-category since the
// same title could plausibly appear in two different curated lists with two different "why"s.
function recKey(cat,it){return cat+'|'+(it.q||it.n);}
function hideRec(cat,key){
 mutateProfile(p=>{
  p.hiddenRecs=p.hiddenRecs||[];
  if(p.hiddenRecs.indexOf(key)<0)p.hiddenRecs.push(key);
 });
}
function unhideAllRecsInCat(cat){
 mutateProfile(p=>{
  p.hiddenRecs=(p.hiddenRecs||[]).filter(function(k){return k.indexOf(cat+'|')!==0;});
 });
}
function unhideAllRecs(){
 mutateProfile(p=>{p.hiddenRecs=[];});
}
// Drag-and-drop re-tiering (GOAT Profile's per-medium Gold/Silver/Bronze columns): moves `id`
// cleanly into exactly `targetTier`, removing it from whichever of the three lists it was already
// in first -- the same net effect as clicking the old tier button off and the new one on, done as
// one profile mutation/reload instead of two, so the GOAT match weight lands on the target tier's
// value directly rather than passing through "untiered" in between.
function moveToTier(id,targetTier){
 var x=byId.get(id);if(!x)return;
 var currentTier=x.goat?'gold':x.silver?'silver':x.bronze?'bronze':null;
 if(currentTier===targetTier)return;
 mutateProfile(function(p){
  p.declaredGoatIds=(p.declaredGoatIds||[]).filter(function(i){return i!==id;});
  p.silverTierIds=(p.silverTierIds||[]).filter(function(i){return i!==id;});
  p.bronzeTierIds=(p.bronzeTierIds||[]).filter(function(i){return i!==id;});
  if(targetTier==='gold')p.declaredGoatIds.push(id);
  else if(targetTier==='silver')p.silverTierIds.push(id);
  else if(targetTier==='bronze')p.bronzeTierIds.push(id);
 });
}
// Your personal 0-10 rating (one decimal) on any work, any medium -- optional, cleared by leaving
// it blank. Unlike a tier click, this also reshapes OTHER cards' GOAT Match (it feeds the genre/
// vibe affinity engine, see deriveAutoTasteBoosts) and the patched-grid fast path only ever proves
// itself safe for the ONE card whose own fields changed, so this always asks for a full redraw
// rather than trying to chase every card a rating could indirectly move -- same call as toggleOwned
// makes for the same reason.
function setRating(id,value){
 const v=Math.max(0,Math.min(10,Math.round(value*10)/10));
 mutateProfile(p=>{
  p.ratings=p.ratings||{};
  p.ratings[id]=v;
 },true);
}
function clearRating(id){
 mutateProfile(p=>{
  if(p.ratings)delete p.ratings[id];
 },true);
}
// Owned-format tracking: which physical edition you actually have. Movies/TV pick from
// DVD/Blu-ray/4K/Box Set, books from Hardcover/Paperback/Box Set -- stored on the same profile keys the adapter
// layer already reads (ownedMedia for movie/tv, ownedBooksExtra for book), so this doesn't need
// any new sync plumbing: it rides the existing profile jsonb blob to Supabase and every existing
// export/import. Clicking the already-active format clears it back to a bare "owned" (no edition
// declared yet) instead of being a no-op, so a mis-click is one click to undo.
const OWNED_FORMATS={movie:['DVD','Blu-ray','4K','Box Set'],tv:['DVD','Blu-ray','4K','Box Set'],book:['Hardcover','Paperback','Box Set']};
// Shared per-format color so the same edition always reads the same way everywhere it shows up
// (Collection format groups, the per-item picker). DVD orange, Blu-ray blue, 4K near-black --
// picked to loosely evoke each format's real-world case color, not just an arbitrary palette slot.
// ac = accent: a variant used for text/bars against the app's own dark background, where the
// near-black 4K swatch itself would be invisible.
const FMT_STYLE={
 '4K':{bg:'#0a0a0c',fg:'#e2e8f0',bd:'#475569',ac:'#94a3b8'},
 'Blu-ray':{bg:'#2563eb',fg:'#eff6ff',bd:'#2563eb',ac:'#60a5fa'},
 'DVD':{bg:'#f97316',fg:'#1a0f00',bd:'#f97316',ac:'#fb923c'},
 'Box Set':{bg:'#22d3ee',fg:'#032b30',bd:'#22d3ee',ac:'#22d3ee'},
 'Hardcover':{bg:'#86efac',fg:'#052e12',bd:'#86efac',ac:'#86efac'},
 'Paperback':{bg:'#a3e635',fg:'#1a2e05',bd:'#a3e635',ac:'#a3e635'},
 'Games':{bg:'#fbbf24',fg:'#221600',bd:'#fbbf24',ac:'#fbbf24'}
};
function fmtStyle(f){return FMT_STYLE[f]||{bg:'#94a3b8',fg:'#0B0F19',bd:'#94a3b8',ac:'#94a3b8'};}
function setPhysFormat(id,kind,fmt){
 mutateProfile(p=>{
  if(kind==='movie'||kind==='tv'){
   p.ownedMedia=p.ownedMedia||{};
   p.ownedMedia[id]=(p.ownedMedia[id]===fmt)?'Owned':fmt;
  }else if(kind==='book'){
   p.ownedBooksExtra=p.ownedBooksExtra||{};
   p.ownedBooksExtra[id]=(p.ownedBooksExtra[id]===fmt)?'Owned':fmt;
  }
 });
}
function formatPickerHTML(x){
 const opts=OWNED_FORMATS[x.kind];if(!opts||!x.owned)return '';
 return '<div class="flex items-center flex-wrap gap-1 mt-1.5" title="Which edition you own">'
  +opts.map(function(f){const active=x.physFormat===f;const fs=fmtStyle(f);
   return '<button type="button" class="profEditBtn" data-act="setformat" data-id="'+x.id+'" data-kind="'+x.kind+'" data-fmt="'+esc(f)+'" style="font-size:9.5px;padding:2px 7px;border-radius:9999px;border:1px solid '+(active?fs.bd:'var(--border-2,#334155)')+';background:'+(active?fs.bg:'transparent')+';color:'+(active?fs.fg:'#94a3b8')+'" title="'+(active?'You own this on '+f+' — click to clear':'Mark as owned on '+f+'')+'">'+(active?'✓ ':'')+f+'</button>';}).join('')
  +'</div>';
}
/* ===== Completed (watched / read / played) from any card =====
   Everything that shows a title's watch state is redrawn in place here rather than through
   mutateProfile: completion is not part of the taste profile, so there is nothing to re-score --
   only the card's corner, its tier row, the nav count, and whichever list is filtered by it. */
function refreshDoneUI(id){
 const it=byId.get(id);if(!it)return;
 $$('.wlBtn[data-wl="'+id+'"]').forEach(function(b){b.outerHTML=wlCornerHTML(it);});
 // A Quick Look already drawn says whether this is a discovery; finishing (or un-finishing) it changes
 // that, so redraw it in place, open or closed as it was.
 $$('.doneSeg[data-id="'+id+'"]').forEach(function(b){
  const sf=b.closest('.panel')&&b.closest('.panel').querySelector('.summaryFace:not([data-lazy])');
  if(!sf)return;
  const tmp=document.createElement('div');tmp.innerHTML=summaryHTML(it);
  const fresh=tmp.firstElementChild;fresh.classList.toggle('hidden',sf.classList.contains('hidden'));sf.replaceWith(fresh);
 });
 $$('.doneSeg[data-id="'+id+'"]').forEach(function(b){b.outerHTML=doneSegHTML(it,b.classList.contains('tierSegRoomy'));});
}
function afterWatchStateChange(id){
 refreshDoneUI(id);
 updateWlNav();
 // Recommendations skip what you have finished (see buildGeneratedRec), so they owe a rebuild --
 // the GOAT tab is re-rendered when next opened, like after any profile edit.
 try{rebuildGeneratedRecs();}catch(e){console.warn('rebuildGeneratedRecs failed',e);}
 if(state.view==='goat')renderDeferredProfileView('goat');else profileDirtyViews.goat=true;
 if(state.view==='watchlist')renderWatchlist();
 else if(state.view==='controller'&&(state.doneOnly||state.notDoneOnly))refresh();
 else if(state.view==='timeline'&&tlScope==='done'&&typeof renderTimeline==='function')renderTimeline();
}
function setDoneFromUI(id,v){
 const it=byId.get(id);if(!it)return;
 const wasQueued=wlQueued(id);
 wlSetDone(id,v);
 afterWatchStateChange(id);
 if(v)showDoneToast(it,wasQueued);
 else hideToast();
}
// A small, self-dismissing confirmation, so a one-tap action that files a title somewhere else
// (the Watchlist tab's Completed section) says where it went, offers the natural next step (rate
// it -- finishing something is exactly when you have an opinion), and can be undone.
let _toastT=null;
function hideToast(){const t=$('#appToast');if(t)t.classList.remove('show');clearTimeout(_toastT);}
function showToast(html,ms){
 let t=$('#appToast');
 if(!t){t=document.createElement('div');t.id='appToast';t.setAttribute('role','status');t.setAttribute('aria-live','polite');document.body.appendChild(t);}
 t.innerHTML=html;
 // Re-trigger the slide-in even when a previous toast is still up.
 t.classList.remove('show');void t.offsetWidth;t.classList.add('show');
 clearTimeout(_toastT);_toastT=setTimeout(hideToast,ms||6000);
 return t;
}
function showDoneToast(it,wasQueued){
 const verb=doneVerb(it);
 const t=showToast('<span class="toastMsg"><b style="color:'+DONE_COLOR+'">\u2713 '+verb+'</b> \u00b7 '+esc(it.title)
  +' <span class="toastSub">'+(wasQueued?'moved from Up Next to':'added to')+' Watchlist \u203a Completed'+(wlBuying(it.id)?' \u00b7 still on To Buy':'')+'</span></span>'
  +'<span class="toastActions">'
  +(it.myRating==null?'<button type="button" class="presetBtn" data-toast="rate">\u2606 Rate it</button>':'')
  +'<button type="button" class="presetBtn" data-toast="view">View</button>'
  +'<button type="button" class="presetBtn" data-toast="undo">Undo</button></span>'
  +'<button type="button" class="toastClose" data-toast="close" aria-label="Dismiss">\u2715</button>',7000);
 t.dataset.id=it.id;
}
document.addEventListener('click',function(e){
 const b=e.target.closest('#appToast [data-toast]');if(!b)return;
 const t=$('#appToast'),id=t&&t.dataset.id,act=b.dataset.toast;
 hideToast();
 if(!id||act==='close')return;
 if(act==='undo')setDoneFromUI(id,false);
 else if(act==='unbuy')setBuyFromUI(id,false);
 else if(act==='rate')openRateGate(id);
 else if(act==='view'){
  state.wlFilter='done';
  $$('#wlFilter button').forEach(function(x){x.classList.toggle('on',x.dataset.wf==='done');});
  switchView('watchlist');
 }
});
function handleProfileEditClick(btn){
 const act=btn.dataset.act;
 if(act==='declare')toggleDeclaredFavorite(btn.dataset.id);
 else if(act==='own')toggleOwned(btn.dataset.id,btn.dataset.kind);
 else if(act==='creatorbump')bumpCreatorBoost(btn.dataset.creator,btn.dataset.kind,parseInt(btn.dataset.delta,10)||0);
 else if(act==='genre')toggleGenreBoost(btn.dataset.genre);
 else if(act==='vibe')toggleVibeBoost(btn.dataset.vibe);
 else if(act==='silver')toggleSilverTier(btn.dataset.id);
 else if(act==='bronze')toggleBronzeTier(btn.dataset.id);
 else if(act==='rate')openRateGate(btn.dataset.id);
 else if(act==='done')setDoneFromUI(btn.dataset.id,!wlDone(btn.dataset.id));
 else if(act==='setformat')setPhysFormat(btn.dataset.id,btn.dataset.kind,btn.dataset.fmt);
 else if(act==='remove-owned'){
  if(typeof confirm!=='undefined'&&!confirm('Remove “'+btn.dataset.title+'” from your owned collection?'))return;
  toggleOwned(btn.dataset.id,btn.dataset.kind);
 }else if(act==='remove-tier'){
  var tier=btn.dataset.tier,tierName=TIER_STYLE[tier]?TIER_STYLE[tier][1]:tier;
  if(typeof confirm!=='undefined'&&!confirm('Remove “'+btn.dataset.title+'” from '+tierName+'?'))return;
  if(tier==='gold')toggleDeclaredFavorite(btn.dataset.id);
  else if(tier==='silver')toggleSilverTier(btn.dataset.id);
  else if(tier==='bronze')toggleBronzeTier(btn.dataset.id);
 }
}

/* ===== First-run onboarding gate (Phase 3 of the sharing roadmap) =====
   A browser that has never saved anything under omniLedgerOnboarded gets asked once, explicitly,
   rather than silently inheriting Payton's hardcoded sample profile -- this is what makes handing
   someone a copy of this file (or a link to it) actually land them somewhere they chose, whether
   that's this same browser's first visit or a friend's brand new one. The choice itself doesn't
   need to touch PERSONAL_PROFILE construction above: "sample" just marks onboarding done and
   leaves the already-computed defaults in place; "blank" and "import" write to omniLedgerProfile
   and reload so the whole app recomputes from the fresh profile, same as Reset/Import already do. */
/* ===== Version / changelog history =====
   No longer surfaced in the header (it fell too far behind real changes to be worth showing), but
   kept here as the project's own record. Bump APP_VERSION and add a CHANGELOG entry whenever a
   change is worth remembering; cosmetic tweaks don't need a bump. */
const APP_VERSION='1.58.2';
// CHANGELOG (the in-app version history) lives in data/changelog.js.

/* ===== Suggestion box: shared Supabase table, visible to everyone =====
   Writes/reads use window.__omniAcct().client directly rather than a row keyed by handle --
   suggestions aren't personal data, they're a shared feed everyone contributes to and sees,
   so they live in their own top-level 'suggestions' table instead of nested under any
   one account. If cloud accounts aren't configured, the box still opens but explains that
   suggestions need that setup rather than silently doing nothing. #suggestBtn shares the
   .navBtn class with no data-view, the same shape that caused two earlier bugs (the old
   #tonightBtn and #goatPickerBtn) where the click bubbled into #nav's delegated
   switchView(undefined) and hid the whole page -- e.stopPropagation() here is mandatory,
   not defensive style. */
(function suggestBox(){
 var btn=$('#suggestBtn'),gate=$('#suggestGate');
 if(!btn||!gate)return;
 var loaded=false;
 var allItems=[];
 var activeTab='open';
 var activeCat='feedback';
 var activeSort='top';
 var myVotes={};
 // The list is capped to a handful of rows and expanded on demand rather than given its own
 // inner scrollbar: the modal body is already a scroll container, and nesting a second one in
 // the same thumb-reach on a phone meant a drag could scroll either list unpredictably.
 var listExpanded=false;
 var COLLAPSED_ROWS=5;
 var TEXT_MAX=2000;
 var RESOLVED_STATUSES=['shipped','declined'];
 var CAT_LABEL={feedback:'Feature &amp; bug suggestions',media:'Media requests'};
 var CAT_DESC={
  feedback:'Bugs, ideas, missing features — anything. Visible to everyone using this app, not just the person who set it up.',
  media:'Missing a movie, show, game, or book? Ask for it here and it gets added to the collection and factored into taste matching. Visible to everyone using this app.'
 };
 var CAT_PLACEHOLDER={feedback:'e.g. It would be great if…',media:'e.g. Dune (2021), or just the title'};
 // Cheap similarity check for the duplicate warnings below: normalize, then compare shared-word
 // overlap. Good enough to catch "same idea, different wording" without pulling in a real string-
 // distance library for a friend-group feedback box.
 function normWords(s){return (s||'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(function(w){return w.length>2;});}
 function wordOverlap(a,b){
  var wa=normWords(a),wb=normWords(b);
  if(!wa.length||!wb.length)return 0;
  var setB={};wb.forEach(function(w){setB[w]=true;});
  var hits=wa.filter(function(w){return setB[w];}).length;
  return hits/Math.min(wa.length,wb.length);
 }
 function acct(){return (typeof window.__omniAcct==='function')?window.__omniAcct():null;}
 function showError(msg){var e=$('#suggestError');if(!e)return;e.textContent=msg;e.classList.toggle('hidden',!msg);}
 function open(){
  gate.classList.remove('hidden');
  showError('');
  if(!loaded){loaded=true;loadSuggestions();}
  var ta=$('#suggestText');
  if(ta)setTimeout(function(){ta.focus();},0);
 }
 // Load once at startup (not gated behind opening the modal) so the header badge can show the
 // outstanding count before anyone's clicked in -- the same data the modal itself needs anyway.
 var a0=acct();
 if(a0&&a0.configured){loaded=true;loadSuggestions();}
 function close(){gate.classList.add('hidden');}
 function esc2(s){return esc(String(s==null?'':s));}
 /* Triage -- marking a suggestion resolved, or deleting it -- belongs to whoever wrote it and to the
    app's owner. The owner asked to be able to clear out and remove any suggestion, and that ability
    used to be handed to every visitor, so anyone could delete anyone else's idea. Like every "only
    your own" rule here it is a courtesy of the interface, not a lock: a handle is a name, not a
    verified identity (see supabase/schema.sql). */
 var SUGGESTION_OWNERS=['payton'];
 function canTriage(it){
  var a=acct(),h=a&&a.handle;
  return !!(h&&it&&(it.handle===h||SUGGESTION_OWNERS.indexOf(h)>=0));
 }
 function itemById(id){return allItems.filter(function(x){return String(x.id)===String(id);})[0]||null;}
 function timeAgo(ms){
  if(!ms)return'';
  var s=Math.max(1,Math.round((Date.now()-ms)/1000));
  if(s<60)return s+'s ago';
  var m=Math.round(s/60);if(m<60)return m+'m ago';
  var h=Math.round(m/60);if(h<24)return h+'h ago';
  var d=Math.round(h/24);return d+'d ago';
 }
 function setTab(tab){
  activeTab=tab;listExpanded=false;
  document.querySelectorAll('#suggestTabs .suggestTab').forEach(function(b){b.classList.toggle('on',b.dataset.tab===tab);});
  renderList(allItems);
 }
 function setSort(sort){
  activeSort=sort;
  document.querySelectorAll('#suggestSortTabs .suggestSortTab').forEach(function(b){b.classList.toggle('on',b.dataset.sort===sort);});
  renderList(allItems);
 }
 function setCat(cat){
  activeCat=cat;listExpanded=false;
  document.querySelectorAll('#suggestCatTabs .suggestCatTab').forEach(function(b){b.classList.toggle('on',b.dataset.cat===cat);});
  var mediaRow=$('#suggestMediaRow');if(mediaRow)mediaRow.classList.toggle('hidden',cat!=='media');
  var desc=$('#suggestCatDesc');if(desc)desc.innerHTML=CAT_DESC[cat]||'';
  var label=$('#suggestListLabel');if(label)label.innerHTML=CAT_LABEL[cat]||'';
  var ta=$('#suggestText');if(ta)ta.placeholder=CAT_PLACEHOLDER[cat]||'';
  checkDuplicateWarning();
  renderList(allItems);
 }
 // Media requests are stored as plain suggestions text prefixed with "[Type] " (e.g. "[Movie] Dune
 // (2021)") rather than a separate column -- one free-text field covers every media type without a
 // schema change, and the prefix is only ever parsed back out for display, never relied on for logic.
 function parseMediaText(text){
  var m=/^\[([^\]]{1,20})\]\s*/.exec(text||'');
  if(!m)return{type:null,body:text||''};
  return{type:m[1],body:text.slice(m[0].length)};
 }
 // Edit stays limited to your own suggestion (editing someone else's wording doesn't make sense),
 // same honor-system trust model as everywhere else in this app -- a handle is a name someone
 // typed, not a verified identity, so this is a UI convenience, not a real security boundary.
 // Delete and the resolved/not-done toggle, though, are offered on EVERY suggestion regardless of
 // who submitted it: this is a small shared list one household curates together, not a queue with
 // separate moderators, and the RLS policies underneath already allow this (anyone can update/
 // delete any row, same as profiles' "delete my account" already does) -- the UI was just more
 // restrictive than the backend for no real reason.
 function updateNavBadge(items){
  var el=$('#suggestNavCount');if(!el)return;
  var openTotal=items.filter(function(it){return RESOLVED_STATUSES.indexOf(it.status)<0;}).length;
  el.textContent=openTotal?('('+openTotal+')'):'';
 }
 // Show more/less only earns its place when something is actually hidden behind it.
 function syncExpandBtn(total){
  var btn=$('#suggestExpandBtn');if(!btn)return;
  var hidden=total-COLLAPSED_ROWS;
  if(hidden<=0){btn.classList.add('hidden');listExpanded=false;return;}
  btn.classList.remove('hidden');
  btn.textContent=listExpanded?'Show less \u2303':('Show '+hidden+' more \u2304');
 }
 function renderList(items){
  var list=$('#suggestList');if(!list)return;
  updateNavBadge(items);
  var inCat=items.filter(function(it){return (it.kind||'feedback')===activeCat;});
  var openCount=inCat.filter(function(it){return RESOLVED_STATUSES.indexOf(it.status)<0;}).length;
  var resolvedCount=inCat.length-openCount;
  var oc=$('#suggestTabOpenCount'),rc=$('#suggestTabResolvedCount');
  if(oc)oc.textContent=openCount;
  if(rc)rc.textContent=resolvedCount;
  var shown=inCat.filter(function(it){
   var isResolved=RESOLVED_STATUSES.indexOf(it.status)>=0;
   return activeTab==='resolved'?isResolved:!isResolved;
  }).sort(function(x,y){
   return activeSort==='new'?(y.createdAtMs||0)-(x.createdAtMs||0):(y.votes||0)-(x.votes||0);
  });
  if(!shown.length){
   var emptyMsg=activeTab==='resolved'?'Nothing resolved yet.':(activeCat==='media'?'No media requests yet — be the first to ask for a title.':'Nothing outstanding — be the first to suggest something.');
   list.innerHTML='<div class="suggestEmpty">'+emptyMsg+'</div>';
   syncExpandBtn(0);
   return;
  }
  var a=acct();var myHandle=a&&a.handle;
  syncExpandBtn(shown.length);
  if(!listExpanded)shown=shown.slice(0,COLLAPSED_ROWS);
  list.innerHTML=shown.map(function(it){
   var mine=!!(myHandle&&it.handle&&it.handle===myHandle);
   var triage=canTriage(it);
   var isResolved=RESOLVED_STATUSES.indexOf(it.status)>=0;
   var parsed=it.kind==='media'?parseMediaText(it.text):{type:null,body:it.text};
   var voted=!!myVotes[it.id];
   var votes=it.votes||0;
   return '<div class="text-[12px] bg-slate-900/50 suggestItem '+(isResolved?'isResolved':'isOpen')+' rounded-lg p-2" data-suggest-id="'+it.id+'">'
    +(parsed.type?'<span class="suggestMediaBadge">'+esc2(parsed.type)+'</span> ':'')
    +'<span class="suggestTextView text-slate-200 leading-relaxed">'+esc2(parsed.body)+'</span>'
    +'<div class="flex items-center justify-between gap-2 mt-1 flex-wrap">'
    +'<div class="text-[10px] text-slate-500">'+esc2(it.handle||'anonymous')+(it.createdAtMs?' · '+timeAgo(it.createdAtMs):'')+'</div>'
    +'<div class="flex items-center gap-2 shrink-0">'
    +(mine
      ?'<span class="suggestVoteBtn" style="opacity:.5;cursor:default" title="You can\'t vote on your own suggestion">👍 '+votes+'</span>'
      :'<button type="button" class="suggestVoteBtn'+(voted?' voted':'')+'" data-id="'+it.id+'" data-voted="'+(voted?'1':'0')+'" title="'+(voted?'Remove your vote':'This matters to me too')+'">👍 '+votes+'</button>')
    +(mine?'<button type="button" class="suggestEditBtn text-[10px] text-slate-500 hover:text-slate-300 underline decoration-dotted underline-offset-2" data-id="'+it.id+'">Edit</button>':'')
    +(triage?'<button type="button" class="suggestResolveBtn text-[10px] underline decoration-dotted underline-offset-2" style="color:'+(isResolved?'#94a3b8':'#34d399')+'" data-id="'+it.id+'" data-next="'+(isResolved?'open':'shipped')+'">'+(isResolved?'↩ Reopen':'✅ Mark resolved')+'</button>':'')
    +(triage?'<button type="button" class="suggestDeleteBtn text-[10px] text-rose-400/80 hover:text-rose-300 underline decoration-dotted underline-offset-2" data-id="'+it.id+'">Delete</button>':'')
    +'</div></div></div>';
  }).join('');
 }
 function loadSuggestions(){
  var a=acct();
  if(!a||!a.configured){
   allItems=[];
   $('#suggestList').innerHTML='<div class="text-[12px] text-slate-500">Cloud accounts aren\'t set up on this copy of the app yet, so suggestions can\'t be shared or saved here. See NOTES.md → "Cloud accounts".</div>';
   return;
  }
  var myHandle=a.handle||'anonymous';
  Promise.all([
   a.client.from('suggestions').select('id,text,handle,created_at,status,kind,votes').order('created_at',{ascending:false}).limit(100),
   a.client.from('suggestion_votes').select('suggestion_id').eq('handle',myHandle)
  ]).then(function(results){
   var res=results[0],voteRes=results[1];
   if(res.error)throw res.error;
   allItems=(res.data||[]).map(function(row){
    return {id:row.id,text:row.text,handle:row.handle,status:row.status||'open',kind:row.kind||'feedback',votes:row.votes||0,createdAtMs:row.created_at?new Date(row.created_at).getTime():null};
   });
   myVotes={};
   if(!voteRes.error){(voteRes.data||[]).forEach(function(row){myVotes[row.suggestion_id]=true;});}
   renderList(allItems);
  }).catch(function(err){
   $('#suggestList').innerHTML='<div class="text-[12px] text-rose-400">Couldn\'t load suggestions ('+esc2(err&&err.message||err)+').</div>';
  });
 }
 function toggleVote(id,voted){
  // The greyed-out count on your own suggestion is a <span> with no id -- never send a null vote.
  if(!id)return;
  var a=acct();if(!a||!a.configured)return;
  var handle=a.handle||'anonymous';
  var req=voted
   ?a.client.from('suggestion_votes').delete().eq('suggestion_id',id).eq('handle',handle)
   :a.client.from('suggestion_votes').insert({suggestion_id:id,handle:handle});
  req.then(function(res){
   if(res&&res.error){showError('Couldn\'t update your vote ('+(res.error.message||res.error)+').');return;}
   loadSuggestions();
  });
 }
 function deleteSuggestion(id){
  var a=acct();if(!a||!a.configured||!canTriage(itemById(id)))return;
  if(typeof confirm!=='undefined'&&!confirm('Delete this suggestion? This can\'t be undone.'))return;
  a.client.from('suggestions').delete().eq('id',id).then(function(res){
   if(res&&res.error){showError('Couldn\'t delete that ('+(res.error.message||res.error)+').');return;}
   loadSuggestions();
  });
 }
 function toggleResolved(id,nextStatus){
  var a=acct();if(!a||!a.configured||!canTriage(itemById(id)))return;
  a.client.from('suggestions').update({status:nextStatus}).eq('id',id).then(function(res){
   if(res&&res.error){showError('Couldn\'t update that ('+(res.error.message||res.error)+').');return;}
   loadSuggestions();
  });
 }
 function startEdit(row){
  var id=row.dataset.suggestId;
  var item=allItems.filter(function(it){return String(it.id)===String(id);})[0];
  // Edit the parsed body, not the raw "[Type] " prefix -- the read view already splits that into a
  // separate badge, so exposing the bracket syntax here would let someone accidentally mangle it.
  // The original type (if any) is stashed on the textarea's dataset and re-applied in saveEdit.
  var parsed=item&&item.kind==='media'?parseMediaText(item.text):{type:null,body:item?item.text:(row.querySelector('.suggestTextView')||{}).textContent||''};
  row.innerHTML='<textarea class="inp suggestEditArea" rows="3" style="resize:vertical;font-size:12px" data-media-type="'+esc2(parsed.type||'')+'">'+esc2(parsed.body)+'</textarea>'
   +'<div class="flex justify-end gap-2 mt-1.5">'
   +'<button type="button" class="suggestEditCancel text-[10px] text-slate-500 hover:text-slate-300">Cancel</button>'
   +'<button type="button" class="suggestEditSave text-[10px] text-emerald-400 hover:text-emerald-300 font-semibold" data-id="'+id+'">Save</button>'
   +'</div>';
  var ta=row.querySelector('.suggestEditArea');if(ta){ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length);}
 }
 function saveEdit(id,row){
  var ta=row.querySelector('.suggestEditArea');if(!ta)return;
  var text=ta.value.trim();
  if(!text)return;
  var mediaType=ta.dataset.mediaType;
  if(mediaType)text='['+mediaType+'] '+text;
  var a=acct();if(!a||!a.configured)return;
  a.client.from('suggestions').update({text:text}).eq('id',id).then(function(res){
   if(res&&res.error){showError('Couldn\'t save that edit ('+(res.error.message||res.error)+').');return;}
   loadSuggestions();
  });
 }
 function updateCharCount(){
  var ta=$('#suggestText'),cc=$('#suggestCharCount');if(!ta)return;
  var len=(ta.value||'').length;
  if(cc){
   cc.textContent=len+' / '+TEXT_MAX;
   cc.style.color=len>TEXT_MAX?'#f87171':'';
  }
  // Greying out Submit on an empty box is clearer than letting it be pressed and answered with an
  // error; the empty/too-long guards in submit() stay as the real check either way.
  var btn=$('#suggestSubmit');
  if(btn&&!btn.dataset.sending)btn.disabled=!ta.value.trim()||len>TEXT_MAX;
 }
 // Warns before submit, doesn't block it -- a false-positive match (same word used two different
 // ways) shouldn't stop a real, distinct suggestion from going in.
 function checkDuplicateWarning(){
  var warn=$('#suggestDupWarning');if(!warn)return;
  var ta=$('#suggestText');
  var text=(ta&&ta.value||'').trim();
  if(text.length<6){warn.classList.add('hidden');warn.innerHTML='';return;}
  if(activeCat==='media'){
   var q=text.toLowerCase();
   var match=ALL.filter(function(x){return x.title&&x.title.toLowerCase().indexOf(q)>=0||q.indexOf((x.title||'').toLowerCase())>=0;})[0];
   if(match){
    warn.innerHTML='You may already have <b>'+esc2(match.title)+' ('+match.year+')</b> in the collection.';
    warn.classList.remove('hidden');
    return;
   }
  }
  var existing=allItems.filter(function(it){return (it.kind||'feedback')===activeCat;});
  var dup=existing.filter(function(it){return wordOverlap(text,parseMediaText(it.text).body||it.text)>=0.6;})[0];
  if(dup){
   warn.innerHTML='This looks similar to an existing '+(activeCat==='media'?'request':'suggestion')+': “'+esc2(parseMediaText(dup.text).body.slice(0,80))+(dup.text.length>80?'…':'')+'”. Consider upvoting it instead.';
   warn.classList.remove('hidden');
  }else{
   warn.classList.add('hidden');warn.innerHTML='';
  }
 }
 function submit(){
  var ta=$('#suggestText');
  var text=(ta&&ta.value||'').trim();
  if(!text){showError('Write something first.');return;}
  if(text.length>TEXT_MAX){showError('That\'s too long -- keep it under '+TEXT_MAX+' characters.');return;}
  var a=acct();
  if(!a||!a.configured){showError('Cloud accounts aren\'t set up on this copy of the app, so there\'s nowhere to send this yet.');return;}
  showError('');
  var submitBtn=$('#suggestSubmit');
  if(submitBtn){submitBtn.dataset.sending='1';submitBtn.disabled=true;submitBtn.textContent='Sending…';}
  var handle=a.handle||'anonymous';
  var payload={text:text,handle:handle,kind:activeCat};
  if(activeCat==='media'){
   var typeSel=$('#suggestMediaType');
   payload.text='['+((typeSel&&typeSel.value)||'Other')+'] '+text;
  }
  a.client.from('suggestions').insert(payload).then(function(res){
   if(res.error)throw res.error;
   if(ta)ta.value='';
   updateCharCount();
   var warn=$('#suggestDupWarning');if(warn){warn.classList.add('hidden');warn.innerHTML='';}
   loaded=true;
   activeTab='open';setTab('open');
   loadSuggestions();
  }).catch(function(err){
   showError('Couldn\'t submit that ('+(err&&err.message||err)+').');
  }).finally(function(){
   if(submitBtn){delete submitBtn.dataset.sending;submitBtn.textContent='Submit';}
   updateCharCount();
  });
 }
 on('#suggestBtn','click',function(e){e.stopPropagation();open();});
 on('#suggestClose','click',close);
 // Clicking the dimmed backdrop closes; a click that started inside the card does not, so
 // dragging to select text in the textarea and releasing outside it can't dismiss your draft.
 gate.addEventListener('mousedown',function(e){if(e.target===gate)gate.dataset.backdropDown='1';});
 gate.addEventListener('click',function(e){
  var fromBackdrop=gate.dataset.backdropDown==='1';
  delete gate.dataset.backdropDown;
  if(e.target===gate&&fromBackdrop)close();
 });
 document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&!gate.classList.contains('hidden')){close();return;}
  // Ctrl/Cmd+Enter submits from inside the textarea, the usual shortcut for a compose box.
  if((e.key==='Enter')&&(e.metaKey||e.ctrlKey)&&e.target&&e.target.id==='suggestText'){e.preventDefault();submit();}
 });
 on('#suggestSubmit','click',submit);
 on('#suggestText','input',function(){updateCharCount();checkDuplicateWarning();});
 on('#suggestCatTabs','click',function(e){
  var b=e.target.closest('.suggestCatTab');if(!b)return;
  setCat(b.dataset.cat);
 });
 on('#suggestSortTabs','click',function(e){
  var b=e.target.closest('.suggestSortTab');if(!b)return;
  setSort(b.dataset.sort);
 });
 on('#suggestExpandBtn','click',function(){
  listExpanded=!listExpanded;
  renderList(allItems);
 });
 on('#suggestTabs','click',function(e){
  var b=e.target.closest('.suggestTab');if(!b)return;
  setTab(b.dataset.tab);
 });
 on('#suggestList','click',function(e){
  var row=e.target.closest('[data-suggest-id]');if(!row)return;
  if(e.target.closest('.suggestDeleteBtn')){deleteSuggestion(e.target.closest('.suggestDeleteBtn').dataset.id);return;}
  if(e.target.closest('.suggestResolveBtn')){var rb=e.target.closest('.suggestResolveBtn');toggleResolved(rb.dataset.id,rb.dataset.next);return;}
  if(e.target.closest('button.suggestVoteBtn')){var vb=e.target.closest('button.suggestVoteBtn');toggleVote(vb.dataset.id,vb.dataset.voted==='1');return;}
  if(e.target.closest('.suggestEditBtn')){startEdit(row);return;}
  if(e.target.closest('.suggestEditCancel')){renderList(allItems);return;}
  if(e.target.closest('.suggestEditSave')){saveEdit(e.target.closest('.suggestEditSave').dataset.id,row);return;}
 });
 setCat('feedback');
 setTab('open');
 setSort('top');
 updateCharCount();
})();

/* ===== Personal rating popup: 0-10 to one decimal, any medium =====
   One shared gate, filled in per open() call for whichever card's ☆/★ Rate button was clicked (see
   tierRowHTML) -- same "one static gate, dynamically filled" pattern the GOAT Picker modal below
   uses, rather than a popup instance per card. openRateGate is called from handleProfileEditClick
   above, hoisted the same way every other profile-edit function here is. */
var rateGateId=null;
function closeRateGate(){
 var gate=$('#rateGate');if(gate)gate.classList.add('hidden');
 rateGateId=null;
}
function openRateGate(id){
 var x=byId.get(id);if(!x)return;
 var gate=$('#rateGate');if(!gate)return;
 rateGateId=id;
 var title=$('#rateGateTitle');if(title)title.textContent=x.title;
 var cur=(PERSONAL_PROFILE.ratings||{})[id];
 var slider=$('#rateGateSlider'),num=$('#rateGateNum');
 if(slider)slider.value=(typeof cur==='number')?cur:0;
 if(num)num.value=(typeof cur==='number')?cur.toFixed(1):'';
 gate.classList.remove('hidden');
 if(num){num.focus();num.select();}
}
(function rateGateWiring(){
 var gate=$('#rateGate');if(!gate)return;
 var slider=$('#rateGateSlider'),num=$('#rateGateNum');
 slider.addEventListener('input',function(){num.value=(+slider.value).toFixed(1);});
 num.addEventListener('input',function(){
  if(num.value==='')return;
  slider.value=Math.max(0,Math.min(10,+num.value||0));
 });
 function save(){
  if(!rateGateId)return;
  if(num.value==='')clearRating(rateGateId);
  else setRating(rateGateId,+num.value||0);
  closeRateGate();
 }
 on('#rateGateSave','click',save);
 on('#rateGateClear','click',function(){if(rateGateId)clearRating(rateGateId);closeRateGate();});
 on('#rateGateClose','click',closeRateGate);
 on('#rateGateCancel','click',closeRateGate);
 num.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();save();}else if(e.key==='Escape')closeRateGate();});
 // Click the dim backdrop (not the panel itself) to back out without saving, same low-friction
 // dismissal a text field or select gets for free -- the other gates in this app only close via an
 // explicit button, but this one is opened far more often (it's a routine per-card action, not an
 // occasional settings screen), so the extra escape hatches earn their keep here specifically.
 gate.addEventListener('click',function(e){if(e.target===gate)closeRateGate();});
 document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!gate.classList.contains('hidden'))closeRateGate();});
})();

/* ===== GOAT Picker modal: onboarding-only search-and-select =====
   This full-screen search/stage/finalize modal used to also be reachable anytime via a header
   "Pick Your GOATs" button. That's gone now -- the ongoing, day-to-day version of "search and
   declare favorites" lives directly in the GOAT Profile tab (#goatSearchInput/#goatSearchResults,
   further down), using the same compact tier row every card already has, so there's no separate
   popup to learn. This modal survives only for the first-run onboarding gate's "Search & pick your
   GOATs" option, where a full-screen batch-and-finalize flow (stage several picks, review, commit
   once) is a better fit than tiering one at a time before a profile even exists yet. */
(function goatPicker(){
 var gate=$('#goatPickerGate');if(!gate)return;
 var staged=new Map(); // id -> 'gold'|'silver'|'bronze'
 var fromOnboarding=false;
 var pickerType='all';
 function open(viaOnboarding){
  fromOnboarding=!!viaOnboarding;
  // Onboarding always starts from a genuinely blank slate, even on index.html where
  // PERSONAL_PROFILE.declaredGoatIds already holds Payton's own hardcoded defaults -- someone
  // building their own taste from the first-run gate should never see Payton's picks pre-staged.
  // Reopening from the persistent header button afterward seeds from ALL THREE of the live
  // profile's tier lists (not just Gold), so reopening shows exactly what's already tiered.
  staged=new Map();
  if(!fromOnboarding){
   (PERSONAL_PROFILE.declaredGoatIds||[]).forEach(function(id){staged.set(id,'gold');});
   (PERSONAL_PROFILE.silverTierIds||[]).forEach(function(id){if(!staged.has(id))staged.set(id,'silver');});
   (PERSONAL_PROFILE.bronzeTierIds||[]).forEach(function(id){if(!staged.has(id))staged.set(id,'bronze');});
  }
  var search=$('#goatPickerSearch');if(search)search.value='';
  pickerType='all';$$('#goatPickerType button').forEach(function(b){b.classList.toggle('on',b.dataset.t==='all');});
  renderResults('');
  renderStaged();
  gate.classList.remove('hidden');
  if(fromOnboarding){var cs=$('#onboardChoiceScreen');if(cs)cs.classList.add('hidden');}
 }
 function close(){
  gate.classList.add('hidden');
  if(fromOnboarding){var cs=$('#onboardChoiceScreen');if(cs)cs.classList.remove('hidden');}
 }
 function renderResults(q){
  q=(q||'').trim().toLowerCase();
  var acclaim=function(a,b){return (b.crit+b.aud)-(a.crit+a.aud);};
  var hits=q?worksMatching(q):null;
  var pool=hits?ALL.filter(function(x){return hits.has(x.id);}).sort(bySearchThen(hits,acclaim))
   :ALL.slice().sort(acclaim);
  if(pickerType!=='all')pool=pool.filter(function(x){return x.kind===pickerType;});
  var shown=pool.slice(0,40);
  var k2=KM;
  var cnt=$('#goatPickerResultCount');
  if(cnt)cnt.textContent=pool.length?('Showing '+shown.length+' of '+pool.length+' match'+(pool.length===1?'':'es')):'';
  $('#goatPickerResults').innerHTML=shown.map(function(x){
   var t=staged.get(x.id);
   return '<div class="goatPickerItem w-full rounded-lg border p-2 transition-colors flex items-center gap-2.5" data-id="'+x.id+'" style="'+(t?'border-color:'+borderColorForTier(t)+';background:rgba(251,191,36,.06)':'border-color:var(--border-2)')+'">'
    +'<span class="w-1.5 h-1.5 rounded-full shrink-0" style="background:'+k2[x.kind].c+'"></span>'
    +'<span class="flex-1 min-w-0 truncate"><span class="text-[12.5px] text-slate-200 font-medium">'+esc(x.title)+'</span> <span class="text-[10.5px] text-slate-500">· '+x.year+' · '+esc(x.creator)+'</span>'
    +(x.genres&&x.genres.length?' <span class="text-[10px] text-slate-600">· '+esc(x.genres.slice(0,2).join(', '))+'</span>':'')+'</span>'
    +'<span class="text-[10px] tabular-nums text-slate-500 shrink-0" title="Critic score">'+x.crit+'</span>'
    +miniTierBtnsHTML(x.id,t,'goatPickerTierBtn')+'</div>';
  }).join('')||'<div class="rcEmpty">No matches'+(pickerType!=='all'?' in '+k2[pickerType].label:'')+'.</div>';
 }
 function renderStaged(){
  var ids=Array.from(staged.keys());
  $('#goatPickerCount').textContent=ids.length;
  $('#goatPickerStaged').innerHTML=ids.map(function(id){
   var x=byId.get(id);if(!x)return'';
   var t=staged.get(id);var m=MINI_TIER_ORDER.find(function(o){return o[0]===t;});
   return '<span class="chip" style="color:'+m[2]+';border-color:'+m[2]+'55">'+m[1]+' '+esc(x.title)+' <button type="button" class="goatPickerRemove" data-id="'+id+'" style="margin-left:4px;color:#f87171">✕</button></span>';
  }).join('')||'<span class="text-[11px] text-slate-600">Nothing tiered yet — search above to add some.</span>';
 }
 on('#onboardGoatPicker','click',function(){open(true);});
 on('#goatPickerClose','click',close);
 on('#goatPickerCancel','click',close);
 on('#goatPickerSearch','input',function(){renderResults(this.value);});
 on('#goatPickerType','click',function(e){
  var b=e.target.closest('button');if(!b)return;
  pickerType=b.dataset.t;
  $$('#goatPickerType button').forEach(function(x){x.classList.toggle('on',x===b);});
  renderResults($('#goatPickerSearch').value);
 });
 on('#goatPickerResults','click',function(e){
  var b=e.target.closest('.goatPickerTierBtn');if(!b)return;
  var id=b.dataset.id,t=b.dataset.tier;
  if(staged.get(id)===t)staged.delete(id);else staged.set(id,t);
  renderResults($('#goatPickerSearch').value);
  renderStaged();
 });
 on('#goatPickerStaged','click',function(e){
  var b=e.target.closest('.goatPickerRemove');if(!b)return;
  staged.delete(b.dataset.id);
  renderStaged();
  renderResults($('#goatPickerSearch').value);
 });
 on('#goatPickerClear','click',function(){staged=new Map();renderStaged();renderResults($('#goatPickerSearch').value);});
 on('#goatPickerFinalize','click',function(){
  var golds=[],silvers=[],bronzes=[];
  staged.forEach(function(t,id){(t==='gold'?golds:t==='silver'?silvers:bronzes).push(id);});
  if(fromOnboarding){
   // Mirrors the blank staged map above: build a genuinely fresh profile from just these picks
   // rather than cloning PERSONAL_PROFILE, which on index.html still holds Payton's full default
   // taste weights (creatorBoost, ownedMedia, etc.) at this point in a fresh browser. Same three
   // fields a card's tier row writes -- no separate declaredCanon bucket needed, since the GOAT
   // Profile page already renders Gold/Silver/Bronze live from these lists.
   var profile={};
   if(golds.length)profile.declaredGoatIds=golds;
   if(silvers.length)profile.silverTierIds=silvers;
   if(bronzes.length)profile.bronzeTierIds=bronzes;
   try{localStorage.setItem('omniLedgerOnboarded','1');localStorage.setItem('omniLedgerProfile',JSON.stringify(profile));}catch(e){alert('Could not save: '+e.message);return;}
   reloadWithMediaSync({});
  }else{
   mutateProfile(function(p){
    p.declaredGoatIds=golds;
    p.silverTierIds=silvers;
    p.bronzeTierIds=bronzes;
   });
  }
 });
})();

/* Shared Gold/Silver/Bronze mini tier-picker used by BOTH onboarding flows (Quick-Rate and the GOAT
   Picker search modal) so declaring taste before you're even in the app looks and behaves exactly
   like tiering something from a card afterward -- same three medals, same colors, same "click the
   active one to remove" behavior as tierRowHTML() -- just backed by a local staging map instead of
   PERSONAL_PROFILE, since no profile exists yet at this point in onboarding. */
const MINI_TIER_ORDER=[['gold','\u{1F947}','#fbbf24','Gold — your absolute favorite'],['silver','\u{1F948}','#cbd5e1','Silver — a strong favorite, one notch below Gold'],['bronze','\u{1F949}','#cd7f32','Bronze — really like it, a lighter nudge than Silver']];
function miniTierBtnsHTML(id,activeTier,cls){
 return '<div class="flex items-center gap-1 shrink-0">'+MINI_TIER_ORDER.map(function(o){
  var on=activeTier===o[0];
  return '<button type="button" class="'+cls+' tierSeg" data-id="'+id+'" data-tier="'+o[0]+'" title="'+o[3]+(on?' — click to remove':'')+'"'
   +(on?' style="background:'+o[2]+';border-color:'+o[2]+';color:#0B0F19"':' style="color:'+o[2]+';border-color:transparent"')+'>'+o[1]+'</button>';
 }).join('')+'</div>';
}
function borderColorForTier(tier){var m=MINI_TIER_ORDER.find(function(o){return o[0]===tier;});return m?m[2]+'66':'';}

/* ===== Guided seed-picker (Phase 2 of the original plan: "rate these N items to seed taste") =====
   A pool picked at runtime by pre-personalization quality (crit+aud average) so it's a "well-
   regarded, broadly varied" set rather than anything tied to one person's taste -- fair to show a
   friend as much as it is to show Payton on a fresh device. Loving one or more seeds declaredGoatIds
   and a "My Favorites" declaredCanon group; skipping entirely just falls through to a blank profile,
   same as clicking Start Blank directly.
   16 items (5 movies/5 books, 3 each TV/games) rather than the original 10 -- broad enough that
   someone unfamiliar with a few picks still likely recognizes several -- and diversified by BOTH
   creator and top genre family, not just creator, so the spread doesn't collapse into one genre's
   greatest hits. excludeIds lets "show different picks" pull a genuinely fresh batch instead of
   reshuffling the same top-quality handful. */
function pickSeedCandidates(excludeIds){
 var exclude=new Set(excludeIds||[]);
 const byKindSorted={};
 ['movie','tv','game','book'].forEach(k=>{byKindSorted[k]=ALL.filter(x=>x.kind===k&&!exclude.has(x.id)).slice().sort((a,b)=>(b.crit+b.aud)-(a.crit+a.aud));});
 const counts={movie:5,tv:3,game:3,book:5};
 const picks=[];
 Object.keys(counts).forEach(k=>{
  const seenCreator=new Set(picks.map(p=>p.creator));
  const seenFam=new Set(picks.map(p=>(p.fam&&p.fam[0])||''));
  let taken=0;
  // First pass: also require a fresh top genre family, for real variety within this kind.
  for(const x of byKindSorted[k]){
   if(taken>=counts[k])break;
   if(seenCreator.has(x.creator))continue;
   const fam=(x.fam&&x.fam[0])||'';
   if(fam&&seenFam.has(fam))continue;
   picks.push(x);seenCreator.add(x.creator);if(fam)seenFam.add(fam);taken++;
  }
  // Second pass: relax the genre-family constraint if that wasn't enough to fill the quota
  // (some kinds have fewer distinct top families than the count needs).
  if(taken<counts[k]){
   for(const x of byKindSorted[k]){
    if(taken>=counts[k])break;
    if(picks.indexOf(x)>=0)continue;
    if(seenCreator.has(x.creator))continue;
    picks.push(x);seenCreator.add(x.creator);taken++;
   }
  }
 });
 return picks;
}
(function onboardGate(){
 var onboarded;try{onboarded=!!localStorage.getItem('omniLedgerOnboarded');}catch(e){onboarded=true;}
 if(onboarded)return;
 var gate=$('#onboardGate');if(!gate)return;
 gate.classList.remove('hidden');
 var choiceScreen=$('#onboardChoiceScreen'),seedScreen=$('#onboardSeedScreen');
 var tiers=new Map(); // id -> 'gold'|'silver'|'bronze', set directly here so it's already accurate on arrival
 var shownIds=new Set();
 var currentPicks=[];
 function renderSeedGrid(picks){
  currentPicks=picks;
  $('#onboardSeedGrid').innerHTML=picks.map(x=>{var t=tiers.get(x.id);
   return '<div class="onboardSeedItem w-full rounded-xl border border-slate-700 p-3 transition-colors" data-id="'+x.id+'"'+(t?' style="border-color:'+borderColorForTier(t)+'"':'')+'>'
   +'<div class="flex items-start justify-between gap-2"><div class="min-w-0">'
   +'<div class="text-sm font-semibold text-slate-100 truncate">'+esc(x.title)+' <span class="text-slate-500 font-normal">· '+x.year+'</span></div>'
   +'<div class="text-[11px] text-slate-500 mt-0.5">'+esc(x.creator)+' · '+esc((x.genres||[]).slice(0,2).join(', '))+'</div>'
   +'</div>'+miniTierBtnsHTML(x.id,t,'onboardSeedTierBtn')+'</div>'
   +'</div>';}).join('');
  $('#onboardSeedCount').textContent=tiers.size+' tiered';
 }
 // "Start from the PK Sample" used to just leave PERSONAL_PROFILE's hardcoded defaults in place
 // without ever writing omniLedgerProfile -- meaning there was no actual saved copy: anyone who
 // picked it and didn't happen to tier/own anything on their very first action had nothing
 // committed at all, and even those who did were silently working from a single shared in-memory
 // object, not a real personal profile decoupled from Payton's own account. Fixed to explicitly
 // clone a starting profile and save it immediately, so it's genuinely "yours" -- editable, and
 // removable -- from the moment you pick it, same as every other onboarding path.
 // The copy comes from data/pk-sample.js, a committed file. It used to be read live from the
 // "payton" cloud account, but any name can be signed into, so whatever the last person signed in
 // as payton left there became every newcomer's starting point. The file only changes through
 // scripts/update-pk-sample.js and a commit. PERSONAL_PROFILE's built-in defaults remain the
 // fallback for a copy of the app that is missing the file.
 on('#onboardSample','click',function(e){
  var btn=e.currentTarget;btn.disabled=true;
  var seed=JSON.parse(JSON.stringify(typeof PK_SAMPLE_PROFILE!=='undefined'?PK_SAMPLE_PROFILE:PERSONAL_PROFILE));
  // Marks this copy as still mimicking Payton's real taste, which is what keeps the GOAT Profile
  // tab's six sample-only recommendation categories (Directors, Actors, Composers, etc. -- see
  // isPaytonSampleProfile above) visible for it, same as Payton's own account, instead of
  // collapsing to the 4 core categories every other profile gets.
  seed.pkSampleOrigin=true;
  try{localStorage.setItem('omniLedgerOnboarded','1');localStorage.setItem('omniLedgerProfile',JSON.stringify(seed));}catch(err){alert('Could not save: '+err.message);btn.disabled=false;return;}
  reloadWithMediaSync({});
 });
 on('#onboardBlank','click',()=>{try{localStorage.setItem('omniLedgerOnboarded','1');localStorage.setItem('omniLedgerProfile','{}');}catch(e){console.warn('omniLedgerProfile failed',e);}reloadWithMediaSync({});});
 on('#onboardImportInput','change',e=>{const file=e.target.files&&e.target.files[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const parsed=JSON.parse(reader.result);if(typeof parsed!=='object'||parsed===null||Array.isArray(parsed))throw new Error('File is not a profile object');localStorage.setItem('omniLedgerOnboarded','1');applyImportedSnapshot(parsed);reloadWithMediaSync({});}catch(err){alert('Could not import that file: '+err.message);}};reader.readAsText(file);});
 on('#onboardSeed','click',()=>{
  const picks=pickSeedCandidates();
  picks.forEach(x=>shownIds.add(x.id));
  renderSeedGrid(picks);
  choiceScreen.classList.add('hidden');seedScreen.classList.remove('hidden');
 });
 // "Show different picks": keeps anything already tiered on screen (so tiering something then
 // asking for more doesn't lose your pick), fetches a genuinely fresh batch for the rest --
 // pickSeedCandidates excludes every id shown so far, so reshuffling never repeats a title.
 // Genuinely a no-op cancel, not a variant of Skip: nothing here has been saved yet (the whole
 // seed screen only ever writes localStorage on Skip/Continue), so going back to reconsider --
 // maybe Start from the PK Sample instead -- just swaps the visible screen back.
 on('#onboardSeedBack','click',()=>{seedScreen.classList.add('hidden');choiceScreen.classList.remove('hidden');});
 on('#onboardSeedMore','click',()=>{
  const keep=currentPicks.filter(x=>tiers.has(x.id));
  const fresh=pickSeedCandidates(Array.from(shownIds));
  fresh.forEach(x=>shownIds.add(x.id));
  const keepIds=new Set(keep.map(x=>x.id));
  renderSeedGrid(keep.concat(fresh.filter(x=>!keepIds.has(x.id))));
 });
 on('#onboardSeedGrid','click',e=>{
  const b=e.target.closest('.onboardSeedTierBtn');if(!b)return;
  const id=b.dataset.id,t=b.dataset.tier;
  if(tiers.get(id)===t)tiers.delete(id);else tiers.set(id,t);
  renderSeedGrid(currentPicks);
 });
 on('#onboardSeedSkip','click',()=>{try{localStorage.setItem('omniLedgerOnboarded','1');localStorage.setItem('omniLedgerProfile','{}');}catch(e){console.warn('omniLedgerProfile failed',e);}reloadWithMediaSync({});});
 on('#onboardSeedContinue','click',()=>{
  try{
   const profile={};
   const golds=[],silvers=[],bronzes=[];
   tiers.forEach((t,id)=>{(t==='gold'?golds:t==='silver'?silvers:bronzes).push(id);});
   // Same three fields toggleDeclaredFavorite/toggleSilverTier/toggleBronzeTier write once you're
   // in the app -- no separate "My Favorites" bucket here, so a seed tiered Gold now looks and
   // scores exactly like any other Gold pick from the moment you land, not a different category.
   if(golds.length)profile.declaredGoatIds=golds;
   if(silvers.length)profile.silverTierIds=silvers;
   if(bronzes.length)profile.bronzeTierIds=bronzes;
   localStorage.setItem('omniLedgerOnboarded','1');
   localStorage.setItem('omniLedgerProfile',JSON.stringify(profile));
  }catch(e){console.warn('storage op failed',e);}
  reloadWithMediaSync({});
 });
})();

on('#wlFilter','click',e=>{const b=e.target.closest('button');if(!b)return;state.wlFilter=b.dataset.wf;$$('#wlFilter button').forEach(x=>x.classList.toggle('on',x===b));renderWatchlist();});
on('#wlTypeSeg','click',e=>{const b=e.target.closest('button');if(!b)return;state.wlType=b.dataset.wt;$$('#wlTypeSeg button').forEach(x=>x.classList.toggle('on',x===b));renderWatchlist();scheduleURLSync();});
on('#wlSortSel','change',e=>{state.wlSort=e.target.value;renderWatchlist();scheduleURLSync();});
let wlSearchT=null;
on('#wlSearch','input',e=>{clearTimeout(wlSearchT);const v=e.target.value;wlSearchT=setTimeout(()=>{state.wlSearchQ=v;renderWatchlist();scheduleURLSync();},120);});
// Move a saved title to or from To Buy. It is a flag on the watchlist entry, so nothing outside the
// Watchlist tab (cards, scoring, recommendations) has anything to redraw beyond the nav count.
function setBuyFromUI(id,v){
 const it=byId.get(id);if(!it)return;
 if(!wlSetBuy(id,v))return;
 updateWlNav();
 renderWatchlist();
 if(v){
  const t=showToast('<span class="toastMsg"><b style="color:#fbbf24">To Buy</b> \u00b7 '+esc(it.title)+' <span class="toastSub">'+(wlDone(id)?'added to':'moved from Up Next to')+' Watchlist \u203a To Buy</span></span>'
   +'<span class="toastActions"><button type="button" class="presetBtn" data-toast="unbuy">Undo</button></span>'
   +'<button type="button" class="toastClose" data-toast="close" aria-label="Dismiss">\u2715</button>',5000);
  t.dataset.id=id;
 }else hideToast();
}
on('#wlGrid','click',e=>{const dn=e.target.closest('.wlDone'),rm=e.target.closest('.wlRemove'),rt=e.target.closest('.wlRate'),by=e.target.closest('.wlBuyBtn'),ub=e.target.closest('.wlUnbuy');
 if(by){setBuyFromUI(by.dataset.id,!wlBuying(by.dataset.id));}
 else if(ub){setBuyFromUI(ub.dataset.id,false);}
 else if(dn){setDoneFromUI(dn.dataset.id,!wlDone(dn.dataset.id));}
 else if(rt){openRateGate(rt.dataset.id);}
 else if(rm){wlToggle(rm.dataset.id);afterWatchStateChange(rm.dataset.id);}});
on('#wlGrid','change',e=>{const d=e.target.closest('.wlDoneDate');if(!d)return;
 // A cleared or unparseable date forgets the date rather than inventing one.
 const ms=msFromDateInput(d.value);wlSetDoneDate(d.dataset.id,ms&&ms<=Date.now()+864e5?ms:null);renderWatchlist();});
on('#wlRecs','click',e=>{const a=e.target.closest('.wlAdd');if(a){wlToggle(a.dataset.id);afterWatchStateChange(a.dataset.id);}});
on('#wlClear','click',()=>{if(typeof confirm==='undefined'||confirm('Clear your entire watchlist? This removes Up Next and your Completed history.')){const ids=Object.keys(WL);WL={};wlSave();ids.forEach(refreshDoneUI);afterWatchStateChange(ids[0]||'');renderWatchlist();}});
on('#wlExport','click',()=>{const items=wlItems().map(x=>{const e=WL[x.id],o={title:x.title,year:x.year,medium:KM[x.kind].label,watched:!!e.watched};if(wlBuying(x.id))o.toBuy=true;if(e.watched&&e.doneAt)o.completedOn=dateInputValue(e.doneAt);if(typeof x.myRating==='number')o.myRating=x.myRating;return o;});
 const blob=new Blob([JSON.stringify(items,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='my-watchlist.json';a.click();});

/* ===================== BOOT ===================== */
// Alphabetical by label -- both Advanced Filters' unpinned list and the pinned main row (which
// filters this same array) start in a-z order, so a slider's position is predictable without
// having to scan every entry first.
const INDEX_DEFS=[['ref','4K Reference','#818cf8'],['beauty','Aesthetic Beauty','#f472b6'],['dread','Atmospheric Dread / Immersion','#fb7185'],['aud','Audience Score','#4ade80'],['awe','Awe / Spectacle','#fbbf24'],['perf','Best Performances','#fda4af'],['comedy','Comic Intent / Wit','#facc15'],['cozy','Comfort / Cozy','#34d399'],['ch','Cosmic Horror','#c084fc'],['crit','Critical Score','#94a3b8'],['emo','Emotional / Sad','#f0abfc'],['funny','Funniest','#fde047'],['shock','Genuine Shock','#fb923c'],['hist','Historically Accurate','#a3e635'],['icon','Iconicness','#fcd34d'],['myst','Ontological / Systems Complexity','#2dd4bf'],['real','Realism','#86efac'],['reality','Reality-Altering','#c4b5fd'],['runtime','Runtime (movies)','#38bdf8',{max:240,step:5,cap:true,zeroLabel:'Any',unit:'m'}],['scary','Scariest','#f87171'],['sci','Scientific','#67e8f9'],['snd','Soundtrack / Audio','#7dd3fc'],['tech','Technical Craft','#a5b4fc'],['vibe2','Vibe / Atmosphere','#e879f9'],['warmth','Warmth / Care','#fdba74']];
// Per-slider options, for the one slider that is not a plain 0-100 floor. Runtime is a CAP in
// minutes whose 0 means "no limit", so it needs its own max/step and reads as "Any" or "120m"
// rather than a bare number. Everything else falls through to the defaults.
const INDEX_OPTS={};INDEX_DEFS.forEach(function(d){INDEX_OPTS[d[0]]=d[3]||{};});
function idxDisplay(k,v){
 var o=INDEX_OPTS[k]||{};
 if(!v&&o.zeroLabel)return o.zeroLabel;
 return String(v)+(o.unit||'');
}
// Alphabetical display order for genre families -- a separate sorted copy, not a reorder of
// GENRE_FAMILIES itself, since that array's order also decides which family wins as fam[0] (the
// "primary" family) for a work matching more than one regex, which pickSeedCandidates and others
// rely on. Sorting the source array would silently change that unrelated behavior.
const GENRE_FAMILIES_AZ=GENRE_FAMILIES.slice().sort((a,b)=>a[0].localeCompare(b[0]));
// Genre chips are tri-state: neutral -> included (must match) -> excluded (must NOT match) -> back
// to neutral. Included stays the existing indigo "on" look; excluded gets a distinct red/struck
// treatment so the two are never confusable at a glance.
function buildGenreChips(){
 // Counts shown on each chip are contextual -- how many works this genre would leave in scope
 // given every OTHER active filter (search, type, sliders, ratings, tiers, owned...), not a static
 // count over the whole corpus. GENRE_COUNTS still decides which genres exist in the corpus at all
 // (so a genre with zero works ever isn't offered); the number displayed comes from the live pool.
 // True Story and English sit in the row alphabetically like any family. Each one's count respects
 // the other parts' picks, and theirs respect it, because the parts combine with AND.
 const pool=state.view==='controller'?filteredSkipping(new Set(['genre'])):null;
 const names=GENRE_FAMILIES_AZ.map(f=>f[0]).filter(name=>GENRE_COUNTS[name]);
 if(TRUE_STORY_COUNT)names.push(TRUE_STORY_CHIP);
 if(ENGLISH_COUNT)names.push(ENGLISH_CHIP);
 names.sort((a,b)=>a.localeCompare(b));
 $('#genreChips').innerHTML=names.map(name=>{const facet=genreChipFacet(name),ts=facet==='ts',lang=facet==='lang';
  const n=!pool?(ts?TRUE_STORY_COUNT:lang?ENGLISH_COUNT:GENRE_COUNTS[name]):pool.filter(x=>genreFacetHas(x,name)&&genreFacetPasses(x,facet)).length;
  const on=state.genres.includes(name),off=state.genresExclude.includes(name);
  const style=on?'color:#0B0F19;background:#a5b4fc;border-color:#a5b4fc;font-weight:700':off?'color:#fca5a5;background:#7f1d1d33;border-color:#f8717166;text-decoration:line-through;font-weight:700':(n===0?'opacity:.45':'');
  const title=lang?(on?'English originals only -- click for everything first made in another language instead':off?'Not English: works first made in another language -- click to clear':n===0?'No English-language works match your current filters':'Original language. Click for works first made in English, click again for everything first made in another language. Films, series and books -- games carry no language, so they drop out while this is on')
   :on?'Included -- click to exclude instead':off?'Excluded -- click to clear':(n===0?'No works match your current filters with this genre':ts?'Based on real events or people. Click to include (combines with the genres you pick), click again to exclude':'Click to include, click again to exclude');
  return '<button type="button" class="chip genreChip" data-g="'+esc(name)+'" title="'+title+'" style="cursor:pointer;'+style+'">'+(off?'✕ ':'')+esc(name)+' <span style="opacity:.6">'+n+'</span></button>';}).join('');
}
const TIER_CHIP_DEFS=[['gold','🥇 Gold','#fbbf24'],['silver','🥈 Silver','#cbd5e1'],['bronze','🥉 Bronze','#cd7f32']];
// Tier chips are tri-state, same cycle as genre chips: neutral -> required (must have this tier) ->
// excluded (must NOT have this tier) -> back to neutral.
function buildTierFilterChips(){
 const el=$('#tierChips');if(!el)return;
 el.innerHTML=TIER_CHIP_DEFS.map(d=>{const key=d[0],label=d[1],color=d[2];
  const on=state.tierFilter.includes(key),off=state.tierFilterExclude.includes(key);
  const style=on?'color:#0B0F19;background:'+color+';border-color:'+color+';font-weight:700':off?'color:#fca5a5;background:#7f1d1d33;border-color:#f8717166;text-decoration:line-through;font-weight:700':'color:'+color;
  const title=on?'Required -- click to exclude instead':off?'Excluded -- click to clear':'Click to require, click again to exclude';
  return '<button type="button" class="chip tierChip" data-tier="'+key+'" title="'+title+'" style="cursor:pointer;'+style+'">'+(off?'✕ ':'')+label+'</button>';}).join('');
}
function buildRatingChips(){
 // Same contextual-count treatment as buildGenreChips -- see its comment.
 const pool=state.view==='controller'?filteredSkipping(new Set(['rating'])):null;
 $('#ratingChips').innerHTML=RATING_ORDER.filter(r=>RATING_COUNTS[r]).map(r=>{
  const n=pool?pool.filter(x=>x.rating===r).length:RATING_COUNTS[r];
  const on=state.ratings.includes(r);
  const style=on?'color:#0B0F19;background:#5eead4;border-color:#5eead4;font-weight:700':(n===0?'opacity:.45':'');
  const title=n===0&&!on?'No works match your current filters with this rating':'';
  return '<button type="button" class="chip ratingChip" data-r="'+esc(r)+'" style="cursor:pointer;'+style+'"'+(title?' title="'+title+'"':'')+'>'+esc(r)+' <span style="opacity:.6">'+n+'</span></button>';}).join('');
}
// Pinning: a user can pin any of the 17 specialized index sliders to the always-visible main
// filter row instead of needing to open Advanced Filters every time to reach it. A slider lives in
// exactly one place at a time (moved, not duplicated) so there's only ever one live DOM element per
// index and no risk of two copies drifting out of sync.
function pinnedIdxSet(){return new Set(PERSONAL_PROFILE.pinnedIdx||DEFAULT_PINNED_IDX);}
// Per-index tooltip text where the label alone doesn't make the metric's meaning obvious --
// Technical Craft in particular blends different components per media type and otherwise looks
// like an unexplained duplicate of 4K Reference / Soundtrack.
const IDX_DESC={crit:'Critic reception, normalized to be comparable across media. Every critic score is a careful estimate for now -- no licensed critic source has been applied to any work yet -- and each medium was estimated on its own convention (Tomatometer-style for film and TV, Metacritic-style for games, reader consensus for books), so this puts each medium on the corpus\u2019s overall spread first, preserving every work\u2019s standing within its own medium.',aud:'Audience reception, put on one scale across media the same way as Critical Score. For films and series it is IMDb\u2019s user rating (\u00d710, retrieved 2026-09-25); for games and books it is still an estimate.',dread:'Atmospheric dread index for film & TV \u00b7 immersion / tension index for games.',myst:'Ontological complexity for film & TV \u00b7 systems complexity for games. Puzzle-boxes, recursive timelines, deep mechanics.',warmth:'How much the work extends care, toward its people and toward you. Independent of happiness, comedy and dread -- a devastating film can score high, a cheerful one can score low.',comedy:'How much the work is trying to be funny, and how well it lands -- independent of genre and of warmth. A witty drama can outscore a leaden comedy.',beauty:'How beautiful the work is as a made object -- composition, imagery, sound, language, design -- independent of subject matter, budget or how pleasant it is to sit with.',runtime:'Caps movie runtime -- TV, games and books are unaffected since there is no one comparable length metric across them. Slide to 240+ or leave at Any to turn it off.',tech:'A broad craft average, distinct from the more specific 4K Reference and Soundtrack sliders below. Movies & TV: mean of 4K transfer fidelity, audio soundscape and cinematography. Games: mean of engine/graphics performance and art direction. Books: mean of prose craft and idea density.'};
function sliderBlockHTML(d,pinned){
 var star='<button type="button" class="pinIdxBtn" data-k="'+d[0]+'" title="'+(pinned?'Unpin from the main filter row':'Pin to the main filter row, so it always shows without opening Advanced Filters')+'" style="cursor:pointer;background:none;border:none;padding:0;line-height:1;color:'+(pinned?d[2]:'#475569')+'">📌</button>';
 var desc=IDX_DESC[d[0]];
 var o=d[3]||{};
 // A cap ("≤ 120m") reads the opposite way round from a floor ("≥ 80"), so the operator and the
 // aria-label follow the slider's own meaning instead of being hardcoded as a minimum.
 var op=o.cap?' \u2264':' \u2265';
 var labelSpan='<span class="fieldlbl mb-0 flex items-center gap-1.5'+(desc?' cursor-help':'')+'"'+(desc?' title="'+esc(desc)+'"':'')+' style="color:'+d[2]+'">'+star+' '+d[1]+op+'</span>';
 var v=state.idx[d[0]]||0;
 return '<div><div class="flex justify-between items-baseline mb-1.5">'+labelSpan+'<span class="text-[12px] font-bold tabular-nums" style="color:'+d[2]+'" id="idxV_'+d[0]+'">'+idxDisplay(d[0],v)+'</span></div>'
  +'<input type="range" class="idxSlider" data-k="'+d[0]+'" min="0" max="'+(o.max||100)+'" step="'+(o.step||1)+'" value="'+v+'" aria-label="'+(o.cap?'Maximum ':'Minimum ')+esc(d[1])+'"/></div>';
}
function buildIndexSliders(){
 var pinned=pinnedIdxSet();
 $('#indexSliders').innerHTML=INDEX_DEFS.filter(d=>!pinned.has(d[0])).map(d=>sliderBlockHTML(d,false)).join('')
  ||'<div class="text-[11px] text-slate-500 col-span-full">All specialized indices are pinned to the main filter row above.</div>';
 buildPinnedMainSliders();
}
function buildPinnedMainSliders(){
 var pinned=pinnedIdxSet();
 var el=$('#pinnedMainSliders');if(!el)return;
 var defs=INDEX_DEFS.filter(d=>pinned.has(d[0]));
 el.classList.toggle('hidden',!defs.length);
 el.innerHTML=defs.map(d=>sliderBlockHTML(d,true)).join('');
}
function togglePinIdx(key){
 syncFromStorage();
 PERSONAL_PROFILE.pinnedIdx=PERSONAL_PROFILE.pinnedIdx||DEFAULT_PINNED_IDX.slice();
 var i=PERSONAL_PROFILE.pinnedIdx.indexOf(key);
 if(i>=0)PERSONAL_PROFILE.pinnedIdx.splice(i,1);else PERSONAL_PROFILE.pinnedIdx.push(key);
 try{const written=JSON.stringify(PERSONAL_PROFILE);localStorage.setItem('omniLedgerProfile',written);_profileRawSeen=written;localStorage.setItem('omniLedgerOnboarded','1');}catch(e){console.warn('omniLedgerOnboarded failed',e);}
 buildIndexSliders(); // rebuilds both the advanced list and the pinned main row, preserving state.idx values
}
function syncAdvCount(){
 // Only counts filters that actually live inside the collapsed Advanced panel -- genre, owned/not-
 // owned, and tier moved to the always-visible main row, so they no longer need this badge to
 // surface them.
 let n=state.ratings.length+IDX_KEYS.filter(k=>state.idx[k]>0).length+(state.yearMin!=null||state.yearMax!=null?1:0)+(state.combine?1:0)+(state.idx.runtime>0?1:0);
 const c=$('#advCount');if(c){c.style.display=n?'inline-flex':'none';c.textContent=n+' on';}
}
on('#advToggle','click',()=>{const pnl=$('#advPanel');pnl.classList.toggle('hidden');$('#advCaret').style.transform=pnl.classList.contains('hidden')?'':'rotate(90deg)';});
on('#genreChips','click',e=>{const b=e.target.closest('.genreChip');if(!b)return;const g=b.dataset.g;
 const inI=state.genres.indexOf(g),inX=state.genresExclude.indexOf(g);
 if(inI>=0){state.genres.splice(inI,1);state.genresExclude.push(g);} // included -> excluded
 else if(inX>=0){state.genresExclude.splice(inX,1);} // excluded -> neutral
 else{state.genres.push(g);} // neutral -> included
 buildGenreChips();syncAdvCount();refresh();});
on('#genreClear','click',()=>{state.genres=[];state.genresExclude=[];buildGenreChips();syncAdvCount();refresh();});
on('#ratingChips','click',e=>{const b=e.target.closest('.ratingChip');if(!b)return;const r=b.dataset.r;const i=state.ratings.indexOf(r);if(i<0)state.ratings.push(r);else state.ratings.splice(i,1);buildRatingChips();syncAdvCount();refresh();});
on('#ratingClear','click',()=>{state.ratings=[];buildRatingChips();syncAdvCount();refresh();});
function handleIdxSliderInput(e){const sl=e.target.closest('.idxSlider');if(!sl)return;const k=sl.dataset.k;state.idx[k]=+sl.value;const v=$('#idxV_'+k);if(v)v.textContent=idxDisplay(k,+sl.value);maybeAutoSort();syncAdvCount();refresh();}
on('#indexSliders','input',handleIdxSliderInput);
on('#pinnedMainSliders','input',handleIdxSliderInput);
function handlePinBtnClick(e){const b=e.target.closest('.pinIdxBtn');if(!b)return;togglePinIdx(b.dataset.k);}
on('#indexSliders','click',handlePinBtnClick);
on('#pinnedMainSliders','click',handlePinBtnClick);
on('#combineMode','change',e=>{state.combine=e.target.checked;refresh();});
on('#ownedToggle','change',e=>{state.ownedOnly=e.target.checked;if(e.target.checked){state.notOwnedOnly=false;const no=$('#notOwnedToggle');if(no)no.checked=false;}syncAdvCount();refresh();});
on('#notOwnedToggle','change',e=>{state.notOwnedOnly=e.target.checked;if(e.target.checked){state.ownedOnly=false;const o=$('#ownedToggle');if(o)o.checked=false;}syncAdvCount();refresh();});
on('#doneToggle','change',e=>{state.doneOnly=e.target.checked;if(e.target.checked){state.notDoneOnly=false;const o=$('#notDoneToggle');if(o)o.checked=false;}syncAdvCount();refresh();});
on('#notDoneToggle','change',e=>{state.notDoneOnly=e.target.checked;if(e.target.checked){state.doneOnly=false;const o=$('#doneToggle');if(o)o.checked=false;}syncAdvCount();refresh();});
on('#franchiseToggle','change',e=>{state.franchiseOnly=e.target.checked;if(e.target.checked){state.standaloneOnly=false;const o=$('#standaloneToggle');if(o)o.checked=false;}syncAdvCount();refresh();});
on('#standaloneToggle','change',e=>{state.standaloneOnly=e.target.checked;if(e.target.checked){state.franchiseOnly=false;const o=$('#franchiseToggle');if(o)o.checked=false;}syncAdvCount();refresh();});
on('#ratedToggle','change',e=>{state.ratedOnly=e.target.checked;if(e.target.checked){state.unratedOnly=false;const u=$('#unratedToggle');if(u)u.checked=false;}maybeAutoSort();syncAdvCount();refresh();});
on('#unratedToggle','change',e=>{state.unratedOnly=e.target.checked;if(e.target.checked){state.ratedOnly=false;const r=$('#ratedToggle');if(r)r.checked=false;}syncAdvCount();refresh();});
on('#tierChips','click',e=>{const b=e.target.closest('.tierChip');if(!b)return;const t=b.dataset.tier;
 const inI=state.tierFilter.indexOf(t),inX=state.tierFilterExclude.indexOf(t);
 if(inI>=0){state.tierFilter.splice(inI,1);state.tierFilterExclude.push(t);} // required -> excluded
 else if(inX>=0){state.tierFilterExclude.splice(inX,1);} // excluded -> neutral
 else{state.tierFilter.push(t);} // neutral -> required
 buildTierFilterChips();maybeAutoSort();syncAdvCount();refresh();});
on('#yearMin','input',e=>{state.yearMin=e.target.value?+e.target.value:null;syncAdvCount();refresh();});
on('#yearMax','input',e=>{state.yearMax=e.target.value?+e.target.value:null;syncAdvCount();refresh();});
on('#yearPresets','click',e=>{const b=e.target.closest('button');if(!b)return;
 state.yearMin=b.dataset.ymin?+b.dataset.ymin:null;state.yearMax=b.dataset.ymax?+b.dataset.ymax:null;
 $('#yearMin').value=state.yearMin!=null?state.yearMin:'';$('#yearMax').value=state.yearMax!=null?state.yearMax:'';
 syncAdvCount();refresh();});
on('#discoverBtn','click',()=>{
 if(isDiscoverActive()){
  state.notOwnedOnly=false;state.notDoneOnly=false;state.unratedOnly=false;
  state.tierFilterExclude=state.tierFilterExclude.filter(t=>!DISCOVER_TIERS.includes(t));
 }else{
  // "Untried" means new to you: not owned, not already finished, not already tiered, and not
  // already rated -- a rating can only come after trying something, which is why every other
  // recommendation list (buildGeneratedRec, blind spots, the Watchlist's picks) skips rated works
  // too. "My Rating ≥" is cleared with it, since no unrated work could pass it.
  state.ownedOnly=false;state.notOwnedOnly=true;state.doneOnly=false;state.notDoneOnly=true;
  state.ratedOnly=false;state.unratedOnly=true;state.minMyRating=0;
  const mr=$('#minMyRating');if(mr)mr.value=0;const mrv=$('#minMyRatingV');if(mrv)mrv.textContent='0.0';
  state.tierFilter=state.tierFilter.filter(t=>!DISCOVER_TIERS.includes(t));
  state.tierFilterExclude=Array.from(new Set(state.tierFilterExclude.concat(DISCOVER_TIERS)));
  state.sort='gm';const ss=$('#sortSel');if(ss)ss.value='gm';
 }
 const ot=$('#ownedToggle');if(ot)ot.checked=state.ownedOnly;
 const nt=$('#notOwnedToggle');if(nt)nt.checked=state.notOwnedOnly;
 const dt=$('#doneToggle');if(dt)dt.checked=state.doneOnly;
 const ndt=$('#notDoneToggle');if(ndt)ndt.checked=state.notDoneOnly;
 const rt=$('#ratedToggle');if(rt)rt.checked=state.ratedOnly;
 const urt=$('#unratedToggle');if(urt)urt.checked=state.unratedOnly;
 buildTierFilterChips();syncAdvCount();refresh();
});
on('#activeBar','click',e=>{
 if(e.target.closest('#restoreFilters')){restoreLastFilters();return;}
 if(e.target.closest('#forgetFilters')){forgetLastFilters();return;}
 if(e.target.closest('#clearAllF')){clearAllFilters();return;}
 if(e.target.closest('#activeBarToggle')){activeBarExpanded=!activeBarExpanded;renderActiveBar();return;}
 const b=e.target.closest('.activeChip');if(!b)return;const c=b.dataset.clr;
 if(c==='q'){state.q='';$('#q').value='';}
 else if(c.indexOf('type:')===0){const k=c.slice(5);state.types=state.types.filter(x=>x!==k);syncTypeSeg();}
 else if(c==='struct'){state.struct='all';$('#structSel').value='all';}
 else if(c.indexOf('plat:')===0){const p=c.slice(5);state.plats=state.plats.filter(x=>x!==p);updatePlatLabel();}
 else if(c==='year'){state.yearMin=state.yearMax=null;$('#yearMin').value='';$('#yearMax').value='';}
 else if(c==='owned'){state.ownedOnly=false;const o=$('#ownedToggle');if(o)o.checked=false;}
 else if(c==='notowned'){state.notOwnedOnly=false;const no=$('#notOwnedToggle');if(no)no.checked=false;}
 else if(c==='done'){state.doneOnly=false;const d=$('#doneToggle');if(d)d.checked=false;}
 else if(c==='notdone'){state.notDoneOnly=false;const nd=$('#notDoneToggle');if(nd)nd.checked=false;}
 else if(c==='franchise'){state.franchiseOnly=false;const f=$('#franchiseToggle');if(f)f.checked=false;}
 else if(c==='standalone'){state.standaloneOnly=false;const sa=$('#standaloneToggle');if(sa)sa.checked=false;}
 else if(c.indexOf('tierEx:')===0){const t=c.slice(7);state.tierFilterExclude=state.tierFilterExclude.filter(x=>x!==t);buildTierFilterChips();}
 else if(c.indexOf('tier:')===0){const t=c.slice(5);state.tierFilter=state.tierFilter.filter(x=>x!==t);buildTierFilterChips();}
 else if(c.indexOf('genre:')===0){const g=c.slice(6);state.genres=state.genres.filter(x=>x!==g);buildGenreChips();}
 else if(c.indexOf('genreEx:')===0){const g=c.slice(8);state.genresExclude=state.genresExclude.filter(x=>x!==g);buildGenreChips();}
 else if(c.indexOf('rating:')===0){const r=c.slice(7);state.ratings=state.ratings.filter(x=>x!==r);buildRatingChips();}
 else if(c.indexOf('idx:')===0){const k=c.slice(4);state.idx[k]=0;const sl=$$('.idxSlider').find(s=>s.dataset.k===k);if(sl)sl.value=0;const vv=$('#idxV_'+k);if(vv)vv.textContent=idxDisplay(k,0);}
 else if(c==='minGoat'){state.minGoat=0;$('#minGoat').value=0;$('#minGoatV').textContent='0';}
 else if(c==='minMyRating'){state.minMyRating=0;$('#minMyRating').value=0;$('#minMyRatingV').textContent='0.0';}
 else if(c==='rated'){state.ratedOnly=false;const r=$('#ratedToggle');if(r)r.checked=false;}
 else if(c==='unrated'){state.unratedOnly=false;const u=$('#unratedToggle');if(u)u.checked=false;}
 syncAdvCount();refresh();
});
function clearAllFilters(){
 Object.assign(state,{q:'',types:[],struct:'all',plats:[],minGoat:0,minMyRating:0,ratedOnly:false,unratedOnly:false,genres:[],genresExclude:[],ratings:[],ownedOnly:false,notOwnedOnly:false,doneOnly:false,notDoneOnly:false,franchiseOnly:false,standaloneOnly:false,tierFilter:[],tierFilterExclude:[],yearMin:null,yearMax:null,combine:false});
 buildTierFilterChips();
 state.idx={snd:0,ref:0,ch:0,emo:0,awe:0,cozy:0,perf:0,icon:0,scary:0,real:0,reality:0,shock:0,sci:0,funny:0,hist:0,vibe2:0,crit:0,aud:0,tech:0,dread:0,myst:0,warmth:0,comedy:0,beauty:0,runtime:0};state.ratings=[];
 $('#q').value='';var ss=$('#structSel');if(ss)ss.value='all';updatePlatLabel();
 var mgs=$('#minGoat');if(mgs)mgs.value=0;var mgv2=$('#minGoatV');if(mgv2)mgv2.textContent='0';
 var mmrs=$('#minMyRating');if(mmrs)mmrs.value=0;var mmrv2=$('#minMyRatingV');if(mmrv2)mmrv2.textContent='0.0';
 syncTypeSeg();
 $$('.idxSlider').forEach(sl=>{sl.value=0;var c=$('#idxV_'+sl.dataset.k);if(c)c.textContent=idxDisplay(sl.dataset.k,0);});
 $('#combineMode').checked=false;const _o=$('#ownedToggle');if(_o)_o.checked=false;const _no=$('#notOwnedToggle');if(_no)_no.checked=false;
 const _r=$('#ratedToggle');if(_r)_r.checked=false;const _ur=$('#unratedToggle');if(_ur)_ur.checked=false;
 const _d=$('#doneToggle');if(_d)_d.checked=false;const _nd=$('#notDoneToggle');if(_nd)_nd.checked=false;
 const _f=$('#franchiseToggle');if(_f)_f.checked=false;const _sa=$('#standaloneToggle');if(_sa)_sa.checked=false;
 $('#yearMin').value='';$('#yearMax').value='';
 buildGenreChips();buildRatingChips();syncAdvCount();refresh();
}
buildGenreChips();buildRatingChips();buildTierFilterChips();buildIndexSliders();
var PLAT_GROUPS=null;
function buildPlatSelect(){
 var u=a=>Array.from(new Set(a.filter(Boolean))).sort();
 PLAT_GROUPS=[
  {name:'Networks & Streamers',opts:u(tvShows.map(t=>t.networkStreamer))},
  {name:'Gaming Platforms',opts:u(videoGames.flatMap(g=>g.platformAvailability))},
  {name:'Film Studios',opts:u(movies.map(m=>m.studio))},
  {name:'Book Publishers',opts:u(books.map(b=>b.publisher))}
 ];
}
// Multi-select: picking a platform/network/studio no longer replaces the previous pick or closes
// the popup -- it toggles that one option on/off in state.plats (OR-matched, same "any selected"
// semantics as genre chips), so someone can build "A24 + Warner Bros." in one open/close cycle.
function renderPlatList(q){
 if(!PLAT_GROUPS)buildPlatSelect();
 q=(q||'').trim().toLowerCase();
 var listEl=$('#platCombo .rcList');if(!listEl)return;
 var html=state.plats.length?'<div class="rcOpt" data-v="__clear__" style="color:#fca5a5">\u2715 Clear selection ('+state.plats.length+')</div>':'';
 var any=false;
 PLAT_GROUPS.forEach(function(g){
  var matches=q?g.opts.filter(function(o){return o.toLowerCase().indexOf(q)>=0;}):g.opts;
  if(!matches.length)return;
  any=true;
  html+='<div class="rcOptGroup">'+esc(g.name)+'</div>';
  html+=matches.map(function(o){var sel=state.plats.indexOf(o)>=0;return '<div class="rcOpt'+(sel?' sel':'')+'" data-v="'+esc(o)+'" title="'+esc(o)+'">'+(sel?'\u2611 ':'\u2610 ')+esc(o)+'</div>';}).join('');
 });
 if(!any&&!html)html='<div class="rcEmpty">No platform matches \u201c'+esc(q)+'\u201d</div>';
 listEl.innerHTML=html;
}
function updatePlatLabel(){
 var lbl=$('#platCombo .rcLabel');if(!lbl)return;
 lbl.textContent=!state.plats.length?'Any platform / network / studio':state.plats.length===1?state.plats[0]:state.plats.length+' selected: '+state.plats.join(', ');
}
function togglePlat(v){
 if(v==='__clear__'){state.plats=[];}
 else{var i=state.plats.indexOf(v);if(i>=0)state.plats.splice(i,1);else state.plats.push(v);}
 updatePlatLabel();renderPlatList($('#platCombo .rcSearch')?$('#platCombo .rcSearch').value:'');refresh();
}
buildPlatSelect();
(function initPlatCombo(){
 var combo=$('#platCombo');if(!combo)return;
 var field=combo.querySelector('.rcField'),pop=combo.querySelector('.rcPop'),search=combo.querySelector('.rcSearch');
 function open(){closeAllCombos(combo);combo.classList.add('open');pop.classList.remove('hidden');lastComboOpenAt=Date.now();renderPlatList('');search.value='';setTimeout(function(){search.focus();},30);}
 function close(){combo.classList.remove('open');pop.classList.add('hidden');}
 field.addEventListener('click',function(e){e.stopPropagation();combo.classList.contains('open')?close():open();});
 field.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});
 search.addEventListener('input',function(){renderPlatList(this.value);});
 search.addEventListener('keydown',function(e){if(e.key==='Escape'){close();field.focus();}else if(e.key==='Enter'){var f=combo.querySelector('.rcOpt');if(f){togglePlat(f.dataset.v);}}});
 combo.querySelector('.rcList').addEventListener('click',function(e){var opt=e.target.closest('.rcOpt');if(!opt)return;
  // togglePlat() re-renders .rcList's innerHTML synchronously, which detaches the clicked node
  // before this click finishes bubbling -- the shared outside-click-close listener on `document`
  // then sees a target with no `.radarCombo` ancestor to find (it's an orphaned node) and closes
  // the popup as if this had been a click outside it. stopPropagation keeps a pick from ever
  // reaching that listener, so the popup stays open across multiple picks as intended.
  e.stopPropagation();togglePlat(opt.dataset.v);});
 // Outside-click and Escape are handled once, for every .radarCombo including this one -- see the
 // shared closeAllCombos listener registered earlier in the script. No separate listener needed here.
})();
// Redrawn on every profile change (rerenderAfterProfileChange), not just at boot: the Owned count
// used to stay at its page-load value until a reload, however many titles were owned or unowned.
function renderHeadStats(){
 const el=$('#headStats');if(!el)return;
 el.innerHTML=[
  {icon:'◈',label:'Indexed Works',n:ALL.length,color:'#5eead4'},
  {icon:'✓',label:'Owned',n:ALL.filter(function(x){return x.owned;}).length,color:'#4ade80'},
  {icon:'🔮',label:'Contenders',n:upcomingContenders().length,color:'#c084fc'}
 ].map(function(s){
  return '<div class="statTile"><span class="statIcon" style="color:'+s.color+'">'+s.icon+'</span><div><div class="statNum" style="color:'+s.color+'">'+s.n.toLocaleString()+'</div><div class="statLbl">'+s.label+'</div></div></div>';
 }).join('');
}
renderHeadStats();
(function(){var lc=$('#luCount');if(lc){var m=ALL.filter(function(x){return x.kind==='movie'}).length,t=ALL.filter(function(x){return x.kind==='tv'}).length,g=ALL.filter(function(x){return x.kind==='game'}).length,b=ALL.filter(function(x){return x.kind==='book'}).length;lc.textContent=ALL.length+' works · '+m+' films / '+t+' series / '+g+' games / '+b+' books';}})();
var mi=$('#matrixIntro');if(mi)mi.textContent='Elite specialized brackets computed across the full '+ALL.length.toLocaleString()+'-work corpus (Global Controller filters intentionally ignored here so brackets stay canonical). Pick a medium to see the best of each bracket in just that medium, or narrow to what you own or don’t own yet. Hover rows for full credits.';
on('#matrixOwnBtn','click',()=>{matrixOwn=MATRIX_OWN_NEXT[matrixOwn]||'all';renderMatrices(ALL,$,$$);scheduleURLSync();});
on('#matrixMedSeg','click',e=>{const b=e.target.closest('button[data-mx]');if(!b||b.dataset.mx===matrixMedium)return;matrixMedium=b.dataset.mx;renderMatrices(ALL,$,$$);scheduleURLSync();});
var matrixNavSearchT=null;
on('#matrixNavSearch','input',e=>{clearTimeout(matrixNavSearchT);const v=e.target.value;matrixNavSearchT=setTimeout(()=>{matrixNavQ=v;renderMatrices(ALL,$,$$);scheduleURLSync();},120);});
on('#matrixNav','click',e=>{const a=e.target.closest('.matrixNavLink');if(!a)return;e.preventDefault();const el=document.getElementById(a.dataset.anchor);if(el)jumpToMatrixSection(el);});
// The sticky <header> covers whatever's pinned to viewport y=0, and its height isn't a constant
// -- it wraps differently by theme/width and by whether the controls row has broken into extra
// lines -- so a fixed scroll-margin-top (the old approach) drifts out of sync with reality and the
// jump lands with the section's heading still tucked under the header. Measuring the header's live
// rendered height right before every jump keeps the section's top edge (and its heading) landing
// just below the header no matter how tall it currently is.
function jumpToMatrixSection(el){
 const header=document.querySelector('header.sticky');
 const headerH=header?header.getBoundingClientRect().height:0;
 const gap=12;
 const top=el.getBoundingClientRect().top+window.pageYOffset-headerH-gap;
 window.scrollTo({top:Math.max(0,top),behavior:'smooth'});
}
// Reference Matrices, Creator Archives, Contenders and the GOAT Profile are not drawn here: boot
// ends in applyStateToStaticControls(), which draws whichever of them is on screen and marks the
// rest stale, so each is built the first time it is opened instead of on every page load.
document.addEventListener('click',e=>{const b=e.target.closest('.contMedBtn');if(b){contMedium=b.dataset.med;renderContenders();scheduleURLSync();}});
document.addEventListener('click',e=>{const b=e.target.closest('.contSortBtn');if(b){contSort=b.dataset.sort;$$('.contSortBtn').forEach(function(x){x.classList.toggle('on',x===b);});renderContenders();scheduleURLSync();}});
let contSearchT=null;
on('#contSearch','input',e=>{clearTimeout(contSearchT);const v=e.target.value;contSearchT=setTimeout(()=>{contSearchQ=v;renderContenders();scheduleURLSync();},120);});
/* ♡ on a contender card: puts it on your watchlist (up in the Your Watchlist area) or takes it off. Saved through
   mutateProfile like every other edit, so it syncs to the cloud account and merges per title. */
/* The owner's new picks reach the owner's account and PK Sample accounts by themselves. The PK
   Sample watchlist (data/pk-sample.js) is where a pick is added for good; a saved profile only
   copied it once, at onboarding, so a pick added later (The Heart in Winter, say) never reached
   an account that already existed. Each pick is offered exactly once: its id goes into
   pkWatchlistSeen, so one taken off with the ♡ stays off. Only for a profile saved in this browser
   (a fresh one is still on the built-in defaults), and only for titles still to come. Saved
   through mutateProfile, so it syncs like a ♡ tap. Runs when the Contenders tab opens. */
function syncPkWatchlist(){
 if(!PROFILE_FROM_STORAGE||typeof PK_SAMPLE_PROFILE==='undefined'||!isPaytonSampleProfile())return false;
 const pkIds=Object.keys((PK_SAMPLE_PROFILE&&PK_SAMPLE_PROFILE.watchlist)||{});
 const wl=PERSONAL_PROFILE.watchlist||{};
 const seen=new Set(Array.isArray(PERSONAL_PROFILE.pkWatchlistSeen)?PERSONAL_PROFILE.pkWatchlistSeen:[]);
 const unseen=pkIds.filter(id=>!seen.has(id));
 if(!unseen.length)return false;
 const toAdd=unseen.filter(id=>{const c=contenders.find(x=>x.id===id);return c&&!wl[id]&&!isOutNow(c);});
 mutateProfile(p=>{
  const w=Object.assign({},p.watchlist||{});
  let next=Object.keys(w).reduce((m,k)=>Math.max(m,Number(w[k])||0),0);
  toAdd.forEach(id=>{w[id]=++next;});
  p.watchlist=w;
  p.pkWatchlistSeen=Array.from(new Set((Array.isArray(p.pkWatchlistSeen)?p.pkWatchlistSeen:[]).concat(pkIds)));
 });
 return true;
}
function toggleContenderWatch(cid){
 mutateProfile(p=>{
  const wl=Object.assign({},p.watchlist||{});
  if(wl[cid])delete wl[cid];
  else wl[cid]=Object.keys(wl).reduce((m,k)=>Math.max(m,Number(wl[k])||0),0)+1;
  p.watchlist=wl;
 });
 renderContenders();
 renderHeadStats();
}
document.addEventListener('click',e=>{const b=e.target.closest('.contWatchBtn');if(b)toggleContenderWatch(b.dataset.cid);});
document.addEventListener('click',e=>{const b=e.target.closest('.contMigratedBtn');if(b){clearAllFilters();state.q=b.dataset.q;const qi=$('#q');if(qi)qi.value=b.dataset.q;switchView('controller');refresh();}});
$('#integrity').textContent='Integrity check · '+movies.length+' films · '+tvShows.length+' series · '+videoGames.length+' games · '+books.length+' books · '+directorsPantheon.length+' directors · '+authorsPantheon.length+' authors · '+gamingAuteurs.length+' auteurs · '+contenders.length+' contenders';
console.assert(movies.length>0&&tvShows.length>0&&videoGames.length>0&&books.length>0&&directorsPantheon.length>=1&&authorsPantheon.length>=1&&gamingAuteurs.length>=1&&contenders.length>=1,'Dataset integrity violation');
console.assert((function(){const have=new Set(ALL.map(x=>x.kind+'|'+x.title));return FRANCHISE_EXTRA.every(g=>g[1].every(e=>have.has(FRANCHISE_KIND[e[0]]+'|'+e.slice(2))));})(),'FRANCHISE_EXTRA names a title that is not in the corpus');
updateWlNav();

/* ===================== COMMAND PALETTE (Cmd/Ctrl-K) ===================== */
var TAB_LABELS={controller:'Global Controller',goat:'GOAT Profile',collection:'Collection',contenders:'Contenders Ledger',watchlist:'Watchlist',portrait:'Taste Portrait',viz:'Visualization Suite',timeline:'Timeline',creators:'Creator Archives',matrix:'Reference Matrices'};
function focusWork(id){
 var it=byId.get(id);if(!it)return;
 clearAllFilters();
 state.q=it.title;var qi=$('#q');if(qi)qi.value=it.title;
 switchView('controller');refresh();
}
function focusCreator(name){
 switchView('viz');
 (window.requestAnimationFrame||setTimeout)(function(){renderGraph({type:'creator',key:name});var gw=$('#graphWrap');if(gw&&gw.scrollIntoView)gw.scrollIntoView({behavior:'smooth',block:'center'});});
}
function focusFamily(fam){
 clearAllFilters();
 state.genres=[fam];
 if(typeof buildGenreChips==='function')buildGenreChips();
 if(typeof syncAdvCount==='function')syncAdvCount();
 var ap=$('#advPanel');if(ap&&ap.classList.contains('hidden')){ap.classList.remove('hidden');var caret=$('#advCaret');if(caret)caret.style.transform='rotate(90deg)';}
 switchView('controller');refresh();
}
// Reliability: re-fit charts and the relationship graph on viewport resize / device rotation.
var _rzT;window.addEventListener('resize',function(){clearTimeout(_rzT);_rzT=setTimeout(function(){
 if(state.view==='viz'){['bubble','radar'].forEach(function(k){if(CH[k]&&CH[k].resize)try{CH[k].resize();}catch(e){console.warn('chart resize failed',e);}});if(typeof renderSankey==='function')renderSankey();if(typeof graphCenter!=='undefined'&&graphCenter&&typeof renderGraph==='function')renderGraph(graphCenter,true);}
},200);});
(function(){
 // Which tab to open on boot. The URL's `view` param is what a bookmark or a shared link
 // carries, and that still wins here -- but a fresh sign-in (a handle just entered at the gate,
 // or landing after switching accounts) clears it first, in index.html, precisely so this reads
 // back null and falls through to the Controller. Signing into an account is a request to start
 // from the app's home screen, not to resume whatever tab a stale/bookmarked URL still names.
 try{const n=+localStorage.getItem(SHOW_LIMIT_KEY);if(n&&$$('#limitSel option').some(o=>+o.value===n))state.limit=n;}catch(e){console.warn('reading Show count failed',e);}
 var urlView=paramsToState();
 loadRestoreOffer();
 applyStateToStaticControls();
 switchView((urlView&&document.querySelector('main > section[data-sec="'+urlView+'"]'))?urlView:'controller');
})();

 // Boot is done: whatever storage holds now is what this tab has read (see adoptStoredState).
 noteStoredState();
 // Deliberate debug surface, and the last line of initApp().
 //
 // Before this file was wrapped in initApp(), every internal here was an accidental global --
 // several hundred names on window, because that is simply what a top-level <script> does. Scoping
 // them is the right default, but devtools and the regression suite both still need a way in. So
 // rather than leaking everything by accident, these few are exported on purpose: the corpus, the
 // live filter state, and the three entry points worth poking at from a console.
 window.tierTarget=tierTarget;window.TIER_FLOOR=TIER_FLOOR;
 window.computeMatch=computeMatch;window.activeDims=activeDims;window.certify=certify;
 window.provStampOf=provStampOf;
 window.buildGeneratedRec=buildGeneratedRec;
 window.ALL=ALL;
 window.byId=byId;
 window.state=state;
 window.PERSONAL_PROFILE=PERSONAL_PROFILE;
 window.filtered=filtered;
 window.contenderView={windowSortKey:windowSortKey,isShelved:isShelved,isPastWindow:isPastWindow,isOutNow:isOutNow,upcomingContenders:upcomingContenders};
 window.refresh=refresh;
 window.switchView=switchView;
 window.CH=CH;
 window.setRating=setRating;window.clearRating=clearRating;window.SORTS=SORTS;
 window.collSortFn=collSortFn;window.collItemCardHTML=collItemCardHTML;
 // The taste pipeline itself, so the suite can assert on what the derived weights actually
 // are rather than only on the scores that fall out the far end of them.
 window.recomputeTasteScores=recomputeTasteScores;window.recomputeProfileDerived=recomputeProfileDerived;
 window.tasteModel=function(){return TASTE_MODEL;};
 window.cardTagsHTML=cardTagsHTML;window.CARD_TAG_MAX=CARD_TAG_MAX;
 window.genreMatches=genreMatches;
 // The per-card corpus lookups, so the suite can hold their memoized versions to the original
 // full-scan behaviour (see derivedLookups).
 window.isUntried=isUntried;window.inFranchise=inFranchise;window.franchiseOf=franchiseOf;
 window.whyRecommended=whyRecommended;window.crossThread=crossThread;window.wlDone=wlDone;window.wlQueued=wlQueued;window.wlSetBuy=wlSetBuy;window.wlSetDone=wlSetDone;window.wlToggle=wlToggle;window.crossMediumPairings=crossMediumPairings;
}
