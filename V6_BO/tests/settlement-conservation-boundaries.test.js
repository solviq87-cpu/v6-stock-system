'use strict';
// Synthetic accounting boundaries only; no market prices or actual entitlements.
const test=require('node:test'),assert=require('node:assert/strict');
const {applySettlement,applyResearchSettlements}=require('../src/core/corporate-settlements');
const now=Date.parse('2026-11-05T10:00:00+08:00'),symbol='600000';
function account(quantity=100,cost=0){return {cash:1000,positions:{[symbol]:{quantity,lots:[{quantity,cost,price:10,buyDate:'2026-11-04'}]}}};}
function event(quantity=100,basis=0,patch={}){return {eventId:'fixture-action',actionId:'fixture-action',sourceRecordId:'fixture-record',symbol,kind:'share-distribution',source:'imported',provider:'fixture-not-official',effectiveDate:'2026-11-05',publishedAt:'2026-11-04T16:00:00+08:00',expectedQuantity:quantity,expectedCostBasis:basis,shareDelta:1,cashDelta:0,basisDelta:0,...patch};}
test('distributed shares cannot overflow safe integer quantities in either settlement consumer',()=>{
 const quantity=Number.MAX_SAFE_INTEGER,a=account(quantity),e=event(quantity),before=JSON.stringify(a);
 assert.throws(()=>applySettlement(a,e,{now}),/数量|股份|安全/);assert.equal(JSON.stringify(a),before);
 const positions=new Map([[symbol,{shares:quantity,costBasis:0,entry:10,buyDay:0,buyDate:'2026-11-04'}]]),saved=structuredClone([...positions]);
 assert.throws(()=>applyResearchSettlements({cash:1000,positions,events:[e],day:1,date:'2026-11-05'}),/数量|股份|安全/);assert.deepEqual([...positions],saved);
});
test('inconsistent or malformed opening lot quantities cannot be hidden by a matching aggregate statement',()=>{
 for(const quantities of [[99],[101],[-1],[100.5],['100'],[],[Number.MAX_SAFE_INTEGER,1]]){
  const quantity=quantities.length===2?Number.MAX_SAFE_INTEGER:100,a=account(quantity);
  a.positions[symbol].lots=quantities.map(quantity=>({quantity,cost:0,price:10,buyDate:'2026-11-04'}));
  const before=JSON.stringify(a);assert.throws(()=>applySettlement(a,event(quantity,0,{kind:'cash-dividend',shareDelta:0,cashDelta:1}),{now}),/数量|批次|安全/);assert.equal(JSON.stringify(a),before);
 }
});
test('rights subscription cannot overflow aggregate cost basis even when each amount is representable',()=>{
 const basis=Number.MAX_SAFE_INTEGER/100,a=account(100,basis),before=JSON.stringify(a);
 assert.throws(()=>applySettlement(a,event(100,basis,{kind:'rights-subscription',cashDelta:-1,basisDelta:1}),{now}),/金额|成本|安全/);assert.equal(JSON.stringify(a),before);
});
test('the exact share boundary and ordinary rights settlement retain cash, quantity and basis conservation',()=>{
 const quantity=Number.MAX_SAFE_INTEGER-1,r=applySettlement(account(quantity),event(quantity),{now});assert.equal(r.account.positions[symbol].quantity,Number.MAX_SAFE_INTEGER);
 const a=account(100,1000),before=JSON.stringify(a),e=event(100,1000,{kind:'rights-subscription',shareDelta:20,cashDelta:-80,basisDelta:80}),next=applySettlement(a,e,{now});
 assert.equal(next.account.cash,920);assert.equal(next.account.positions[symbol].quantity,120);
 assert.equal(next.account.positions[symbol].lots.reduce((n,l)=>n+l.quantity,0),120);assert.equal(next.account.positions[symbol].lots.reduce((n,l)=>n+l.cost,0),1080);assert.equal(JSON.stringify(a),before);
});
test('aggregate cent basis must round-trip without silently changing one cent inside the safe integer range',()=>{
 const basis=90071992547400,a=account(100,basis),before=JSON.stringify(a);
 assert.throws(()=>applySettlement(a,event(100,basis,{kind:'rights-subscription',cashDelta:-.01,basisDelta:.01}),{now}),/金额|成本|整数分|写回/);assert.equal(JSON.stringify(a),before);
});
test('unknown research opening balances cannot become zero or erase the original position',()=>{
 for(const p of [{shares:NaN,costBasis:0},{costBasis:0},{shares:100,costBasis:NaN},{shares:100},{shares:0,costBasis:100},undefined]){
  const positions=new Map([[symbol,p]]),before=structuredClone([...positions]);
  const quantity=Number.isSafeInteger(p?.shares)?p.shares:0,e=event(quantity,0,{kind:'cash-dividend',shareDelta:0,cashDelta:1});
  assert.throws(()=>applyResearchSettlements({cash:1000,positions,events:[e],day:1,date:'2026-11-05'}),/数量|持仓|金额|成本/);assert.deepEqual([...positions],before);
 }
});
