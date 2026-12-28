'use strict';
// #168 / C03 / FD116 / POOL22. This fixture proves the projection only,
// never natural market occurrence, quote authenticity or trading ability.
const test=require('node:test'),assert=require('node:assert/strict');
const {watchShortline}=require('../src/core/shortline-screening-receipt');
const {fixture,openHost,day,priorDay,now,at,finishedAt,version}=require('./helpers/fayo-1151-shortline-fixture');
test('original shortlist preserves 29, 200 and 500 yi across receipt, 22-pool board and card fields',async()=>{
 const {poolExpiry,shortlineScope,stockCardFieldLines}=await import('../public/nova/market.js');
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 const f=fixture(8);
 f.pool[3].boards=3;
 f.stocks[4].feed={knownAt:at+1};
 f.pool[5].sourceReceipt={quality:{revoked:true}};
 f.pool[6].isST=true;
 f.pool[7].price++;
 f.stocks[0].quality={knownAt:at,validUntil:now};
 f.pool[1].knownAt=finishedAt;
 f.receipt.firstKnownAt=finishedAt;
 f.receipt.scanEvidence.sourceReceipt={quality:{availableAt:finishedAt}};
 const data=f.read(),s=data.screening;
 assert.equal(data.cycle.stage,'亢奋期');
 assert.deepEqual([s.submitted,s.qualified,s.excluded,s.unjudged,s.validUntil],[8,3,1,4,now]);
 assert.deepEqual(s.reasons,{height:1,quote:1,candidate:2,security:1});
 assert.match(shortlineScope(data),/符合 3 条.*排除 1 条.*未判定 4 条.*亢奋期高位排除 1 条/);
 assert.equal(poolExpiry('shortline',data,now).deadline,now+1);
 const panel=t=>poolBoard({'/api/shortline':data},'edit',{now:t,expectDay:day}).find(p=>p.id==='shortline');
 assert.equal(panel(now).state,'ready');assert.equal(panel(now).count,3);
 for(const [i,row] of data.candidates.entries()){
  assert.equal(row.originalRank,i+1);
  for(const k of ['code','price','pct','name','tradeDate','quoteAt','receivedAt','quoteSource','score','boards'])
    assert.equal(row[k],f.pool[i][k],k);
  assert.equal(row.evidenceAt,finishedAt);assert.equal(row.reason,f.pool[i].paths[0]);
  assert.equal(row.canTrade,false);assert.equal(row.canNotify,false);
  const lines=stockCardFieldLines(row,now).join(' ');
  assert.match(lines,new RegExp('精选原池第 '+(i+1)+' 条.*原报价.*实收.*入选'));
 }
 assert.doesNotMatch(JSON.stringify(data),/never-sent-to-screen/);
 assert.throws(()=>poolExpiry('shortline',data,now+1),/已过期/);
 assert.equal(panel(now+1).state,'missing');
 assert.deepEqual(f.read(now+1).candidates.map(r=>r.code),['600001','600002']);
});
test('a shortened source cutoff on an omitted row, stage or binding is still the whole publication cutoff',async()=>{
 const {poolExpiry}=await import('../public/nova/market.js');
 for(const change of [
  f=>f.stocks[11].feed={expiresAt:now},
  f=>f.pool[11].sourceReceipt={validUntil:now},
  f=>f.receipt.scanEvidence.feed={quality:{validUntil:now}},
  f=>f.receipt.expiresAt=now,
  f=>f.packet.pool.feed={quality:{expiresAt:now}},
  f=>f.seal.records[0].validUntil=now,
  f=>f.prior.sourceReceipt={quality:{expiresAt:now}},
  f=>f.pool[0].boardRiskEvidence={code:'600000',quality:{validUntil:now}}
 ]){
  const f=fixture(12);change(f);
  const data=f.read();
  assert.equal(data.candidates.length,10);assert.equal(data.screening.truncated,2);
  assert.equal(data.screening.validUntil,now,String(change));
  assert.throws(()=>poolExpiry('shortline',data,now+1));
  assert.equal(poolExpiry('shortline',{...data,marketFrozen:true},now+1),null);
 }
});
test('both the upstream scan and each security keep their own clock, identifier and explicit vetoes',()=>{
 for(const edit of [
  f=>f.receipt.feed={quality:{knownAt:finishedAt+1}},
  f=>f.receipt.sourceReceipt={revoked:true},
  f=>f.receipt.scanEvidence.batchId='other',
  f=>f.receipt.scanEvidence.funnelReconciled=false,
  f=>f.receipt.scanEvidence.published++,
  f=>f.receipt.scanEvidence.quality={withdrawn:true},
  f=>f.receipt.observed--,
  f=>f.receipt.expiresAt=now-1
 ]){
  const f=fixture();edit(f);
  const data=f.read();
  assert.equal(data.screening.bound,false,String(edit));assert.equal(data.candidates.length,0);
  assert.equal(data.screening.unjudged,null);assert.equal(data.screening.excluded,null);
 }
 for(const edit of [
  f=>f.stocks[0].sourceReceipt={asOf:at+1},
  f=>f.stocks[0].knownAt=at+1,
  f=>f.stocks[0].feed={quality:{firstKnownAt:at+1}},
  f=>f.stocks[0].isST=true,
  f=>f.stocks[0].symbol='600002',
  f=>f.stocks[0].quality={tradable:false},
  f=>f.stocks[0].batchId='other',
  f=>f.pool[0].knownAt=finishedAt+1,
  f=>f.pool[0].feed={quality:{revoked:true}},
  f=>f.pool[0].sourceReceipt={expiresAt:now-1},
  f=>f.pool[0].scanFinishedAt=finishedAt-1,
  f=>f.pool[0].tradeDate=priorDay,
  f=>f.pool[0].tradeStatus='halted',
  f=>f.pool[0].symbol='600002',
  f=>f.pool[0].quoteScreeningVeto=true,
  f=>f.pool[0].boardRiskEvidence={code:'600000',blocked:true},
  f=>f.pool[0].boardRiskEvidence={quality:{revoked:true}},
  f=>f.pool[0].boardRiskEvidence={feed:{knownAt:finishedAt+1}},
  f=>f.pool[0].boardRiskEvidence={sourceReceipt:{expiresAt:now-1}},
  f=>f.pool[0].name='*ST测试',
  f=>f.stocks[0].name='退市样本',
  f=>f.pool[0].sourceReceipt={batchId:'other'}
 ]){
  const f=fixture();edit(f);const result=f.read();
  assert.deepEqual(result.candidates.map(r=>r.code),['600001','600002'],String(edit));
  assert.equal(result.screening.unjudged,1);
 }
});
test('prior pool binds the actual archive day and publication, not a fresh read stamp',()=>{
 const {priorSealReceipt}=require('../src/server/shortline-close');
 function make(){
  const f=fixture();
  const market={date:priorDay,availableAt:priorDay,structurePools:[{date:priorDay,provider:'ths-backfill',
    complete:true,knownAt:now-1,totalCount:1,source:f.seal.source,scope:f.seal.scope,sealed:[{code:'600000'}]}]};
  const archive={ok:true,readReceipt:{revision:1,sha256:f.prior.sha256},
   state:{scope:'live',revision:1,market:[market]}};
  const get=()=>priorSealReceipt(archive,priorDay,day,now);
  return {archive,market,pool:market.structurePools[0],get};
 }
 const ok=make();
 ok.pool.sealed[0].sourceReceipt={quality:{expiresAt:now}};
 assert.equal(ok.get().knownAt,now-1);assert.equal(ok.get().validUntil,now);
 for(const edit of [
  c=>c.market.feed={status:'withdrawn'},
  c=>c.pool.knownAt=Date.parse(priorDay+'T15:09:59+08:00'),
  c=>c.pool.sealed[0].symbol='600002',
  c=>c.pool.sealed[0].quality={knownAt:now+1},
  c=>c.pool.sealed[0].sourceReceipt={quality:{revoked:true}},
  c=>c.archive.readReceipt.feed={expiresAt:now-1}
 ]){
  const c=make();edit(c);assert.equal(c.get(),null,String(edit));
 }
 for(const negative of [{knownAt:now+1},{withdrawn:true},{expiresAt:now-1},{feed:{quality:{sourceConflict:true}}}]){
  const f=fixture();Object.assign(f.prior,negative);f.pool[2].boards=3;
  const result=f.read();
  assert.equal(result.strongPositiveRate,null);assert.equal(result.screening.unjudged,1);
  assert.equal(result.screening.excluded,0);assert.equal(result.candidates.length,2);
 }
 const f=fixture();
 f.pool[0].boardRiskEvidence={code:'600000',status:'unknown',reviewedAt:finishedAt};
 assert.equal(f.read().candidates.length,3);
});
test('candidate vetoes survive an ordinary instant timeout and publication clocks bind each producer',()=>{
 for(const change of [...['withdrawn','retracted','revoked','expired','superseded','invalidated','delayed','isDelayed',
  'readOnlyBackup','imported'].map(k=>({[k]:true})),{quoteMode:'delayed'},{baseAnalysisAllowed:false},{ok:false},{error:'unknown'},{pending:true},
  {feed:{quality:{baseAnalysisAllowed:false}}},{sourceReceipt:{canNotify:false}}]){
  const f=fixture();
  Object.assign(f.pool[0],change);
  assert.deepEqual(f.read().candidates.map(r=>r.code),['600001','600002'],JSON.stringify(change));
 }
 for(const [group,limit] of [['stocks',at],['pool',finishedAt]])for(const path of [
  [],['quality'],['feed'],['feed','quality'],['sourceReceipt'],['sourceReceipt','quality']]){
  const f=fixture(),row=f[group][0];
  const meta=path.reduce((r,k)=>r[k]={},row);
  meta.publishedAt=limit;assert.equal(f.read().candidates.length,3);
  meta.publishedAt++;assert.equal(f.read().candidates.length,2,group+path.join('.'));
 }
 const f=fixture();
 Object.assign(f.pool[0],{quoteFreshness:'stale',quoteMissingReason:'stale',baseAnalysisAllowed:true,canTrade:false,canNotify:false});
 assert.equal(f.read().candidates.length,3);
 f.pool[0].withdrawn=true;assert.equal(f.read().candidates.length,2);
});
test('same-array source replacements and withdrawn frozen scores invalidate the pending read',()=>{
 for(const edit of [
  f=>f.stocks[0]={...f.stocks[0]},
  f=>f.pool[1].tradeStatus='suspended',
  f=>f.receipt.scanEvidence.feed={revisedAt:now+1},
  f=>f.state.candidateScanReceipt={...f.receipt},
  f=>f.state.stocksVersion='c'.repeat(64)
 ]){
  const f=fixture(),current=watchShortline(f.state);
  assert.equal(current(),true);edit(f);assert.equal(current(),false,String(edit));
 }
 const f=fixture();
 f.state.preselect={...f.receipt,items:f.pool};
 f.state.candidatePool=[];
 assert.equal(f.read().screening.source,'preselect');
 f.state.preselect.quality={revoked:true};
 assert.equal(f.read().screening.bound,false);
});
test('client projections cannot extend, reorder or grant authority to research-only shortline rows',async()=>{
 const {poolExpiry}=await import('../public/nova/market.js');
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 for(const change of [
  (d,r)=>r.validUntil++,
  (d,r)=>d.screening.validUntil++,
  (d,r)=>r.evidenceAt++,
  (d,r)=>r.canNotify=true,
  d=>d.candidates.reverse(),
  (d,r)=>r.feed={quality:{withdrawn:true}},
  (d,r)=>r.sourceReceipt={knownAt:now+1},
  (d,r)=>r.quality={expiresAt:now-1},
  (d,r)=>r.shortlineSource='other',
  (d,r)=>r.boards=3,
  (d,r)=>r.originalRank=2,
  d=>d.screening.reasons={height:1},
  d=>d.sourceReceipt={knownAt:now+1},
  d=>d.quality={validUntil:now-1},
  d=>d.screening.feed={quality:{receivedAt:finishedAt+1}},
  d=>d.screening.complete=false,
  (d,r)=>r.feed={canTrade:true},
  (d,r)=>r.isDelayed=true,
  (d,r)=>r.sourceReceipt={quoteMode:'delayed'},
  (d,r)=>r.feed={quality:{sourceTradeDate:priorDay}},
  (d,r)=>r.quality={vendorQuoteAt:r.quoteAt+1},
  (d,r)=>r.sourceReceipt={publishedAt:finishedAt+1},
  (d,r)=>r.quality={tradeStatus:'halted'},
  d=>d.items=d.candidates
 ]){
  const data=fixture().read();change(data,data.candidates[0]);
  assert.throws(()=>poolExpiry('shortline',data,now),String(change));
  assert.equal(poolBoard({'/api/shortline':data},'edit',{now,expectDay:day}).find(p=>p.id==='shortline').state,'missing',String(change));
 }
});

test('editor GET maps the actual same-batch three candidates into both clients without consulting a remote source',async t=>{
 const {poolExpiry,stockCardFieldLines,shortlineScope}=await import('../public/nova/market.js');
 const {poolBoard}=await import('../public/nova/muse-wiring-shell.mjs');
 const f=fixture(6);
 f.pool[3].boards=3;f.pool[4].riskBlocked=true;f.stocks[5].firstKnownAt=at+1;
 f.stocks[1].sourceReceipt={quality:{expiresAt:now+250}};
 const host=await openHost(f);
 t.after(()=>host.close());
 const result=await host.request('/api/shortline');
 assert.equal(result.status,200);
 const body=result.body;
 assert.deepEqual(body.candidates,f.read().candidates);
 assert.equal(body.screening.validUntil,now+250);
 assert.equal(body.screening.excluded,1);assert.equal(body.screening.unjudged,2);
 assert.equal(body.candidates.length,3);
 assert.match(shortlineScope(body),/符合 3 条.*排除 1 条.*未判定 2 条/);
 assert.equal(poolExpiry('shortline',body,now).deadline,now+251);
 assert.equal(poolBoard({'/api/shortline':body},'edit',{now,expectDay:day}).find(p=>p.id==='shortline').count,3);
 for(const row of body.candidates)assert.match(stockCardFieldLines(row,now).join(' '),/原报价.*实收.*入选/);
 assert.equal((await host.request('/api/shortline','GET',null,host.viewerToken)).status,403);
});
