'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {inspectDailyHistory}=require('../src/core/history-session-inventory');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const {archiveHistoryReceipt,readHistoryWindow,verifyHistoryReceipt,eventWindow,consumeHistory}=require('../src/core/history-receipt-projection');
const {appendBatch}=require('../src/core/news-evidence-journal');
const now=Date.parse('2026-12-11T18:00:00+08:00'),knownAt='2026-11-30T08:00:00+08:00';
const symbol='600000',from='2026-11-30',to='2026-12-04',provider='eastmoney';
const row=(date,close=10)=>({date,open:10,high:11,low:10,close,volume:100,amount:1020,noLimit:false,preClose:10});
const master=(from,to,extra={})=>({symbol,knownAt,from,through:to,eligible:true,source:'archive',sector:'银行',
 securityMaster:{source:'exchange',name:'名称甲',concepts:['金融'],board:'main',listedOn:'2000-01-01',delistedOn:null,
  availableAt:knownAt,knownAt,isST:false,suspended:false,priceBasis:'unadjusted',limitPct:10,actionIds:[],
  corporateActionStatus:'none',feeVersion:'v1',dataVersion:'v1',evidenceHash:'a'.repeat(64),...extra}});
const scope={symbol,from,to,provider,asOf:now,availableAt:now,priceBasis:'unadjusted',volumeUnit:'shares',amountUnit:'CNY'};
const temp=t=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'dat-history-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;};
const bytes=x=>Buffer.from(JSON.stringify(x));
async function receipt(tick,dates=[from,to],close=10){
 const raw=bytes({rc:0,data:{market:1,code:symbol,klines:dates.map(d=>[d,10,close,11,10,1,1020,0,0,0,0].join(','))}});
 return bytes(await fetchPublicStockHistory({provider,symbol},{now:()=>tick,requestJson:async()=>({raw})}));
}
test('mid-series hole, rename, ST, suspension and no inferred streak across a hole',()=>{
 const universeHistory=[master(from,'2026-12-01',{isST:true}),master('2026-12-02','2026-12-02',{suspended:true}),
  master('2026-12-03',to,{name:'名称乙'})];
 const bars=[row(from,11),row('2026-12-01',11),row(to)];
 const a=inspectDailyHistory({...scope,bars,universeHistory});
 assert.deepEqual(a.missing,['2026-12-03']);assert.equal(a.maxObserved,to);
 assert.equal(a.continuousThrough,'2026-12-02');assert.equal(a.weeks.length,0);
 assert.equal(a.sessions[1].limits.observedStreak,2);assert.equal(a.sessions[0].master.selectionEligible,false);
 assert.equal(a.sessions.at(-1).limits.broken,true);assert.equal(a.sessions.at(-1).master.name,'名称乙');
 bars.splice(2,0,row('2026-12-03'));
 const b=inspectDailyHistory({...scope,bars,universeHistory});
 assert.equal(b.weeks[0].volume,400);assert.equal(b.weeks[0].amount,4080);assert.notEqual(a.generation,b.generation);
 assert.throws(()=>inspectDailyHistory({...scope,bars:[row('2026-12-02')],universeHistory}),/冲突/);
});
test('late or absent membership never creates a backfill task, verified listing gaps do',()=>{
 const late=master(from,to,{availableAt:'2026-12-10T08:00:00+08:00'});
 for(const universeHistory of [[],[late]]){
  const r=inspectDailyHistory({...scope,universeHistory});
  assert.equal(r.unknown.length,5);assert.deepEqual(r.missing,[]);assert.equal(r.continuousThrough,null);
 }
 const delisted={...master(from,to,{delistedOn:'2026-12-01'}),eligible:false};
 assert.deepEqual(inspectDailyHistory({...scope,universeHistory:[delisted]}).missing,[from]);
 assert.equal(inspectDailyHistory({...scope,universeHistory:[master(from,to)]}).missing.length,5);
});
test('calendar, basis, volume, optional amount and evidence gate',()=>{
 for(const patch of [{symbol:'920001'},{priceBasis:'qfq'},{volumeUnit:'lots'},{provider:'shfe'},
  ...[{date:'2026-12-05'},{volume:0},{amount:1},{period:'5m'},{priceBasis:'hfq'},{code:'000001'},{knownAt:now+1},
      {conflict:true},{receivedAt:Date.parse(from)},{closed:false}].map(update=>({bars:[{...row(from),...update}]}))])
  assert.throws(()=>inspectDailyHistory({...scope,to:'2026-12-05',...patch}));
 for(const priceBasis of ['qfq','hfq']){
  const result=inspectDailyHistory({...scope,priceBasis,adjustmentVersion:'v1',bars:[row(from)]});
  assert.equal(result.sessions[0].limits,null);
 }
});
test('pinned original Sina bytes, real calendar, partial edges, missing amounts and research consumer',async t=>{
 t.mock.method(Date,'now',()=>now);
 const root=temp(t),file=path.resolve(__dirname,'../../docs/validation/fayo-strategy-comparison-20261128/source-receipt.json');
 const original=fs.readFileSync(file);
 const a=await archiveHistoryReceipt({root,bytes:original});
 assert.equal(a.changedDates.length,120);
 assert.equal((await archiveHistoryReceipt({root,bytes:original})).reused,true);
 const r=consumeHistory({root,symbol,provider:'sina',from:'2026-06-04',to:'2026-11-27',asOf:now,minuteRoot:temp(t)});
 assert.equal(r.history.weeks.length,25);assert.equal(r.history.months.length,4);
 assert.equal(r.history.missingAmount.length,120);assert.equal(r.history.unknown.length,120);
 assert.equal(r.history.months[0].amount,null);assert.equal(r.history.lineage[0].archiveHash,a.archiveHash);
 assert.deepEqual(r.timeframes.frames.map(x=>x.status),['unknown','closed','closed','closed']);
 assert.equal(r.minutes[0].status,'missing-session');
 const changed=JSON.parse(original);changed.stock.symbol='600001';
 await assert.rejects(verifyHistoryReceipt(bytes(changed)));
});
test('revisions, event cutoff, corrupt original and chain damage',async t=>{
 let tick=now;t.mock.method(Date,'now',()=>tick);
 const root=temp(t),newsRoot=temp(t),initial=await receipt(now-5000);
 const a=await archiveHistoryReceipt({root,bytes:initial});
 const query={root,symbol,provider,from,to,asOf:now};
 assert.equal(readHistoryWindow({...query,asOf:now-1}).maxObserved,null);
 const original=readHistoryWindow(query);
 const news={schemaVersion:1,source:'source',eventId:'event-1',sourceRevisionId:'edition-1',kind:'original',supersedes:null,
  url:'https://example.test/original',title:'传言',body:'正文',securities:[symbol],publishedAt:Date.parse(from),receivedAt:now,revisedAt:null};
 appendBatch(newsRoot,[news],{now});
 tick+=1000;
 const b=await archiveHistoryReceipt({root,bytes:await receipt(now-4000,[to],11)});
 assert.equal(b.supersedes,a.archiveHash);assert.deepEqual(b.changedDates,[to]);
 assert.deepEqual(readHistoryWindow(query),original);
 const current=readHistoryWindow({...query,asOf:tick});
 assert.equal(current.sessions.at(-1).bar.close,11);assert.equal(current.lineage[0].archiveHash,a.archiveHash);
 assert.equal(eventWindow({...query,newsRoot,decisionAt:now-1}).events.length,0);
 const e=eventWindow({...query,newsRoot,decisionAt:tick}).events[0];
 assert.equal(e.firstOpen,'2026-12-14');assert.equal(e.matchedBar,null);
 for(const mutate of [r=>r.stock.bars[0].close=11,r=>r.rawEvidence.data+='A',r=>r.stock.symbol='600001']){
  const r=JSON.parse(initial);mutate(r);await assert.rejects(verifyHistoryReceipt(bytes(r)));
 }
 fs.appendFileSync(path.join(root,'000001.json'),'!');
 assert.throws(()=>readHistoryWindow(query));
});
test('late original fills an older hole, cannot replace a newer price or rewrite a prior cutoff',async t=>{
 let tick=now;t.mock.method(Date,'now',()=>tick);
 const root=temp(t),gap='2026-12-01';
 const primary=await archiveHistoryReceipt({root,bytes:await receipt(now-1000,[from,to],11)});
 const q={root,provider,symbol,from,to,asOf:now};
 const first=readHistoryWindow(q);
 tick++;
 const repair=await archiveHistoryReceipt({root,bytes:await receipt(now-4000,[gap,to])});
 assert.deepEqual(repair.changedDates,[gap]);
 assert.deepEqual(readHistoryWindow(q),first);
 const current=readHistoryWindow({...q,asOf:tick});
 assert.equal(current.sessions.at(-1).bar.close,11);
 assert.deepEqual(current.lineage.map(r=>r.archiveHash),[primary.archiveHash,repair.archiveHash,primary.archiveHash]);
 await assert.rejects(archiveHistoryReceipt({root,bytes:await receipt(now-1000,[to])}),/同一时点/);
 await assert.rejects(archiveHistoryReceipt({root,bytes:await receipt(now-5000,[from])}),/旧版/);
});
test('a master first available after the open cannot change the visible history fingerprint',()=>{
 const original=inspectDailyHistory({...scope,bars:[row(from)]});
 const hidden=master(from,to,{availableAt:'2026-12-12T09:00:00+08:00'});
 const replay=inspectDailyHistory({...scope,bars:[row(from)],universeHistory:[hidden]});
 assert.deepEqual(replay,original);
 const known=inspectDailyHistory({...scope,bars:[row(from)],universeHistory:[master(from,to)]});
 assert.notEqual(original.historyHash,known.historyHash);
});
test('two revisions in one millisecond remain individually addressable by verified prefix',async t=>{
 t.mock.method(Date,'now',()=>now);
 const root=temp(t),q={root,provider,symbol,from,to,asOf:now};
 const first=await archiveHistoryReceipt({root,bytes:await receipt(now-4000)});
 const before=readHistoryWindow(q);
 const second=await archiveHistoryReceipt({root,bytes:await receipt(now-3000,[to],11)});
 assert.equal(readHistoryWindow(q).seriesHead,second.archiveHash);
 assert.deepEqual(readHistoryWindow({...q,seriesHead:first.archiveHash}),before);
 for(const extra of [{asOf:now-1},{symbol:'600001'},{provider:'tencent'}]){
  assert.throws(()=>readHistoryWindow({...q,seriesHead:second.archiveHash,...extra}),/不可见/);
 }
});
test('adverse history provenance and raw evidence invalidate an otherwise replayable receipt',async()=>{
 const valid=await receipt(now);
 await verifyHistoryReceipt(valid);
 for(const key of ['provenance','rawEvidence']){
  const record=JSON.parse(valid);record[key].withdrawn=true;
  await assert.rejects(verifyHistoryReceipt(bytes(record)),/状态/);
 }
});
