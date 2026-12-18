'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createMarketDisplaySnapshot,originalQuoteDay,marketFieldDay}=require('../src/core/market-display-snapshot');
const friday=Date.parse('2026-12-04T14:58:00+08:00'),sunday=Date.parse('2026-12-06T20:00:00+08:00');
const monday=Date.parse('2026-12-07T10:00:00+08:00'),weekend=sunday-3600000;
const row=(patch={})=>({code:'600001',price:10,quoteAt:friday,quoteSource:'tencent',...patch});
const store=(clock=sunday,isSessionDay)=>createMarketDisplaySnapshot({clock:()=>clock,...(isSessionDay?{isSessionDay}:{})});
test('recovery selects a valid Friday instead of a newer weekend quote across inputs',()=>{
 const state={stocks:[row()],idxRt:{items:[row({code:'1.000001',quoteAt:weekend})]},candidatePool:[row()]};
 assert.equal(originalQuoteDay(state,sunday),'20261204');
 assert.equal(store().select(state,{openDay:false}).meta.snapshotDay,'20261204');
});
test('exchange holiday rejection is applied before choosing the latest original session',()=>{
 const state={stocks:[row({quoteAt:monday}),row()],candidatePool:[row()]},calendar=d=>d==='20261204';
 assert.equal(originalQuoteDay(state,monday,calendar),'20261204');
 assert.equal(store(monday,calendar).select(state,{openDay:false}).meta.snapshotDay,'20261204');
});
test('a failed calendar lookup for a newer session cannot erase an earlier verified day',()=>{
 const state={stocks:[row(),row({quoteAt:monday})]},calendar=d=>{if(d==='20261207')throw Error('unavailable');return d==='20261204';};
 assert.equal(originalQuoteDay(state,monday,calendar),'20261204');
 assert.equal(store(monday,calendar).select(state,{openDay:false}).meta.snapshotDay,'20261204');
});
test('weekend-only and unavailable calendars cannot establish an original session',()=>{
 assert.equal(originalQuoteDay({stocks:[row({quoteAt:weekend})]},sunday),'');
 for(const cal of [()=>false,()=>null,()=>{throw Error('unknown');}]){
  assert.equal(originalQuoteDay({stocks:[row()]},sunday,cal),'');
  assert.equal(store(sunday,cal).select({stocks:[row()]},{}).meta.snapshotDay,'');
 }
});
test('nested quote quality conflicts including explicit malformed values block origin',()=>{
 for(const key of ['sourceConflict','quoteSourceConflict','conflict'])for(const v of [true,null,'false',1]){
  assert.equal(originalQuoteDay({stocks:[row({quality:{[key]:v}})]},sunday),'');
  assert.equal(marketFieldDay('candidatePool',{candidatePool:[row({quality:{[key]:v}})]},sunday),null);
 }
});
test('nested feed withdrawals and simulated declarations cannot define original or field dates',()=>{
 for(const patch of [{withdrawn:true},{revoked:true},{synthetic:true},{status:'withdrawn'},{status:'simulation'},{evidenceStatus:'expired'},{withdrawnAt:friday}]){
  const r=row({feed:patch});
  assert.equal(originalQuoteDay({stocks:[r]},sunday),'');
  assert.equal(marketFieldDay('ztPool',{ztDay:'20261204',ztPool:[r]},sunday),null);
 }
});
test('explicit artificial quote source names cannot become original market observations',()=>{
 for(const quoteSource of ['tencent-mock','simulated-tencent','fixture-feed','vendor/test','imported-feed','synthetic-feed','demo-feed']){
  const r=row({quoteSource});
  assert.equal(originalQuoteDay({stocks:[r]},sunday),'');
  assert.equal(marketFieldDay('candidatePool',{candidatePool:[r]},sunday),null);
 }
});
test('non-session field dates remain unknown rather than borrowing an original market day',()=>{
 const state={stocks:[row()],candidatePool:[row({quoteAt:weekend})],sectorsDay:'20261206',sectors:[{name:'unknown'}]};
 assert.equal(marketFieldDay('candidatePool',state,sunday),null);
 assert.equal(marketFieldDay('sectors',state,sunday),null);
 const r=store().select(state,{openDay:false});
 assert.equal(r.meta.snapshotDay,'20261204');assert.equal(r.meta.snapshotFieldDays.candidatePool,null);assert.equal(r.meta.snapshotFieldDays.sectors,null);
});
test('configured exchange calendar also governs individual field days',()=>{
 const state={stocks:[row()],candidatePool:[row({quoteAt:monday})],sectorsDay:'20261207',sectors:[{name:'unknown'}]};
 const r=store(monday,d=>d==='20261204').select(state,{openDay:false});
 assert.equal(r.meta.snapshotDay,'20261204');assert.equal(r.meta.snapshotFieldDays.candidatePool,null);assert.equal(r.meta.snapshotFieldDays.sectors,null);
});
test('explicit nested false declarations and ordinary historical marks keep their real dates',()=>{
 for(const patch of [{},{quality:{sourceConflict:false},feed:{withdrawn:false}},{quoteStatus:'stale'},{freshness:'historical'},{quoteMode:'historical'},{quoteSource:'tencent-contest'}]){
  const r=row(patch);assert.equal(originalQuoteDay({stocks:[r]},sunday),'20261204');
  assert.equal(marketFieldDay('candidatePool',{candidatePool:[r]},sunday),'20261204');
 }
});
test('newer valid session advances without overwriting an older field date or granting permissions',()=>{
 const state={stocks:[row({quoteAt:monday})],candidatePool:[row({canTrade:true,canNotify:true})]};
 const r=store(monday,d=>['20261204','20261207'].includes(d)).select(state,{openDay:false});
 assert.equal(r.meta.snapshotDay,'20261207');assert.equal(r.meta.snapshotFieldDays.candidatePool,'20261204');
 assert.equal(r.meta.canTrade,false);assert.equal(r.state.candidatePool[0].canTrade,false);assert.equal(r.state.candidatePool[0].canNotify,false);
});
test('invalid nested evidence remains diagnosed while older valid display data stays separate',()=>{
 const s=store(),bad=row({quality:{sourceConflict:true},canTrade:true});
 s.select({stocks:[row()],candidatePool:[bad]},{openDay:false});
 const r=s.select({},{openDay:false});
 assert.equal(r.meta.snapshotDay,'20261204');assert.equal(r.meta.snapshotFieldDays.candidatePool,null);
 assert.equal(r.state.candidatePool[0].sourceConflict,true);assert.equal(r.state.candidatePool[0].canTrade,false);
});

test('a negative index envelope cannot establish a newer original day, even with valid child clocks',()=>{
 for(const patch of [{expiredAt:monday},{quoteWithdrawnAt:monday},{quality:{quoteExpiredAt:monday}},{feed:{status:'withdrawn'}},{withdrawn:null},{expired:NaN}]){
  const idxRt={items:[row({quoteAt:monday,receivedAt:monday})],...patch};
  const state={idxRt,stocks:[row()],candidatePool:[row()]};
  assert.equal(originalQuoteDay(state,monday),'20261204');
  assert.equal(marketFieldDay('idxRt',state,monday),null);
  assert.equal(store(monday).select(state,{openDay:false}).meta.snapshotDay,'20261204');
 }
});
test('expiry aliases and withdrawn pool receipts cannot lend their dates to otherwise valid historical rows',()=>{
 for(const patch of [{expiredAt:friday},{quoteExpiredAt:friday},{quoteWithdrawnAt:friday},{quality:{quoteRevokedAt:friday}},{feed:{quoteInvalidatedAt:friday}},{withdrawn:null}]){
  const bad=row(patch);
  assert.equal(originalQuoteDay({stocks:[bad]},sunday),'');
  assert.equal(marketFieldDay('candidatePool',{candidatePool:[bad]},sunday),null);
  assert.equal(marketFieldDay('ztReviewPool',{ztReviewPool:[row()],ztReviewPoolMeta:{tradeDate:'2026-12-04',...patch}},sunday),null);
 }
 const good={idxRt:{items:[row()],expired:false,quality:{withdrawn:false}},ztReviewPool:[row()],ztReviewPoolMeta:{tradeDate:'2026-12-04',expired:false}};
 assert.equal(originalQuoteDay(good,sunday),'20261204');
 assert.equal(marketFieldDay('idxRt',good,sunday),'20261204');
 assert.equal(marketFieldDay('ztReviewPool',good,sunday),'20261204');
});

test('session selection rejects the same conflicting identities as the bounded quote snapshot',()=>{
 const {quoteSnapshotFields,snapshotSourceConflict}=require('../src/core/quote-observation-view');
 for(const patch of [{source:'eastmoney'},{quoteProvider:'sina'},{symbol:'600002'},{tradeDate:['20261204']},
  {volumeUnitConflict:true},{sourceConflict:'false'},{quoteTimestamp:friday-1},{evidenceStatus:'conflict'}]){
  const r=row(patch);
  assert.equal(snapshotSourceConflict(r),true);
  assert.equal(quoteSnapshotFields(r).sourceConflict,true);
  assert.equal(originalQuoteDay({stocks:[r]},sunday),'');
 }
 const changed=row();assert.equal(originalQuoteDay({stocks:[changed]},sunday),'20261204');
 changed.sourceConflict=true;assert.equal(originalQuoteDay({stocks:[changed]},sunday),'');
});
