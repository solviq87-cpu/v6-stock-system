// Read the original daily membership and recovery records. Metadata rows have no prices.
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto');
assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(x=>x.split(':')[0].trim()),['lo']);
const repo=path.resolve(process.argv[2]),codeRoot=path.resolve(process.argv[3]||repo),core=codeRoot+'/V6_BO/src/core';
const R='docs/validation/fayo-product-closure-20261202/',O='docs/validation/fayo-data-capability-20261211/real-intake-20261212';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hashes={};
function read(rel,root=repo){const x=fs.readFileSync(path.join(root,rel));hashes[rel]=sha(x);return x.toString();}
const doc=n=>JSON.parse(read(R+n+'.json'));
for(const dep of ['src/core/historical-universe.js','src/core/a-share-price-limit.js','src/core/official-security-observations.js','src/core/kline-source-continuity.js','src/server/exchange-roster.js'])read('V6_BO/'+dep,codeRoot);
const universe=require(core+'/historical-universe'),api=require(core+'/../server/exchange-roster');
const roster=doc('roster-comparison'),ann=doc('suspension-comparison'),rescue=doc('quote-recovery'),scan=doc('prescreen');
const day=roster.day;assert.equal(day,'2026-12-02');assert.equal(ann.day,day);assert.equal(rescue.day,day);
const tsv=read(R+'exchange-members-20261202.tsv').trim().split(/\r?\n/);
assert.equal(tsv.shift(),'证券代码\t板块\t原简称\t上市日期\t已披露退市日\t腾讯样本包含');
const exchanges={'深市主板':'SZSE','创业板':'SZSE','科创板':'SSE','沪市主板':'SSE','北交所':'BSE'};
const listed={},rates={},codes=new Set(),members=[],included=[],missing=[],identities=[];
const stats={firstDay:[],disclosedDelisting:[],stNameCount:0,starST:0};
for(const [index,line] of tsv.entries()){
 const cells=line.split('\t');assert.equal(cells.length,6);
 const [code,board,name,listedOn,outside,original]=cells,delistedOn=outside||null,exchange=exchanges[board];
 assert(/^\d{6}$/.test(code)&&exchange&&listedOn<=day&&(!delistedOn||delistedOn>day)&&!codes.has(code));
 assert(['是','否'].includes(original));
 codes.add(code);rates[board]=(rates[board]||0)+1;
 const row={code,exchange,securityId:'CN:'+exchange+':'+code};
 const id={...row,masterName:name,listedOn,delistedOn};
 listed[code]=[board,name,listedOn,delistedOn];identities.push(id);
 members.push({...row,tradeDate:day});
 if(original==='是')included.push({...row,tradeDate:day});else missing.push(code);
 if(listedOn===day)stats.firstDay.push({code,line:index+2});
 if(delistedOn)stats.disclosedDelisting.push({code,line:index+2,delistedOn});
 if(/^(?:S)?\*?ST/.test(name))stats.stNameCount++;
 if(/^\*ST/.test(name))stats.starST++;
}
assert.equal(codes.size,5581);assert.equal(codes.size,roster.listed);assert.deepEqual(rates,roster.boardCounts);
assert.equal(included.length,roster.matched);assert.equal(included.length,5573);
assert.deepEqual(missing,Object.keys(roster.officialMissingQuotes).sort());
for(const c of missing)assert.deepEqual(listed[c],roster.officialMissingQuotes[c]);
assert.equal(roster.sources.length,22);
const markers=new Set(roster.sources.map(r=>r.label));assert.equal(markers.size,22);
for(const r of roster.sources)assert(/^[a-f0-9]{64}$/.test(r.sha256)&&Date.parse(r.receivedAt)<=roster.listingReceivedAt);
assert.deepEqual(roster.excluded,[['689009','科创板存托凭证']]);
assert.equal(scan.inputSha256,roster.quoteInputSha256);assert.equal(scan.received,included.length);
assert.equal(scan.historyEvaluationRun,false);
assert(roster.lastQuoteReceivedAt<roster.listingReceivedAt&&roster.listingReceivedAt<rescue.startedAt&&rescue.finishedAt<ann.receivedAt&&ann.receivedAt<ann.runtimeReadback.receivedAt);
assert.deepEqual(ann.runtimeSourceHashes,[ann.rawSha256]);
const knownAt=ann.runtimeReadback.receivedAt,iso=n=>new Date(n).toISOString();
assert(knownAt<Date.parse('2026-12-03T09:30:00+08:00'));
const tally=stocks=>{
 const x=universe.describeHistoricalIdentities({date:day,source:'held-members-20261202',stocks,identities,historicalOnly:true},knownAt);
 const ids=new Set(x.rows.map(q=>q.code));
 return {supplied:stocks.length,identified:ids.size,excluded:x.excluded,unresolvedInSupplied:stocks.filter(q=>!ids.has(q.code)).map(q=>q.code)};
};
const base=tally(included),withEight=tally(members);
assert.deepEqual(withEight.unresolvedInSupplied,process.argv[3]?[]:['302132']);
const rosterArg={day,codes,receivedAt:roster.listingReceivedAt,sha256:roster.rosterSha256};
const runtime={source:ann.runtimeReadback.source,day,receivedAt:knownAt,sources:ann.runtimeSourceHashes,rows:ann.rows.map(x=>({code:x.code,from:x.from,to:x.to,expectedResume:x.expectedResumption?.slice(0,10)??null}))};
assert.deepEqual(api.announcementSummary(runtime,rosterArg,knownAt),ann.runtimeReadback);
assert.equal(api.announcementSummary(runtime,rosterArg,knownAt-1),null);
const atOpen=d=>Date.parse(d+'T09:30:00+08:00');
const atClose=d=>Date.parse(d+'T15:00:00+08:00');
const frozenOpen='2026-12-03';
const intervalsAt=d=>ann.rows.filter(x=>x.from.slice(0,10)<=d&&(!x.to||x.to.slice(0,10)>=d)&&(!x.expectedResumption||x.expectedResumption.slice(0,10)>d)).map(x=>x.code).sort();
const adverse=intervalsAt(frozenOpen);
assert(adverse.includes('688121')&&adverse.includes('002717')&&adverse.includes('000877')&&!adverse.includes('000698'));
assert.equal(listed['688121'][3],'2026-12-04');assert.equal(listed['002717'][3],null);
const snapshots=[];
for(const d of [day,'2026-12-03','2026-12-04']){
 const from=d,through=d,cut=atOpen(d),hasPrior=knownAt<=cut;
 // Frozen membership is a research cohort, not asserted venue eligibility at a later date.
 const entries=identities.map(id=>({symbol:id.code,from,through,knownAt:iso(knownAt),source:'research-cohort-frozen-20261202-after-close',eligible:!id.delistedOn||id.delistedOn>d}));
 universe.validateUniverseHistory(entries);
 const aggregate={date:d,priorKnown:hasPrior,inFrozenCohort:0,unavailableAtOpen:0,unavailableAtClose:0,priorDeclaredExit:0,fullPITVerified:0,overlappingReportedSuspensions:hasPrior?intervalsAt(d).length:null};
 for(const x of entries){
  const o=universe.universeObservation([x],x.symbol,d,{at:'open'}),c=universe.universeObservation([x],x.symbol,d,{at:'close'});
  if(o.eligible)aggregate.inFrozenCohort++;
  if(o.verified)aggregate.fullPITVerified++;
  if(o.reason==='NO_POINT_IN_TIME_MEMBERSHIP')aggregate.unavailableAtOpen++;
  if(c.reason==='NO_POINT_IN_TIME_MEMBERSHIP')aggregate.unavailableAtClose++;
  if(!o.eligible&&hasPrior)aggregate.priorDeclaredExit++;
 }
 snapshots.push(aggregate);
}
assert.equal(snapshots[0].unavailableAtOpen,5581);assert.equal(snapshots[0].unavailableAtClose,5581);
assert.equal(snapshots[1].inFrozenCohort,5581);assert.equal(snapshots[2].inFrozenCohort,5580);
assert.equal(snapshots.reduce((a,b)=>a+b.fullPITVerified,0),0);
// Select by exchange before looking at later reports. No assumed 12/03 quotes or factors.
const originalSZ=identities.filter(i=>i.exchange==='SZSE');
const eligiblePrior=originalSZ.map(i=>({symbol:i.code,from:frozenOpen,through:frozenOpen,
 source:'SZSE-20261202-roster-for-next-session-membership-only',knownAt:iso(knownAt),
 eligible:i.listedOn<=day&&(!i.delistedOn||i.delistedOn>frozenOpen)}));
const audit=universe.auditHistoricalRosterCompleteness(eligiblePrior,[frozenOpen],{asOf:frozenOpen});
assert.equal(audit.lateKnownRows,0);assert.equal(audit.dates[0].masterMissing,2905);
assert.equal(audit.dates[0].rosterCount,2905);
assert.equal(universe.historicalUniverseCoverage({universeHistory:eligiblePrior}).status,'unknown');
assert.throws(()=>universe.historicalUniverseCoverage({universeHistory:eligiblePrior,requirePointInTime:true}),/PIT/);
const opened=eligiblePrior.filter(e=>universe.universeObservation(eligiblePrior,e.symbol,frozenOpen,{at:'open'}).eligible)
 .map(e=>e.symbol).sort();
assert.equal(opened.length,2905);
for(const id of ['002717','000877','000698','302132'])assert(opened.includes(id));
const blockedAtOpen=opened.filter(s=>adverse.includes(s));
assert.deepEqual(blockedAtOpen,['000877','002717']);
const misses=['301661','301639'].filter(s=>universe.universeObservation(eligiblePrior,s,frozenOpen,{at:'open'}).reason==='NO_POINT_IN_TIME_MEMBERSHIP');
assert.equal(misses.length,2);
const omitted=eligiblePrior.filter(i=>i.symbol!=='002717');
assert.equal(universe.universeObservation(omitted,'002717',frozenOpen,{at:'open'}).reason,'NO_POINT_IN_TIME_MEMBERSHIP');
const plusOne=eligiblePrior.map(x=>({...x,knownAt:iso(atOpen(frozenOpen)+1)}));
assert.equal(universe.auditHistoricalRosterCompleteness(plusOne,[frozenOpen]).lateKnownRows,2905);
const unavailable=plusOne.filter(x=>universe.universeObservation(plusOne,x.symbol,frozenOpen,{at:'open'}).reason==='NO_POINT_IN_TIME_MEMBERSHIP');
assert.equal(unavailable.length,2905);
const priorSZ={session:frozenOpen,cutoffUTC:iso(atOpen(frozenOpen)),knownUTC:iso(knownAt),
  priorSZSE:originalSZ.length,passedMembership:opened.length,codesSHA256:sha(opened.join('\n')+'\n'),
  haltOverlapRetained:blockedAtOpen,retained302132:true,membershipMissingAfterDropping002717:true,notInFrozen:misses,
  rejectedOneMsLate:unavailable.length,strictPITRejected:true,masterMissing:audit.dates[0].masterMissing,
  costYuan:null,costReason:'membership study only, no transactions',orders:0,
  scope:'Entire SZSE list evaluated by universeObservation. Halt intervals were independently joined to members. Membership does not permit trading.'};
async function fill(rows){
 const supplement=api.createListingSupplement();
 let n=0;
 const out=await supplement(rosterArg,included,async batch=>{
  assert.deepEqual([...batch].sort(),missing);n++;return rows;
 },rescue.startedAt);
 assert.equal(n,1);
 const recovered=out.slice(included.length);
 assert(recovered.every(x=>x.listingSupplement&&x.canTrade===false&&x.canNotify===false&&x.quoteFreshness==='stale'));
 return {added:recovered.length,total:out.length,absent:missing.filter(code=>!recovered.some(x=>x.code===code))};
}
async function main(){
 assert.equal(rescue.added.length,8);assert.deepEqual(rescue.added.map(x=>x.code).sort(),missing);
 const stale=await fill(rescue.added);
 const dup=await fill(rescue.added.concat(rescue.added.filter(x=>x.code==='002717')));
 assert.equal(stale.added,8);assert.deepEqual(dup.absent,['002717']);
 const staleZeros=rescue.added.filter(x=>x.volume===0&&x.amount===0).map(x=>x.code).sort();
 assert.deepEqual(staleZeros,ann.runtimeReadback.codes);
 const q=api.quoteCounts(rosterArg,rescue.added,rescue.finishedAt);
 assert.equal(q.totals.dated,8);
 assert.equal(rescue.before.absent-rescue.after.absent,8);
 assert.equal(rescue.after.changeUnknown-rescue.before.changeUnknown,7);
 const official=require(core+'/official-security-observations');
 const scanAt=JSON.parse(read(O+'/consumer.json')).asOf;
 const fresh=official.readOfficialObservations({directory:path.join(repo,O),asOf:scanAt});
 assert(fresh.visible);
 const comparison=[];
 for(const label of ['SZSE','BSE','SSE']){
  const oldSet=new Set(identities.filter(r=>r.exchange===label).map(x=>x.code));
  const scope=label==='SSE'?fresh.shanghai.rows.filter(r=>r.shareClass==='ordinaryA'):fresh.bundle.rows.filter(r=>r.exchange===label&&r.reportedStatus==='listed');
  const observed=new Set(scope.map(x=>x.symbol));assert.equal(scope.length,observed.size);
  const min=[...oldSet].filter(c=>!observed.has(c)).sort(),plus=[...observed].filter(c=>!oldSet.has(c)).sort();
  const laterKnownAt=label==='SSE'?fresh.shanghai.knownAt:fresh.bundle.knownAt;
  comparison.push({label,frozen:oldSet.size,later:observed.size,laterKnownUTC:iso(laterKnownAt),noLongerSeen:min,firstSeenLater:plus});
 }
 const sse=comparison.find(r=>r.label==='SSE');assert(sse.noLongerSeen.includes('688121'));
 console.log(JSON.stringify({hashes,sourceInventory:roster.sources.length,boardCounts:rates,stats,
 membershipListSHA256:sha(JSON.stringify(Object.entries(listed).sort(([a],[b])=>a.localeCompare(b)))),
 previousManifestSHA256:roster.rosterSha256,rawSourceBytesAvailable:false,
 timesUTC:{quotesDone:iso(roster.lastQuoteReceivedAt),roster:iso(roster.listingReceivedAt),recovery:iso(rescue.finishedAt),suspension:iso(ann.receivedAt),sameHashRuntime:iso(knownAt)},
 identities:{base,withEight},recovered:{stale,duplicateControl:dup,elapsedMs:rescue.finishedAt-rescue.startedAt,staleZeros,allStale:true,heldReadback:rescue.after,positiveVolume:rescue.added.filter(r=>r.volume>0).map(r=>r.code)},
 originalPrescreen:{sameQuoteInput:true,eligibleScope:scan.after.eligibleScope,prescreened:scan.after.prescreened,historyEvaluationRun:scan.historyEvaluationRun},
 priorSZ,cutoff:{originalDay:ann.runtimeReadback.codes,visibleAtMinus1ms:false,priorDayForDec03:adverse,frozenMembership:snapshots},
 laterArchives:comparison,scope:'Source identifiers, dated membership and quote-presence flags only for the initial 5573. No invented prices. Only the original eight public supplemental prices were replayed. The next two days are prior-day cohort controls, not reconstructed complete daily universes. Later Shanghai names are a search list, not admission records. Neither membership nor security-master verification grants access to trading or notifications.'},null,2));
}
main();
