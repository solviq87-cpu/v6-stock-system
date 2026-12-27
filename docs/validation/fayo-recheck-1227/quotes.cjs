'use strict';
// Common clock and age sweeps are controls. None overwrites the actual completion times.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
// Linux isolated replay only. No host or external network interfaces.
assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(l=>l.split(':')[0].trim()),['lo']);
const root=path.join(process.env.HEAD_PATH,'V6_BO'),code='600519',files={};
const hash=b=>createHash('sha256').update(b).digest('hex');
const file=rel=>{const p=path.join(root,rel);files[rel]=hash(fs.readFileSync(p));return p;};
const read=name=>JSON.parse(fs.readFileSync(file('integration/'+name+'.json')));
const publicMarket=require(file('src/core/public-market.js'));
const parallel=require(file('src/core/parallel-market.js'));
const obs=require(file('src/core/quote-observation-view.js'));
const wire=read('free-urllib-probe-20261106bg');
assert.equal(wire.code,code);assert.equal(wire.probeOnly,true);assert.equal(wire.paidServicesUsed,false);
const local=t=>new Date(t+28800000).toISOString().replace('Z','+08:00');
const archive={};
for(const r of wire.results){
 const id=r.id;assert.equal(r.httpStatus,200);
 const encoding=id==='tencent'?'gbk':'utf-8';
 const bytes=encoding==='gbk'?Buffer.from(process.env.ARCHIVED_TX_GBK,'base64'):Buffer.from(r.body);
 assert.equal(bytes.length,r.bytes);assert.equal(publicMarket.decodeQuote(id,bytes),r.body);
 const q=publicMarket.parse(id,r.body,code);
 assert.equal(q.code,code);assert.equal(q.exchange,'SH');assert.equal(q.currency,'CNY');assert.equal(q.adjustment,'unadjusted');
 assert.equal(q.volume,4284800);assert.equal(q.volumeUnit,'share');
 archive[id]={r,bytes,q,encoding};
}
const ids=Object.keys(archive);assert.deepEqual(ids,['tencent','eastmoney']);
const {tencent:tx,eastmoney:em}=archive;
const fields=tx.r.body.split('"')[1].split('~'),east=JSON.parse(em.r.body).data;
assert.equal(publicMarket.timestamp(fields[30]),tx.q.timestamp);assert.equal(east.f86*1000,em.q.timestamp);
assert.equal(+fields[6],east.f47);assert.equal(+fields[36],east.f47);assert.equal(+fields[6]*100,tx.q.volume);
const daily=read('optional-live-result').sources.find(s=>s.provider==='efinance').data.bars.at(-1);
assert.equal(daily['股票代码'],code);assert.equal(daily['日期'],'2026-11-06');assert.equal(daily['成交量'],+fields[6]);
assert.equal(daily['收盘'],tx.q.price);assert.equal(daily['收盘'],em.q.price);
assert.equal(daily['收盘']-daily['涨跌额'],tx.q.previousClose);assert.equal(tx.q.previousClose,em.q.previousClose);
for(const [idx,k] of [[5,'开盘'],[33,'最高'],[34,'最低'],[38,'换手率']])assert.equal(+fields[idx],daily[k]);
const nominal=+fields[37]*10000,exact=Number(fields[35].split('/')[2]);
assert.equal(exact,daily['成交额']);assert.equal(exact,+fields[57].replace('.',''));
assert(publicMarket.sameTencentCloseAmount(code,nominal,exact));
assert.equal(publicMarket.sameTencentCloseAmount(code,nominal,nominal+5000),false);
assert.equal(publicMarket.sameTencentCloseAmount(code,nominal,nominal-5000),true);
const localProbe=async(providers,time)=>{
 let lookups=0;
 const fetchImpl=async url=>{
  const id=ids.find(p=>url===publicMarket.address(p,code));assert(providers.includes(id));lookups++;
  return new Response(archive[id].bytes,{status:200,headers:{'Content-Length':String(archive[id].r.bytes)}});
 };
 const p=publicMarket.createPublicMarket({code,clock:()=>time,providers,fetchImpl});
 const run=await p.sync();assert.equal(lookups,providers.length);
 assert.equal(run.canTrade,false);assert.equal(run.verifiedLive,false);
 return {at:local(time),sources:run.sources.map(s=>({id:s.id,status:s.status,failed:s.failureKind??null,quoteMatched:s.lastQuote?
   JSON.stringify(s.lastQuote)===JSON.stringify(archive[s.id].q):null})),active:run.analysis.length,
   canTrade:run.canTrade,verifiedLive:run.verifiedLive};
};
async function archivedBatch(){
 // Unchanged functions from em.js. Supply only byte lookup and an isolated display clock.
 const text=fs.readFileSync(file('em.js'),'utf8'),segments={};
 const pick=(name,prefix='function ')=>{
  const offset=text.indexOf(prefix+name+'(');assert(offset>=0);
  const stop=text.indexOf('\n}',offset)+2;assert(stop>offset);
  const src=text.slice(offset,stop);
  segments[name]={firstLine:text.slice(0,offset).split('\n').length,sha256:hash(src)};return src;
 };
 const refs=['observedFlowNumber','batchQuoteAtPublication','txMarket'];
 const source=refs.map(name=>pick(name)).concat([pick('fetchBatchSnapshotTx','async function '),'fetchBatchSnapshotTx']).join('\n');
 class Frozen extends Date{static now(){return tx.r.completedAt;}}
 let lookups=0;
 const sandbox={Date:Frozen,TextDecoder,require(k){assert.equal(k,'./src/core/public-market');return publicMarket;},
   requestQuoteBytes:async url=>{assert.equal(url,publicMarket.address('tencent',code));lookups++;return {bytes:tx.bytes,receivedAt:tx.r.completedAt};}};
 const fetchBatch=vm.runInNewContext(source,sandbox,{timeout:2000});
 const [row]=await fetchBatch([code]);assert.equal(lookups,1);assert.equal(row.code,code);
 assert.equal(row.mainInflow,null);assert.equal(row.mainPct,null);assert.equal(row.amount,nominal);
 assert.equal(row.quoteFreshness,'stale');assert.equal(row.canTrade,false);assert.equal(row.canNotify,false);
 const normalized=obs.quoteMeasureFields(row),base=obs.baseQuoteEligibility(row,tx.r.completedAt),instant=obs.quoteUseEligibility(row,tx.r.completedAt);
 assert.equal(normalized.volumeShares,tx.q.volume);assert.equal(base.screeningEligible,false);
 assert.equal(instant.canTrade,false);assert.equal(instant.canNotify,false);
 const reference=read('reference-mainchain-live'),old=reference.rows[0];
 assert.equal(old.code,row.code);assert.equal(old.quoteAt,row.quoteAt);
 for(const field of ['price','pct','volume','amount','open','high','low','turnover','preClose'])assert.equal(old[field],row[field]);
 return {segments,scope:'direct single-code batch parser only',oldArchive:{receivedAt:local(old.receivedAt),capturedAt:local(reference.receivedAt),
   sourceAt:local(old.quoteAt),ageMs:old.receivedAt-old.quoteAt,status:old.quoteFreshness,
   mainInflow:old.mainInflow,mainPct:old.mainPct,unprovenPlaceholders:true},
   candidateUsingUrllibRecord:{receivedAt:local(row.receivedAt),sourceAt:local(row.quoteAt),status:row.quoteFreshness,
    mainInflow:row.mainInflow,mainPct:row.mainPct,volume:row.volume,volumeUnit:row.volumeUnit,volumeShares:normalized.volumeShares,
    baseReason:base.missingReason,baseThreshold:base.maxAgeMs,baseAllowed:base.screeningEligible,
    instantReason:instant.missingReason,canTrade:instant.canTrade,canNotify:instant.canNotify}};
}
(async()=>{
 const replay=[],ageControls=[];
 for(const id of ids){
  const {r,q,bytes,encoding}=archive[id],single=await localProbe([id],r.completedAt);
  assert.equal(single.sources[0].status,'stale-or-invalid');assert.equal(single.sources[0].quoteMatched,true);
  assert.equal(single.active,0);replay.push({id,encoding,textRoundTripBytes:bytes.length,reencodedSha256:hash(bytes),
    timestamp:local(q.timestamp),lagAtProbeCompletionMs:r.completedAt-q.timestamp,completionReadback:single});
  const tests=[];
  for(const ageMs of [-1,0,4999,5000,10000,14999,15000,15001,600000,600001]){
    const x=await localProbe([id],q.timestamp+ageMs),status=x.sources[0].status;
    assert.equal(status,ageMs===-1?'unavailable':ageMs<=15000?'ok':'stale-or-invalid');
    tests.push({ageMs,status,failed:x.sources[0].failed,canTrade:x.canTrade,verifiedLive:x.verifiedLive});
  }
  ageControls.push({id,syntheticReceiptsOnly:tests});
 }
 const atLaterReceiptOnly=await localProbe(ids,em.r.completedAt);
 assert.equal(atLaterReceiptOnly.active,0);assert(atLaterReceiptOnly.sources.every(s=>s.status==='stale-or-invalid'&&s.quoteMatched));
 const prior=[];
 for(const name of ['public-live-result','free-probe-live-20261106bg','free-quotes-probe-20261106bg']){
  const d=read(name),txdata=d.sources.find(s=>s.id==='tencent'),t=txdata?.lastQuote?.timestamp;
  const entry={name,reportAt:local(d.generatedAt),status:d.sources.map(s=>[s.id,s.status]),txSourceAt:t?local(t):null,
    ageAtGenerationMs:t?d.generatedAt-t:null,canTrade:d.canTrade,verifiedLive:d.verifiedLive};
  if(t){
   for(const field of ['price','previousClose','volume','volumeUnit','adjustment','currency','code'])assert.equal(txdata.lastQuote[field],tx.q[field]);
   assert.equal(txdata.status,'stale-or-invalid');
  }
  if(name==='public-live-result'){
    assert.equal(entry.ageAtGenerationMs,15297);
    entry.reportTtlMs=d.validUntil-d.generatedAt;
    entry.nativeReader=[-1,0,15000,15001].map(lag=>{
     const rr=parallel.readParallelMarket(file('integration/'+name+'.json'),d.generatedAt+lag);
     assert.equal((rr.analysis||[]).length,0);
     const valid=lag>=0&&lag<=15000;
     assert.equal(rr.status,valid?'observed-unverified':'invalid-or-stale');
     assert.equal(Array.isArray(rr.sources),valid);
     assert.equal(rr.canTrade,false);
     assert.equal(rr.verifiedLive,false);
     if(valid)assert.ok(rr.sources.length===3&&rr.sources.every(s=>s.status==='unavailable'));
     return {msAfterReport:lag,status:rr.status,accepted:valid?rr.sources.filter(s=>s.status==='ok').length:null};
    });
  }
  prior.push(entry);
 }
 const batch=await archivedBatch();
 const pair={code,price:tx.q.price,previousClose:tx.q.previousClose,convertedShares:tx.q.volume,
  providerLots:+fields[6],quoteAtSeparationMs:tx.q.timestamp-em.q.timestamp,completionSeparationMs:em.r.completedAt-tx.r.completedAt,
  commonReadControl:atLaterReceiptOnly,amounts:{f35NumericSuffix:exact,f57ScaledNumerically:+fields[57].replace('.',''),
   f37ScaledCNY:nominal,efinanceReported:daily['成交额'],roundingResidual:nominal-exact,roundedAmountMatched:true}};
 assert.equal(pair.quoteAtSeparationMs,199000);assert.equal(pair.completionSeparationMs,3070);
 console.log(JSON.stringify({archiveBase:'14f8c342c683ac91c04c73a39988521ff708d72e',node:process.version,files,
  purpose:'offline historical replay. Prior reports are separate, not the same acquisition.',prior,replay,pair,batch,ageControls},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
