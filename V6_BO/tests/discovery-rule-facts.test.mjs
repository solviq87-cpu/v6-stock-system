import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../../ashare-strategy-lab/public/engine.mjs';
import {discoveryRuleFacts} from '../src/core/discovery-rule-facts.js';
import {pairedCloses} from '../public/nova/relative-charts.mjs';

const ts=Date.parse('2026-12-02T10:10:00+08:00');
const q={code:'600321',price:10,quoteAt:ts-50,receivedAt:ts,quoteMode:'public-live-unverified',quoteSource:'eastmoney',canNotify:true,canTrade:true};
test('all archived threshold boundaries agree with the original lab and share duplicate criterion IDs',()=>{
 for(const n of [0,1,2,3,5,18,20,25,35,36,100]){
  const originalQuote={...q,turnover:n,amount:n*1e8,floatCap:Math.max(1,n)*1e8,preClose:100,high:10+n,low:10};
  const f=discoveryRuleFacts({...q,ts,originalQuote});
  const lab=evaluate({stock:{turnoverPct:n,amount:n,floatCap:Math.max(1,n),amplitudePct:n}});
  const rows=lab.rules.flatMap(r=>r.clauses.flatMap(c=>c.criteria));
  for(const item of f){
   const matches=rows.filter(r=>r.fact===item.fact);
   assert.deepEqual(item.criteria,matches.map(r=>r.id));
   assert.ok(matches.every(r=>r.state===item.state));
  }
 }
});
test('old, stale, wrong-security, future and malformed observations cannot measure rule facts',()=>{
 for(const patch of [{code:'000001'},{receivedAt:ts+1},{quoteAt:ts-15001},{sourceConflict:true},{quoteMode:'simulated'},{price:0}]){
  const result=discoveryRuleFacts({...q,ts,originalQuote:{...q,turnover:0,...patch}});
  assert.ok(result.every(r=>r.value===null));
 }
 assert.ok(discoveryRuleFacts({...q,ts}).every(r=>r.state==='unknown'));
});
test('an explicit contradiction retains its measured and conflicting review state',()=>{
 const r=evaluate({stock:{turnoverPct:10},evidence:{'6.3':'no'}});
 const c=r.rules.flatMap(r=>r.clauses.flatMap(b=>b.criteria)).find(c=>c.id==='6.3');
 assert.equal(c.state,'yes');assert.equal(c.evidenceState,'conflict');
});
test('same-basis relative chart stops at sector and price conflicts',()=>{
 const template={source:'V6/tencent',priceBasis:'unadjusted',sector:'电力',volume:1,close:10,at:ts,learningEligible:true};
 const stock=['2026-11-30','2026-12-01','2026-12-02'].map(date=>({...template,date,code:'600321'}));
 const data={stocks:new Map([['600321',stock]]),sectors:new Map(stock.map(r=>['电力|'+r.date,[{...r,code:'BK01'}]])),indexBars:new Map(stock.map(r=>[r.date,[{...r,code:'000985'}]]))};
 assert.equal(pairedCloses(data,'600321').length,3);
 data.indexBars.get(stock[1].date).push({...data.indexBars.get(stock[1].date)[0],close:11});
 assert.equal(pairedCloses(data,'600321').length,1);
 data.sectors.get('电力|'+stock[2].date)[0].priceBasis='qfq';
 assert.deepEqual(pairedCloses(data,'600321'),[]);
});
