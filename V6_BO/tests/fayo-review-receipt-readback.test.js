'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {freezeBoard,dailyReview}=require('../src/core/daily-pick-review');
const {appendEvent,readEvents}=require('../src/core/research-workspace-store');
const benchmark=require('../src/core/pick-review-benchmark');
const day='2026-11-20',target='2026-11-23',at=Date.parse(day+'T10:10:00+08:00'),after=Date.parse(target+'T16:10:00+08:00');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-review-readback-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const cfg={root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),day,authorize:()=>true},decisionId='a'.repeat(64);
 const board={authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'receipt-readback',
  scan:{status:'finished'},weather:{status:'green'},cards:[{code:'600000',authority:'fayo-decision-center',day,decisionId,reason:'isolated',priceBasis:'unadjusted',
   plan:{decisionId,buyLow:9,buyHigh:10,target:12,stop:8},quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100}}],
  reviewIndices:[{code:'1.000001',source:'tencent-index',price:3000,quoteAt:at-500,receivedAt:at-100}]};
 freezeBoard(cfg.root,board,{now:at,authorize:cfg.authorize});
 appendEvent(cfg.workspaceRoot,'analysis',{symbol:'600000',provider:'tencent',priceBasis:'unadjusted',asOf:after-1000,observationHash:'c'.repeat(64),
  bars:[{date:target,open:10,high:11,low:9,close:10.5,volume:100,knownAt:after-2000,corporateAction:false,corporateActionKnownAt:after-3000}]},{requestId:'source_readback',now:after});
 const result=dailyReview({...cfg,now:after+1000,save:true,indexSeries:[{code:'1.000001',source:'isolated original index',day:target,knownAt:after,bars:[[target,3030]]}]});
 const journal=path.join(cfg.root,day),original=readEvents(journal).find(e=>e.hash===result.reviewHash);
 return {cfg,result,journal,original,mutate(fn){const data=structuredClone(original.data);fn(data);return appendEvent(journal,'diagnostic',data,{requestId:'altered_readback',now:after+2000});},read(){return dailyReview({...cfg,now:after+3000});}};
}
test('L32 stored displayed gross change cannot contradict the original saved OHLC return',t=>{
 const f=fixture(t);f.mutate(d=>d.facts[0][3][0].rawChangePct=999);const r=f.read();
 assert.notEqual(r.rows[0].windows[0].rawChangePct,999);assert.equal(r.reviewHash,null);
 assert.equal(readEvents(f.journal).at(-1).data.facts[0][3][0].rawChangePct,999,'read does not erase original rejected receipt');
});
test('L32 cached index evidence must match its original anchor, end quote, clocks and content hash',t=>{
 for(const patch of [{changePct:888},{target:'2030-01-01'},{startSource:'other'},{receivedAt:after+999999},{closePrice:3500},{referenceHash:'b'.repeat(64)}]){
  const f=fixture(t);f.mutate(d=>Object.assign(d.facts[0][3][0].benchmark,patch));const r=f.read();
  assert.equal(r.rows[0].windows[0].benchmark,null);assert.equal(r.reviewHash,null);
 }
});
test('L32 cached valid prices remain identical and cannot acquire invented execution returns',t=>{
 const f=fixture(t);const good=f.read();assert.equal(good.reviewHash,f.result.reviewHash);assert.deepEqual(good.rows[0].windows,f.result.rows[0].windows);
 f.mutate(d=>{d.facts[0][3][0].netReturn=100;d.facts[0][3][0].execution='executed';});const r=f.read();
 assert.equal(r.rows[0].windows[0].netReturn,null);assert.equal(r.rows[0].windows[0].execution,'unknown');assert.equal(r.reviewHash,null);
});
test('L33 stored execution views require original source readback instead of a matching decision ID alone',t=>{
 const f=fixture(t);f.mutate(d=>{d.fills[0].evidence.paper={price:888,quantity:100,at:after+999999,source:'original-paper-ledger'};
  d.fills[0].evidence.settledReturn={status:'reconciled-manual-outcome',basis:'manual-reconciled-round-trip',brokerVerified:false,netReturnPct:999,netPnlCny:9990,costBasisCny:1000,feesCny:0};});
 const r=f.read(),e=r.rows[0].execution;assert.equal(e.paper,null);assert.notEqual(e.settledReturn.status,'reconciled-manual-outcome');assert.equal(r.reviewHash,null);
});
test('L33 duplicate execution receipt identities cannot silently select the first positive copy',t=>{
 const f=fixture(t);f.mutate(d=>d.fills.push(structuredClone(d.fills[0])));const r=f.read();assert.equal(r.reviewHash,null);assert.equal(r.rows[0].execution.paper,null);
});
test('L32 standalone index fallback rejects internally inconsistent prior receipts',()=>{
 const anchor={code:'1.000001',price:3000,quoteAt:at,receivedAt:at,source:'tencent-index'},series=[{code:anchor.code,source:'index source',day:target,knownAt:after,bars:[[target,3030]]}];
 const good=benchmark.closingIndex(anchor,target,series,after);assert.deepEqual(benchmark.closingIndex(anchor,target,[],after+1000,good),good);
 for(const patch of [{changePct:999},{referenceHash:'e'.repeat(64)},{receivedAt:after+10000},{startSource:'other'}])assert.equal(benchmark.closingIndex(anchor,target,[],after+1000,{...good,...patch}),null);
});
