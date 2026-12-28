import test from 'node:test';
import assert from 'node:assert/strict';
import {readAutomatic,observationControls,verifyLinkedStudy} from '../public/nova/automatic-research.js';

test('research observation controls share the worker across late mounts without queueing or granting edit',async()=>{
 const signal=new AbortController().signal;
 const group=observationControls({signal}),directory=group.bind({disabled:false}),viewer=group.bind({disabled:true});
 let release,attempts=0;
 const job=group.run(()=>new Promise(r=>{release=r;}));
 const extension=observationControls({signal}),relations=extension.bind({disabled:false});
 assert.ok(directory.disabled&&relations.disabled&&viewer.disabled);
 await assert.rejects(extension.run(()=>++attempts),/尚未结束/);
 release();await job;
 assert.equal(attempts,0);
 assert.ok(!directory.disabled&&!relations.disabled&&viewer.disabled);
 await assert.rejects(extension.run(()=>{throw Error('offline');}),/offline/);
 assert.ok(!directory.disabled&&!relations.disabled&&viewer.disabled);
});
test('automatic research rejects mixed stock or final day before caching and shares the matching read',async()=>{
 const symbol='000586',tradeDate='2026-12-17';
 const stock={symbol,bars:[{date:tradeDate}]};
 const pending=[{...stock,symbol:'002045'},{...stock,code:'002045'},{...stock,bars:[{date:'2026-12-16'}]},stock,stock];
 let reads=0;
 const ctx={api:async url=>{assert.ok(url.endsWith('?symbol='+symbol));return {result:{symbol,tradeDate,stock:pending[reads++]}};}};
 for(let i=0;i<3;i++)await assert.rejects(readAutomatic(ctx,symbol),/可核实/);
 const [a,b]=await Promise.all([readAutomatic(ctx,symbol),readAutomatic(ctx,symbol)]);
 assert.equal(a.stock,stock);assert.equal(a,b);assert.equal(reads,4);
 ctx.state={closeScan:{snapshotId:'next'}};await readAutomatic(ctx,symbol);assert.equal(reads,5);
});
test('linked study checks the whole cohort, preserves partial save warnings and rejects a stale receipt',()=>{
 const flags={canTrade:false,canNotify:false,verifiedLive:false},asOf=123,selectedDay='2026-12-18';
 const stocks=['002077','600519'].map(symbol=>({symbol,source:'local',priceBasis:'raw',bars:[{date:selectedDay}]}));
 const input={asOf,selectedDay,stocks,persist:true};
 const result={...flags,schemaVersion:1,mode:'linked-market-intelligence',asOf,productionWeightsChanged:false,autoPromotion:false,
  stocks:stocks.map(({symbol,source,priceBasis})=>({...flags,symbol,
   forecast:{...flags,mode:'stock-history-intelligence',symbol,source,priceBasis,asOf,coverage:{provided:1},lastBarDate:selectedDay},
   memory:{...flags,status:'saved',revision:1,reused:true,eventHash:'a'.repeat(64)}}))};
 assert.deepEqual(verifyLinkedStudy(result,input),[]);
 result.stocks[1].memory={status:'failed'};
 assert.deepEqual(verifyLinkedStudy(result,input),['600519']);
 assert.throws(()=>verifyLinkedStudy(result,{...input,persist:false}),/归档回执/);
 result.stocks[1].forecast.lastBarDate='2026-12-17';
 assert.throws(()=>verifyLinkedStudy(result,input),/历史来源/);
});
