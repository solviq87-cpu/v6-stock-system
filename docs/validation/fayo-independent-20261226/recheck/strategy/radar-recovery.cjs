'use strict';
// Recover original redacted first-confirmation receipts and independently check their price-only paths.
// Does not reconstruct journals or write production anchors.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process');
const O=__dirname,repo=path.resolve(process.argv[2]),B=path.resolve(process.argv[3]),C=require('./radar-clock.json'),pin='3e29ad446a3b3f053d8090ed46a85015617723fe';
const req=require('node:module').createRequire(path.join(repo,'V6_BO/server.js'));
const {fetchPublicStockHistory}=req('./src/core/public-stock-history'),{reviewOriginalPriceWindow}=req('./src/core/daily-pick-review');
const git=(...args)=>cp.execFileSync('git',['-C',repo,...args],{maxBuffer:5000000});
const rev=(...args)=>git('rev-parse',...args).toString().trim();
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),digest=b=>sha(JSON.stringify(b));
const refs={'closing-window':'41d5e405c23310eb356827a950dabc247598d7a6','radar-daily-roots':'0a3ee79f23b477359366f232197ecfd2fa08a08b','frozen-stage-route':'6c1d7399ec03d269a812cc0ba1f3be6eb7d4aed1','pick-journal':'1dff91bfdd186863389c0fe1a6f0c6cf1f845ec9'};
const files={},trade='2026-12-22',dates=['2026-12-23','2026-12-24','2026-12-25'],open=Date.parse(dates[0]+'T09:15:00+08:00');
for(const [k,h]of Object.entries(refs)){
 const f='docs/validation/fayo-1149-'+k+'.json',raw=git('show',h+':'+f),blob=rev(h+':'+f),job=C.jobs[h];
 assert.ok(raw.equals(git('show',pin+':'+f)));
 assert.ok(C.runs[h].some(r=>r.id===job.run_id));assert.ok(job.shaMatches>0&&Date.parse(job.fullCommitLine)<open);
 files[k]={path:f,commit:h,blob,sha256:sha(raw),bytes:raw.length,githubLogUpperBound:job.fullCommitLine,data:JSON.parse(raw)};
}
const dayData=files['closing-window'].data.updated,radar=files['radar-daily-roots'].data,stage=files['frozen-stage-route'].data,journal=files['pick-journal'].data;
const rows=dayData.publicRadar,pend=radar.views[0].pending;
assert.equal(journal.centralFreezes,5);assert.equal(journal.centralStatus,'coverage-incomplete');
assert.equal(dayData.live,true);assert.equal(dayData.session[0],trade);
assert.equal(rows.length,694);assert.equal(rows.length,journal.retained['signal-evidence']);assert.equal(rows.length,radar.records);
assert.equal(new Set(rows.map(r=>r.sha256)).size,rows.length);
assert.equal(radar.views[1].pending.rootSignalId,pend.rootSignalId);
assert.equal(journal.producers[stage.freezeHash].producer,'candidate-pool');
assert.ok(dayData.scans.some(v=>v.snapshotVersion===stage.selection.snapshotVersion));
assert.ok(stage.views.every(v=>v.rows.some(t=>t.code==='000837'&&t.stage==='published')&&v.rows.some(t=>t.code==='600884'&&t.stage==='not-prescreened')));
const expected=q=>q.revision===1&&q.kind==='observed'&&q.confirmedQuote?.source==='tencent'&&q.firstQuoteAt===q.confirmedQuote.quoteAt&&q.lastConfirmedAt>=q.firstQuoteAt&&q.lastConfirmedAt-q.firstQuoteAt<=15000;
const codes=[...new Set(rows.map(q=>q.code))].sort();
assert.equal(codes.length,radar.publicRoots);assert.deepEqual(rows.filter(expected).map(q=>q.code).sort(),radar.anchors);
const evidence=[],rejected=[],data=[],controls=[];
const gitSource=(doc,k)=>git('show',refs[doc]+':V6_BO/'+k).toString();
const server=gitSource('closing-window','server.js'),route=gitSource('closing-window','src/server/opportunity-radar.js');
assert.ok(server.includes('conditionEvidence:[],strategyVersion:productionSignalVersion()')&&server.includes('observe({observations,quotes:rows,publicOnly:true,baseCodes,newsReview:reviewRecommendationNews,now,'));
assert.ok(route.includes("old?.rootSignalId||source.signalId||hash(['original-candidate',code,first,source.strategyVersion,source.conditionEvidence])"));
assert.ok(route.includes("confirmedQuote:kind==='observed'?{quoteAt:use.quoteAt,price:quote?.price,source:use.quoteSource}"));
for(const code of codes){
 const timeline=rows.filter(x=>x.code===code);
 assert.deepEqual(timeline.map(x=>x.revision),Array.from({length:timeline.length},(_,i)=>i+1));
 assert.ok(timeline.every((t,i)=>!i||t.recordedAt>=timeline[i-1].recordedAt));
 const r=timeline[0],last=timeline.at(-1);
 if(!expected(r)){
  assert.equal(r.kind,'waiting');assert.equal(r.confirmedQuote,null);
  rejected.push({code,revisionCount:timeline.length,first:r.kind,laterObserved:timeline.some(x=>x.kind==='observed'),firstDigest:r.sha256});continue;
 }
 assert.deepEqual(r.ruleIds,['radar/limit-observation']);assert.ok(r.confirmedQuote.price>0&&r.lastConfirmedAt<=r.recordedAt&&r.recordedAt<=dayData.end);
 // Apply the declared deterministic rule once with same-run version. This is a control,
 // never evidence that an unpublished identifier was observed.
 const controlId=digest(['original-candidate',code,r.lastConfirmedAt,stage.selection.strategyVersion,[]]);
 const direct=code===pend.code;
 if(direct){
  assert.equal(controlId,pend.rootSignalId);
  assert.equal(r.confirmedQuote.price,pend.price);assert.equal(r.firstQuoteAt,pend.quoteAt);assert.equal(r.lastConfirmedAt,pend.discoveredAt);
  assert.ok(pend.quoteAt<=pend.receivedAt&&pend.receivedAt<=pend.discoveredAt);
 }
 const item={kind:'first-confirmed-public',code,firstDigest:r.sha256,rule:r.ruleIds[0],revisionCount:timeline.length,firstIndex:rows.indexOf(r),finalStatus:last.kind,price:r.confirmedQuote.price,quoteAt:r.firstQuoteAt,source:r.confirmedQuote.source,observedAt:r.lastConfirmedAt,lagMs:r.lastConfirmedAt-r.firstQuoteAt,recordedAt:r.recordedAt,
  versionKnownForThisIndividual:direct?'consistent-with-retained-anchor':'same-process-only',
  receivedAt:direct?pend.receivedAt:null,rootId:direct?pend.rootSignalId:null,deterministicControlMatches:direct?true:null,modelScore:r.score};
 evidence.push(item);controls.push([code,controlId]);
}
assert.equal(rejected.length,10);assert.equal(evidence.length,7);
assert.ok(rejected.some(r=>r.code==='000837'&&r.laterObserved));
const s=stage.selection;
assert.ok(s.quoteAt<=s.receivedAt&&s.receivedAt<=s.evaluatedAt&&s.evaluatedAt<stage.recordedAt&&s.score>=s.threshold);
assert.equal(s.canTrade,false);assert.equal(s.canNotify,false);
evidence.push({kind:'independent-candidate',code:'000837',signalId:s.signalId,source:s.quoteSource,price:s.price,quoteAt:s.quoteAt,receivedAt:s.receivedAt,evaluatedAt:s.evaluatedAt,recordedAt:stage.recordedAt,quoteToEvaluationMs:s.evaluatedAt-s.quoteAt,score:s.score,threshold:s.threshold,scanVersion:s.snapshotVersion,ruleFingerprint:s.ruleFingerprint,freeze:stage.freezeHash});
const venue=JSON.parse(fs.readFileSync(path.join(B,'private/venue.json'))),samesrc=JSON.parse(fs.readFileSync(path.join(B,'out/raw/362a0802/daily.json')));
const cross=new Map();
for(const f of ['sohuProbe.json',...'12345'.split('').map(s=>'sohu'+s+'.json')]){
 const file=path.join(B,'web',f),b=fs.readFileSync(file);assert.equal(sha(b),JSON.parse(fs.readFileSync(file+'.json')).sha256);
 for(const q of JSON.parse(new TextDecoder('gb18030').decode(b)))cross.set(q.code.slice(3),new Map(q.hq.map(v=>[v[0],[v[1],v[6],v[5],v[2]].map(Number)])));
}
(async()=>{
 let ohlc2=0,ohlc3=0;const receipts=[];
 for(const row of evidence){
  const symbol=row.code,file=path.join(B,'web','daily-'+symbol+'.raw'),raw=fs.readFileSync(file),m=JSON.parse(fs.readFileSync(file+'.json'));
  assert.equal(sha(raw),m.sha256);assert.equal(m.status,200);assert.equal(m.size,raw.length);
  const at=Date.parse(m.receivedAt);
  const source=await fetchPublicStockHistory({symbol,historyDays:180,provider:'tencent'},{now:at,requestJson:async url=>{
   const x=new URL(url),y=new URL(m.url);assert.equal(x.origin+x.pathname,y.origin+y.pathname);assert.deepEqual([...x.searchParams],[...y.searchParams]);return {status:m.status,raw};
  }});
  assert.equal(source.status,'observed-unverified');assert.equal(source.rawHash,m.sha256);assert.equal(source.provider,row.source);assert.equal(source.priceBasis,'unadjusted');assert.ok(!source.canNotify&&!source.canTrade);
  const bars=source.stock.bars.filter(q=>q.date>=trade);
  assert.deepEqual(bars.map(q=>q.date),[trade,...dates]);
  assert.ok(bars[0].low<=row.price&&row.price<=bars[0].high);
  for(const b of bars){
   const fields=['open','high','low','close'];assert.deepEqual(fields.map(k=>b[k]),cross.get(symbol).get(b.date));ohlc2++;
   const venueRows=venue.securities[symbol]?.rows;
   if(venueRows){const v=venueRows.find(r=>r.date===b.date);assert.deepEqual(fields.map(k=>b[k]),fields.map(k=>v[k]));ohlc3++}
  }
  receipts.push({code:symbol,recordedAt:m.receivedAt,sourceHash:m.sha256,bytes:m.size,sameProvider:true,sameBasis:true,withinRange:true});
  const ev={kind:'analysis',recordedAt:at,data:{symbol,provider:'tencent',priceBasis:'unadjusted',currency:'CNY',asOf:at,observationHash:digest(bars),bars,provenance:{rawHash:m.sha256,receivedAt:at,requestUrl:m.url}}};ev.hash=digest(ev);
  const p={code:symbol,price:row.price,source:'tencent',priceBasis:'unadjusted'};
  const paths=[];
  for(const h of [1,3,5]){
   if(h===5){paths.push({h,status:'unmatured',due:'2026-12-29',rawChangePct:null});continue}
   const t=dates[h-1],b=bars[h],run=(at,p1=p)=>reviewOriginalPriceWindow(p1,dates,h,[ev],at,true);
   const before=run(at-1),asOf=run(at),early=run(Date.parse(t+'T15:10:00+08:00')),wrong=run(at,{...p,source:'other'});
   for(const result of [before,early,wrong])assert.equal(result.status,'missing-bar');
   const cents=q=>Math.round(q*100),expected=100*(cents(b.close)-cents(row.price))/cents(row.price);
   assert.equal(asOf.status,'corporate-action-unknown');assert.equal(asOf.changePct,null);assert.equal(asOf.netReturn,null);
   assert.ok(Math.abs(expected-asOf.rawChangePct)<1e-8);
   const alt=samesrc.anchors.find(q=>q.symbol===symbol&&q.horizon===h);
   if(alt)assert.equal(alt.rawChangePct,+expected.toFixed(6));
   paths.push({h,target:t,status:asOf.status,rawChangePct:+expected.toFixed(6),changePct:null,netReturn:null,before:before.status,atTarget:early.status,sourceMismatch:wrong.status,checkedAgain:!!alt});
  }
  data.push({...row,paths});
 }
 assert.equal(ohlc2,32);assert.equal(ohlc3,12);
 const summary=[1,3].map(h=>{const q=data.slice(0,7).map(r=>r.paths.find(v=>v.h===h).rawChangePct);
  return {h,positive:q.filter(x=>x>0).length,negative:q.filter(x=>x<0).length,flat:q.filter(x=>x===0).length,meanRawPctRounded:+(q.reduce((a,b)=>a+b,0)/q.length).toFixed(6)}});
 const result={pin,sourceFiles:Object.fromEntries(Object.entries(files).map(([k,{data,...v}])=>[k,v])),rows:rows.length,rootCodes:codes.length,firstConfirmations:7,missingAnchors:10,retainedRootIDs:1,firstIDsControlDigest:digest(controls),
   originals:refs['closing-window'],riskClassification:'Historical only. The six named initial confirmations have quote price and original observation times but no retained root ID, receipt timestamp or complete individual journal. No later confirmation repairs a waiting root. Independent 000837 indication scored at a different time is not a radar confirmation or central admission. Actual late unadjusted targets, no execution, adjustment or cash dividend inference.',
   marketValidation:{ohlc2,ohlc3},receipts,rejected,records:data,summary,formalSignals:0,externalNotifications:0};
 fs.writeFileSync(path.join(O,'radar-recovery.json'),JSON.stringify(result,null,2)+'\n');
 console.log({summary,ohlc2,ohlc3,timings:data.map(r=>[r.code,r.lagMs||r.quoteToEvaluationMs,r.paths.slice(0,2).map(q=>q.rawChangePct)])});
})().catch(e=>{console.error(e);process.exitCode=1});
