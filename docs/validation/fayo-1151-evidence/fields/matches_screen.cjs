'use strict';
// #168 SYS42. Node 22, V6_BO. Post-close analysis only. Reading the WB122
// archive is not evidence of execution on the original historical dates.
// The frozen version's timestamp is a conservative observation time, not
// a claimed provider publication, and the private journal is written now.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {scanUniverse}=req('./src/strategy/universe-scanner');
const D=req('./src/core/research-workspace-decision'),S=req('./src/core/research-workspace-store');
const {readStrategyMatches}=req('./src/core/strategy-match-history');
const archive=fs.readFileSync('../docs/validation/fayo-wb122-real-market-input-20261225.json');
assert.equal(require('node:crypto').createHash('sha256').update(archive).digest('hex'),'0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
const original=JSON.parse(archive),storedAt=Date.parse('2026-12-25T21:28:03+08:00');
function scan(size=24,change=()=>{}){
 const stocks=original.stocks.slice(0,size).map(s=>{
  const rows=structuredClone(s.bars);
  return {symbol:s.symbol,code:s.symbol,priceBasis:s.priceBasis,provider:s.provider,bars:rows,close:rows.at(-1).close,
   feed:{source:'imported',provider:s.provider,timestamp:storedAt}};
 });
 change(stocks);
 return scanUniverse({stocks,now:storedAt,opportunityResearch:true});
}
const source=scan(),event=D.screeningRecord(source,{provenance:original.source,asOf:Date.now()});
const selected=source.items.find(r=>r.strategy.playbookAnalysis.matched===2);
const code=selected.symbol;
const mutations=[
 ['canTrade',r=>r.canTrade=true],['canNotify',r=>r.canNotify=true],['researchOnly',r=>r.researchOnly=false],
 ['productionWeightsChanged',r=>r.productionWeightsChanged=true],
 ['withdrawn',r=>r.withdrawn=true],['revoked',r=>r.revoked=true],
 ['mismatch',r=>r.rows.find(x=>x.symbol===code).symbol='000000'],
 ['status',r=>r.rows.find(x=>x.symbol===code).status='selected'],
 ['signalTime',r=>r.matchAsOf++],['missingTime',r=>delete r.matchAsOf],
 ['count',r=>r.total++],['ruleVersion',r=>r.strategyBinding.version='different-version'],
 ['coverage',r=>r.inputListRecorded=false],['provenance',r=>r.rows.find(x=>x.symbol===code).provenance='mock'],
 ['position',r=>r.rows.find(x=>x.symbol===code).rank+=1],
 ['missingReceipt',r=>delete r.matchReceipt]
];
function read(copy){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sys42-read-'));
 try{
  const workspaceRoot=path.join(root,'workspace'),signalRoot=path.join(root,'signals'),dailyRoot=path.join(root,'daily');
  const saved=S.appendEvent(workspaceRoot,'screen',copy,{requestId:'archived_day1'});
  const controls={workspaceRoot,signalRoot,dailyRoot,tradeDate:'2026-12-25',now:Date.now(),limit:3};
  const first=readStrategyMatches(controls),items=[...first.items];
  let prior=first;
  while(prior.hasMore){
   const page=readStrategyMatches({...controls,offset:prior.nextOffset,expectedSnapshot:first.snapshotId});
   assert.equal(page.snapshotId,first.snapshotId);
   assert.equal(page.offset,items.length);
   items.push(...page.items);
   prior=page;
  }
  assert.equal(S.readEvents(workspaceRoot)[0].hash,saved.hash);
  return {...first,items,reference:saved.hash};
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
const patternVersion=require('node:crypto').createHash('sha256').update(fs.readFileSync('src/strategy/a-share-patterns.js')).digest('hex');
const bookVersion=req('./strategies/research-playbooks.json').version;
const positive=read(event), expected=new Map(), counts={pattern:0,playbook:0,early:0};
assert.equal(source.total,24);
assert.ok(source.items.every(s=>!s.tradable&&s.quality.historical&&s.quality.source==='imported'));
function retain(row,kind,hit,version,text){
 const k=[row.symbol,kind,hit.id].join('/');
 assert.ok(!expected.has(k));
 expected.set(k,{version,text});
 counts[kind]++;
}
for(const r of source.items){
 for(const x of r.patterns.matched)retain(r,'pattern',x,patternVersion,x.label);
 for(const x of r.strategy.playbookAnalysis.playbooks)if(x.status==='candidate')retain(r,'playbook',x,bookVersion,x.reason);
 for(const x of [...r.earlyResearch.signals,...r.earlyResearch.riskSignals])retain(r,'early',x,r.earlyResearch.ruleVersion,x.detail||x.reason||x.label);
}
assert.deepEqual(counts,{pattern:9,playbook:6,early:7});
assert.equal(positive.totalSignals,expected.size);
assert.equal(positive.totalStocks,14);
assert.equal(positive.items.length,14);
assert.equal(positive.matchListComplete,false);
assert.equal(positive.canTrade,false);
assert.equal(positive.canNotify,false);
assert.equal(positive.incompleteSignals,expected.size);
assert.equal(positive.sources.find(q=>q.source==='screen').status,'partial');
const ids=new Set(),codes=new Set();
for(const row of positive.items){
 assert.ok(!codes.has(row.code));codes.add(row.code);
 for(const h of row.signals){
  const k=[row.code,h.sourceId,h.strategyId].join('/');
  const hit=expected.get(k);
  assert.ok(hit);expected.delete(k);
  assert.ok(!ids.has(h.id));ids.add(h.id);
  assert.equal(h.kind,'screen');
  assert.equal(h.version,hit.version);
  assert.deepEqual(h.conditions,[{id:h.strategyId,text:hit.text}]);
  assert.equal(h.basisDay,'2026-12-25');
  assert.equal(h.feedAt,storedAt);assert.equal(h.at,storedAt);
  assert.equal(h.quoteAt,null);assert.equal(h.receivedAt,null);
  assert.equal(h.quality,'historical');assert.equal(h.source,'imported');
  assert.equal(h.state,'未入选');assert.equal(h.reference,positive.reference);
 }
}
assert.equal(expected.size,0);
const hits=[];
for(const [key,change] of mutations){
 const altered=structuredClone(event);change(altered);
 const view=read(altered);
 if(view.items.some(r=>r.code===code))hits.push(key);
}
const preserved=read(event);
assert.deepEqual(preserved.items.map(r=>r.code),positive.items.map(r=>r.code));
assert.equal(preserved.totalSignals,positive.totalSignals);
console.log(JSON.stringify({historicalOnly:true,service:false,dispatch:false,controls:2,raw:source.total,
 returned:positive.totalStocks,signals:positive.totalSignals,groups:counts,pages:Math.ceil(codes.size/3),
 missingQuoteTimes:positive.incompleteSignals,trades:0,denials:mutations.length,hits}));
if(hits.length)process.exitCode=1;
