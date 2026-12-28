'use strict';
// C03 / POOL10. A current independent quote is not admission into a pool.
const test=require('node:test'),assert=require('node:assert/strict');
const {dashboardView}=require('../src/core/dashboard-view');
const ui=import('../public/nova/market.js'),shell=import('../public/nova/muse-wiring-shell.mjs');
const day='2026-12-21',now=Date.parse(day+'T10:01:00+08:00'),version='a'.repeat(64);
const sample=(patch={})=>({code:'600276',name:'离线观测',quoteAt:now-5000,receivedAt:now-3000,
 quoteSource:'tencent',priceBasis:'unadjusted',price:45.17,pct:1.2,focused:true,tradeDate:day,...patch});
const second=sample({code:'000001',name:'风险跟踪',bad:true});
const stateFor=(rows,extra={})=>({marketClock:{trading:true,day},dashboard:{snapshotVersion:version,observedAt:now,
 snapshotDay:day,rows,...extra}});
async function read(state){
 const {homeCommandReadout,poolStateResult,POOLS}=await ui;
 const pool=poolStateResult(POOLS.find(([id])=>id==='focused'),state,now);
 const home=homeCommandReadout(state).focused;
 const board=(await shell).poolBoard({'/api/state':state},'edit',{expectDay:day}).find(p=>p.id==='focused');
 return {home,board,pool};
}

test('POOL10 published focus count uses unique identities without order-dependent rescue of contradictions',()=>{
 const view=candidatePool=>dashboardView({stocksAt:now,stocksVersion:version,candidatePool},null,now);
 const good=sample(),same=view([good,{...good},second]);
 assert.equal(same.counts.focused,2);
 assert.equal(same.rows.length,3);
 for(const patch of [{price:44.17},{focused:false},{withdrawn:true},{quoteAt:now},{tradeDate:'2026-12-18'}]){
  for(const order of [[good,sample(patch)],[sample(patch),good]]){
   const isolated=view(order);
   assert.equal(isolated.counts.focused,null,JSON.stringify(patch));
   assert.equal(isolated.rows.some(r=>r.focused),false);
   const withRisk=view([...order,second]);
   assert.deepEqual(withRisk.rows.filter(r=>r.focused).map(r=>r.code),[second.code]);
   assert.equal(withRisk.counts.focused,1);
  }
 }
 assert.equal(good.focused,true);
 for(const row of [sample({focused:undefined}),sample({focused:null}),sample({focused:0,withdrawn:true})]){
  assert.equal(view([row]).counts.focused,null);
 }
 assert.equal(view([{...good,focused:0}]).counts.focused,0);
});

test('C03 home, aggregate and detailed focus agree on withdrawal, date, duplicate membership and a separate risk watch',async t=>{
 t.mock.method(Date,'now',()=>now);
 const good=sample();
 for(const [rows,codes] of [
  [[good,{...good},second],[good.code,second.code]],
  [[sample({withdrawn:true}),second],[second.code]],
  [[sample({quoteAt:now+1}),second],[second.code]],
  [[sample({receivedAt:now+1}),second],[second.code]],
  [[sample({tradeDate:'2026-12-18',quoteAt:now-3*86400000}),second],[second.code]],
  [[good,sample({price:42}),second],[second.code]],
  [[sample({withdrawn:true}),good,second],[second.code]],
  [[good,sample({focused:false}),second],[second.code]]
 ]){
  const {home,pool,board}=await read(stateFor(rows));
  assert.equal(home.count,codes.length,JSON.stringify(rows));
  assert.deepEqual(home.names.map(n=>n.slice(-6)),codes);
  assert.deepEqual(pool.items.map(r=>r.code),codes);
  assert.equal(pool.snapshotDay,day);
  assert.equal(board.count,codes.length);
  assert.deepEqual(board.rows.map(r=>r.code),codes);
 }
});

test('C03 an unbound, pending or contradictory server count is not a focus publication or a proven zero',async t=>{
 t.mock.method(Date,'now',()=>now);
 for(const extra of [{candidateDisplay:{pending:true}},{candidateDisplay:{snapshotVersion:'f'.repeat(64)}},
  {candidateDisplay:{withdrawn:true}},{candidateDisplay:{observed:1,scored:0,published:1}},
  {candidateDisplay:{receivedAt:now,finishedAt:now-1}},{candidateDisplay:{finishedAt:now+1}},
  {counts:{focused:0}},{counts:{focused:2}},{counts:{focused:-1}},{snapshotDay:'2026-12-18'}]){
  const {home,pool,board}=await read(stateFor([sample()],extra));
  assert.equal(home.count,null,JSON.stringify(extra));
  assert.deepEqual(home.names,[]);
  assert.deepEqual(pool.items,[]);
  assert.equal(board.count,null);
  assert.notEqual(board.state,'empty');
 }
 const gone=await read(stateFor([sample({revoked:true})]));
 assert.equal(gone.home.count,null);
 assert.equal(gone.board.count,null);
 assert.deepEqual(gone.pool.items,[]);
});

test('C03 explicit access rejection keeps priority over a watch even when an independent quote exists',async t=>{
 t.mock.method(Date,'now',()=>now);
 const state=stateFor([sample({blocked:true})]);
 const result=await read(state);
 // Risk-only watches are visible to the independently authorized state reader.
 // The generic shell retains its full envelope rejection.
 assert.equal(result.pool.items.length,1);
 assert.equal(result.board.count,null);
 assert.equal(result.board.state,'missing');
 state.locked=true;
 assert.equal((await read(state)).board.count,null);
});

test('POOL10 only a bound, fully evaluated candidate list can report no focus flags',async t=>{
 t.mock.method(Date,'now',()=>now);
 const {emptyPoolOutcome,closedPoolArchiveState}=await ui;
 const rows=[sample({focused:false})],zero={counts:{candidates:1,focused:0},
  candidateDisplay:{receivedAt:now,snapshotVersion:version,published:1,observed:2,scored:1,finishedAt:now}};
 const ok=await read(stateFor(rows,zero));
 assert.equal(ok.home.count,0);
 assert.equal(ok.board.count,0);
 assert.equal(emptyPoolOutcome(ok.pool,'focused',closedPoolArchiveState(ok.pool)).state,'zero-hit');
 for(const patch of [{candidateDisplay:undefined},{counts:{focused:0,candidates:2}},
   {candidateDisplay:{...zero.candidateDisplay,finishedAt:now+1}},
   {candidateDisplay:{...zero.candidateDisplay,scored:0}}]){
  const bad=await read(stateFor(rows,{...zero,...patch}));
  assert.equal(bad.home.count,null);
  assert.equal(bad.board.count,null);
  assert.equal(emptyPoolOutcome(bad.pool,'focused',closedPoolArchiveState(bad.pool)).state,'unjudged');
 }
});

test('MD36 historical drawers expire only independent quotes and live focus comparisons retain their own clocks',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const src=fs.readFileSync(require.resolve('../public/nova/market.js'),'utf8');
 const arm=src.slice(src.indexOf('function armExpiry()'),src.indexOf('function refreshQuoteLabel()'));
 const row={code:'600276',historicalClose:true,price:45.15,quoteAt:now-86400000},prior=structuredClone(row);
 const peer={code:row.code,quoteAt:now-4000},raw={code:row.code,name:'离线观测'};
 const comparisons=new WeakMap([[row,peer],[raw,peer]]);
 const dates=[],seen=[];
 const context=vm.createContext({ctx:{state:{}},code:row.code,row,focusComparisons:comparisons,
  displayedQuoteAt:now-3000,Date:class extends Date{static now(){return now;}},
  independentQuote:()=>({quoteAt:now-1000}),expiry:{watch:times=>dates.push(Array.from(times))},
  quoteExpiries:items=>{seen.push(items[0]);return [items[0].quoteAt+15001,now+30001];}});
 vm.runInContext(arm,context);context.armExpiry();
 assert.deepEqual(dates[0],[now+14001]);
 assert.deepEqual(row,prior);
 context.row=raw;context.armExpiry();
 assert.deepEqual(dates[1],[now+12001,now+14001,now+11001,now+30001]);
 assert.deepEqual(seen,[peer]);
});
