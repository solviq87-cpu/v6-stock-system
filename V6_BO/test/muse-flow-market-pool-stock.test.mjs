import test from 'node:test';import assert from 'node:assert/strict';
import {createFlowArchive,runMarketPoolStockFlow} from '../public/nova/muse-flow-market-pool-stock.mjs';
test('UI05 flow archive same stock day stale does not overwrite',()=>{
 const a=createFlowArchive();assert.equal(a.put({code:'600000',day:'2026-12-18',at:200,judgement:'new'}).accepted,true);
 assert.equal(a.put({code:'600000',day:'2026-12-18',at:100,judgement:'old'}).accepted,false);
 assert.equal(a.get('600000','2026-12-18').judgement,'new');});
test('UI05 missing data undecided, wrong kline code undecided',()=>{
 const r=runMarketPoolStockFlow({code:'600000',day:'2026-12-18',klineRows:[{date:'2026-12-18',open:10,high:10,low:10,close:10,volume:1}],klineCode:'000001'});
 assert.equal(r.state,'undecided');assert.equal(r.judgement,'未判定');
 assert.equal(r.steps.find(s=>s.step==='kline-basis').state,'undecided');});
