'use strict';
// Private, byte-pinned retained observations only. No live server or network.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const {createCloseReviewReader,summarizePromotion}=require('../../../../src/core/close-review-evidence');
const {readResearchCalendar}=require('../../../../src/core/research-calendar-source');
const inputs={
 'learn-missed-seals.json':'7202408e0e2ce746554f714c7eb372fd9cf42af58d420f45f9e04c500ce6331f',
 'auction-log.json':'82f277cb2929c76547446f9159e71337df31e41fdb0066aeb7cb1d408f6233c2',
 'close-review-limit-pools.json':'4ffa1c5a65fc3a37d1fc20f86051cc340e7324827dc71208555773bb3b94ab5c',
 'close-review-2026-11-24.json':'f164c11b6845adeca068c11ff6975da12707bab451836599ba796312c0fac810',
 'close-review-2026-11-26.json':'a2803c877f72efa62bf4ab3018972ebb6fbccfa6bf7ab6f0047678cbe9e3fb29',
 'close-review-2026-12-08.json':'d7752df80919c2019f75fef85aab3c471a05cca0d95a80c7ffa843a3f4517fec',
 'close-review-2026-12-09.json':'3bdff425041ab7ee34698662564f2679125b41c58a4e14400faf2d3215c791ea',
 'close-review-2026-12-10.json':'b56337a58c8b4928887dea4a9301900586c12aca5ecf33a523db00d2f873130e'
};
const root=process.argv[2],iso=x=>x.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
const digest=x=>createHash('sha256').update(x).digest('hex');
const unique=rows=>new Set(rows).size;
const count=(rows,fn)=>rows.filter(fn).length;
const median=xs=>{const sorted=[...xs].sort((a,b)=>a-b),n=sorted.length;
 return n?(sorted[Math.floor(n/2)]+sorted[Math.floor((n-1)/2)])/2:null;};
const bytes={};
for(const [name,hash] of Object.entries(inputs)){
 const raw=fs.readFileSync(path.join(root,name));assert.equal(digest(raw),hash,name);bytes[name]=raw;
}
const learned=JSON.parse(bytes['learn-missed-seals.json']),auction=JSON.parse(bytes['auction-log.json']);
const calendar=readResearchCalendar({asOf:Date.parse(learned.updatedAt)});
assert.equal(calendar.status,'available');
const byDay=Map.groupBy(learned.days,r=>iso(r.day));
const variants=new Map(),days=[];
for(const [day,rows] of byDay){
 for(const r of rows){
  assert.equal(r.discovered+r.missed,r.sealed);
  assert.equal(r.missed,r.missList.length);
  assert.equal(r.missed,unique(r.missList));
  assert(r.missList.every(c=>/^\d{6}$/.test(c)));
 }
 const groups=Map.groupBy(rows,r=>JSON.stringify([r.sealed,r.discovered,r.missed,[...r.missList].sort()]));
 const first=Array.from(groups.values(),g=>g[0]);
 variants.set(day,first);
 const common=first[0].missList.filter(c=>first.every(r=>r.missList.includes(c)));
 days.push({day,open:calendar.tradeDates.includes(day),rows:rows.length,
  distinctBodies:unique(rows.map(r=>JSON.stringify(r))),sharedMisses:common.length,
  versions:Array.from(groups.values(),g=>({copies:g.length,sealed:g[0].sealed,
   discovered:g[0].discovered,missed:g[0].missed}))});
}
const missingDays=calendar.tradeDates.filter(d=>d>='2026-12-01'&&d<='2026-12-12'&&!byDay.has(d));
const listed=day=>variants.get(day)[0].missList;
const weekendOverlap=count(listed('2026-11-29'),c=>listed('2026-12-02').includes(c));
// Same key as server.js auctionLogKey. Every first-day key is already unique.
assert.equal(auction.length,unique(auction.map(r=>r.date+'|'+r.code)));
assert(auction.every(r=>/^\d{6}$/.test(r.code)&&calendar.tradeDates.includes(iso(r.date))));
const auctionDays=Array.from(Map.groupBy(auction,r=>iso(r.date)),([day,rs])=>({
 day,rows:rs.length,strong:count(rs,r=>r.tier!=='sub'),sub:count(rs,r=>r.tier==='sub'),
 signalClocks:count(rs,r=>!!r.auctionSignalEvidence)
}));
const store=JSON.parse(bytes['close-review-limit-pools.json']);
assert.deepEqual(store.rejected,[]);
// Never run the collecting reader. retained() validates original dates,
// pool identities, counts and persisted denials in a private scratch copy.
const reports=new Map(),scratch=fs.mkdtempSync(path.join(os.tmpdir(),'cohort-'));
try{
 const poolFile=path.join(scratch,'pools.json');
 fs.writeFileSync(poolFile,bytes['close-review-limit-pools.json'],{mode:0o600});
 const reader=createCloseReviewReader({poolFile,reportDirectory:scratch,canPersist:()=>false});
 for(const [k,v] of Object.entries(bytes)){
  const day=k.match(/^close-review-(2026-\d\d-\d\d)\.json$/)?.[1];if(!day)continue;
  fs.writeFileSync(path.join(scratch,day+'.json'),v,{mode:0o600});
  const r=reader.retained(day);assert(r&&calendar.tradeDates.includes(day));
  assert.equal(reader.denials(day),null);
  // Older receipts lack poolPair. retained() always flags an invalid pair.
  // Require disjoint complete records even when the summary is absent.
  if(r.poolPair!==undefined)assert.equal(r.poolPair.compatible,true);
  const codes=[...r.sealed.records,...r.broken.records].map(x=>x.symbol);
  assert.equal(unique(codes),codes.length);
  for(const pool of [r.sealed,r.broken]){
   assert.equal(pool.source,'eastmoney');assert.equal(pool.dateMatched,true);
   assert.equal(pool.status,'observed-unverified');assert.equal(pool.tradeDate,day);
   assert.equal(pool.complete,true);assert.equal(pool.partial,false);
   assert.equal(pool.invalidCount,0);assert.equal(pool.fetchedCount,pool.records.length);
   assert.equal(pool.totalCount,pool.records.length);
  }
  reports.set(day,r);
 }
}finally{fs.rmSync(scratch,{recursive:true,force:true});}
const map=pool=>new Map(pool.records.map(r=>[r.symbol,r]));
const closePools=new Map([...reports].map(([day,r])=>[day,r.sealed]));
for(const p of store.pools){
 const saved=closePools.get(p.tradeDate);
 if(saved)assert.deepEqual([...map(saved).keys()].sort(),[...map(p).keys()].sort());
 else closePools.set(p.tradeDate,p);
}
function compareScores(rows){
 // Compare only within a day and within the two observable hit lists.
 // No assumed QS bins. Missing outcomes are outside this comparison.
 const byScore=Array.from(Map.groupBy(rows,r=>r.score),([score,xs])=>({
  score,sealed:count(xs,x=>x.sealed),broken:count(xs,x=>!x.sealed)
 })).sort((a,b)=>b.score-a.score);
 let higherSealed=0,higherBroken=0,tied=0;
 for(const a of byScore)for(const b of byScore){
  const n=a.sealed*b.broken;
  if(a.score>b.score)higherSealed+=n;
  else if(a.score<b.score)higherBroken+=n;
  else tied+=n;
 }
 assert.equal(higherSealed+higherBroken+tied,count(rows,r=>r.sealed)*count(rows,r=>!r.sealed));
 return {byScore,higherSealed,higherBroken,tied,independentPairs:null};
}
const dates=[],december=[],strongRows=[];
for(const [day,r] of reports){
 const sealed=map(r.sealed),broken=map(r.broken),versions=variants.get(day);
 assert.equal(versions.length,1);const v=versions[0],missed=v.missList;
 const classify=c=>sealed.has(c)?'sealed':broken.has(c)?'broken':'unmatched';
 const outcomes=codes=>({total:codes.length,sealed:count(codes,c=>classify(c)==='sealed'),
  broken:count(codes,c=>classify(c)==='broken'),unmatched:count(codes,c=>classify(c)==='unmatched')});
 const ms=missed.filter(c=>sealed.has(c)),obs=ms.map(c=>sealed.get(c));
 const result={day,reportReceivedAt:new Date(r.receivedAt).toISOString(),sourceTimestamp:r.sealed.sourceTimestamp,
  closePools:{sealed:sealed.size,broken:broken.size,pairReceipt:r.poolPair?.basis??null},reported:{sealed:v.sealed,discovered:v.discovered,missed:v.missed},
  matchedMisses:outcomes(missed),firstSealBefore093600:count(obs,x=>x.firstSealTime&&x.firstSealTime<'093600'),
  firstSealTimeUnknown:count(obs,x=>!x.firstSealTime),multipleBoards:count(obs,x=>x.consecutiveLimits>=2),
  medianComparisons:v.diff.filter(x=>['gap','turnover','capYi'].includes(x.cond))};
 if(day.startsWith('2026-11')){
  const a=auction.filter(x=>iso(x.date)===day),strong=a.filter(x=>x.tier!=='sub'),sub=a.filter(x=>x.tier==='sub');
  const observed=strong.filter(x=>sealed.has(x.code)||broken.has(x.code))
   .map(x=>({score:x.score,sealed:sealed.has(x.code),code:x.code}));
  assert(strong.every(x=>Number.isFinite(x.score)));
  strongRows.push(...strong.map(x=>x.code));
  result.auction={strong:outcomes(strong.map(x=>x.code)),sub:outcomes(sub.map(x=>x.code)),
   strongInMissList:count(strong,x=>missed.includes(x.code)),subInMissList:count(sub,x=>missed.includes(x.code)),
   scoreMedianSealed:median(observed.filter(x=>x.sealed).map(x=>x.score)),
   scoreMedianBroken:median(observed.filter(x=>!x.sealed).map(x=>x.score)),
   matchedScoreComparison:compareScores(observed)};
 }else{
  december.push(...missed);
  const next=calendar.tradeDates[calendar.tradeDates.indexOf(day)+1],target=closePools.get(next);
  assert(summarizePromotion(target,r.sealed));
  const byCode=map(target);
  result.nextSession={day:next,eligible:obs.length,alsoSealed:count(obs,x=>byCode.has(x.symbol)),
   promoted:count(obs,x=>byCode.get(x.symbol)?.consecutiveLimits===x.consecutiveLimits+1)};
 }
 dates.push(result);
}
const frequency=Map.groupBy(december,c=>c);
const decemberRecurrence={securityDays:december.length,symbols:frequency.size,
 countsByAppearances:[1,2,3].map(n=>count([...frequency.values()],g=>g.length===n))};
const finalPool=map(closePools.get('2026-12-11'));
const dec11Versions=variants.get('2026-12-11').map(r=>({reported:r.missed,alsoSealed:count(r.missList,c=>finalPool.has(c))}));
console.log(JSON.stringify({scope:'retrospective-reported-discovery-and-missed-limit-pools-only',
 inputs,calendar:calendar.metadata.sha256,updatedAt:learned.updatedAt,rows:learned.days.length,days,
 missingDays,weekendOverlap,auctionDays,dates,decemberRecurrence,dec11Versions,
 matchedDaysStrongRows:strongRows.length,matchedDaysStrongSymbols:unique(strongRows),
 decisionTimeVerified:false,fullMarketCertified:false,statisticalAdvantageVerified:false,netReturn:null},null,2));
