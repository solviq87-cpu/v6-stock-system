import assert from 'node:assert/strict';
import {test} from 'node:test';
import fc from 'fast-check';
import {marketRectangles} from '../../V6_BO/public/nova/intelligence-view.mjs';
import {discoveryRuleFacts} from '../../V6_BO/src/core/discovery-rule-facts.js';

test('binary treemap conserves every positive weight across random partitions',()=>{
 fc.assert(fc.property(fc.array(fc.integer({min:1,max:1000000}),{minLength:1,maxLength:200}),weights=>{
  const result=marketRectangles(weights.map((count,id)=>({count,id})),{width:1,height:1,weight:'count'});
  assert.equal(result.length,weights.length);
  const total=weights.reduce((a,b)=>a+b,0);
  for(const cell of result){
   assert.ok(cell.x>=0&&cell.y>=0&&cell.x+cell.width<=1+1e-12&&cell.y+cell.height<=1+1e-12);
   assert.ok(Math.abs(cell.width*cell.height-weights[cell.id]/total)<1e-12);
  }
 }),{seed:20261202,numRuns:300});
});
test('missing, conflicting and expired snapshot fields never pass an archived amount check',()=>{
 const ts=Date.parse('2026-12-02T10:00:00+08:00');
 fc.assert(fc.property(fc.integer({min:0,max:30000}),fc.constantFrom(null,0,3e8,NaN,'',-10),fc.boolean(),(age,amount,conflict)=>{
  const q={code:'600000',quoteSource:'eastmoney',quoteMode:'public-live-unverified',quoteAt:ts-age,receivedAt:ts,price:10,canNotify:true,amount,conflict};
  const facts=discoveryRuleFacts({...q,originalQuote:q,ts});
  const f=facts.find(r=>r.fact==='stockAmountEnough');
  assert.equal(f.state,conflict?'conflict':age>15000||!Number.isFinite(amount)||amount<0?'unknown':amount>=3e8?'yes':'no');
 }),{seed:20261202,numRuns:500});
});
