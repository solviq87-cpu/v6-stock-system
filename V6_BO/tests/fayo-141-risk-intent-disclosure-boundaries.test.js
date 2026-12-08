'use strict';
// Independent original141 consumers. All inputs here are isolated fixtures,
// not provider observations, approved real orders or notification receipts.
const test=require('node:test'),assert=require('node:assert/strict');
const {assessCandidateEvidence}=require('../src/core/research-risk-gate');
const {buildPaperIntentPlan}=require('../src/core/strategy-paper-intent-plan');
const {preflightPaperExecution}=require('../src/core/paper-execution-preflight');
const {simulatePaperIntents}=require('../src/core/paper-intent-simulator');
const {linkIssuerEvents}=require('../src/strategy/issuer-event-linkage');
const {projectPushLogDelivery}=require('../src/core/notification-delivery-view');
const code='600000',day='2026-11-20',fp='a'.repeat(64),now=Date.parse(day+'T10:00:00+08:00');
test('L26 original risk evidence cannot certify an explicitly withdrawn source or candidate',()=>{
 const inputs=()=>[{date:day,source:'eastmoney',stocks:[{code,pctChange:1}]},{usable:true},{usable:true},[{code,finalScore:75}],{items:[{code}]}];
 assert.equal(assessCandidateEvidence(...inputs()).items[0].evidenceReady,true);
 for(const [index,row] of [[0,x=>x],[0,x=>x.stocks[0]],[1,x=>x],[2,x=>x],[3,x=>x[0]],[4,x=>x.items[0]]]){
  for(const patch of [{revokedAt:now-1},{expired:true},{quoteStatus:'withdrawn'}]){
   const args=inputs();Object.assign(row(args[index]),patch);const r=assessCandidateEvidence(...args);
   assert.equal(r.items[0].evidenceReady,false);assert.equal(r.items[0].riskStatus,'unknown');assert.equal(r.canTrade,false);
  }
 }
 const veto=inputs();Object.assign(veto[3][0],{isST:true,revokedAt:now-1});
 assert.equal(assessCandidateEvidence(...veto).items[0].riskStatus,'blocked');
});
const replay=(entryDate=day,entryPrice=10)=>({mode:'audited-strategy-evidence-replay',datasetFingerprint:fp,
 records:[{system:'fourteen',symbol:code,signalDate:'2026-11-19',verdict:'pass',outcome:{entryDate,entryPrice}}]});
const limits={capital:100000,maxPositionPct:10};
test('L27 original strategy-to-intent producer rejects impossible dates and nonnumeric prices',()=>{
 assert.equal(buildPaperIntentPlan(replay(),limits).intentCount,1);
 for(const date of ['2026-02-30','2026-11-31'])assert.equal(buildPaperIntentPlan(replay(date),limits).intentCount,0);
 for(const value of [true,false,null,'',NaN,Infinity])assert.equal(buildPaperIntentPlan(replay(day,value),limits).intentCount,0);
 assert.throws(()=>buildPaperIntentPlan(replay(),{...limits,capital:true}),/参数无效/);
 assert.throws(()=>buildPaperIntentPlan(replay(),{...limits,capital:1e20}),/参数无效/);
 assert.equal(buildPaperIntentPlan(replay(day,1e-20),limits).intentCount,0);
});
test('L27 original preflight and offline simulator reject withdrawn or wrong-session prices at either evidence boundary',()=>{
 const plan=buildPaperIntentPlan(replay(),{capital:10000,maxPositionPct:10});
 const row={symbol:code,price:10,open:10,volume:100000,complete:true,tradable:true,stale:false};
 const snapshot={datasetFingerprint:fp,asOf:day,symbols:[row]},account={cash:100000,positions:{},ledger:[]};
 assert.equal(simulatePaperIntents(plan,snapshot,account).fills.length,1);
 for(const patched of [{...snapshot,revokedAt:now},{...snapshot,symbols:[{...row,invalidated:true}]},
  {...snapshot,symbols:[{...row,quoteStatus:'expired'}]},{...snapshot,symbols:[{...row,tradeDate:'2026-11-19'}]}]){
  assert.equal(preflightPaperExecution(plan,patched,account).blockedCount,1);
  const result=simulatePaperIntents(plan,patched,account);assert.equal(result.fills.length,0);assert.equal(result.cash,account.cash);assert.equal(result.canTrade,false);
 }
});
test('L16 original issuer linkage preserves historical availability but quarantines visible invalidation of the same document',()=>{
 const original={code,title:'股份回购计划公告',source:'巨潮资讯',publishedAt:'2026-11-19T08:00:00Z',url:'https://static.cninfo.com.cn/finalpage/2026-11-19/1234.pdf'};
 const run=patch=>linkIssuerEvents({symbol:code,now,announcements:[original,{...original,...patch}]});
 assert.equal(run({invalidatedAt:now-1}).count,0);
 assert.equal(run({invalidatedAt:now-1}).withdrawnDocuments.length,1);
 assert.equal(run({expiredAt:now+1}).strengthClues.length,1);
 assert.equal(run({superseded:true}).strengthClues.length,0);
 assert.equal(run({status:'invalidated'}).strengthClues.length,0);
 assert.equal(run({expired:'true'}).conflicts.length,1);
});
test('B30 opposite gateway/no-send contradiction remains unconfirmed without inferring recipient delivery',()=>{
 for(const value of [{status:'gateway-rejected',gatewayAccepted:true},{status:'未发送',gatewayAccepted:true},{status:'已排队',gatewayAccepted:true,notSent:true}]){
  const out=projectPushLogDelivery(value);assert.equal(out.status,value.status);assert.equal(out.deliveryStatus,'unconfirmed');assert.equal(out.gatewayAccepted,null);assert.equal(out.receiverConfirmed,false);
 }
 assert.equal(projectPushLogDelivery({status:'gateway-rejected',gatewayAccepted:false}).deliveryStatus,'not-sent');
 assert.equal(projectPushLogDelivery({status:'gateway-accepted',gatewayAccepted:true}).deliveryStatus,'gateway-accepted');
});
