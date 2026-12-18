import test from 'node:test';
import assert from 'node:assert/strict';
import {readAutomatic,observationControls} from '../public/nova/automatic-research.js';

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
 const pending=[{...stock,symbol:'002045'},{...stock,code:'002045'},{...stock,bars:[{date:'2026-12-16'}]},stock];
 let reads=0;
 const ctx={api:async url=>{assert.ok(url.endsWith('?symbol='+symbol));return {result:{symbol,tradeDate,stock:pending[reads++]}};}};
 for(let i=0;i<3;i++)await assert.rejects(readAutomatic(ctx,symbol),/可核实/);
 const [a,b]=await Promise.all([readAutomatic(ctx,symbol),readAutomatic(ctx,symbol)]);
 assert.equal(a.stock,stock);assert.equal(a,b);assert.equal(reads,4);
});
