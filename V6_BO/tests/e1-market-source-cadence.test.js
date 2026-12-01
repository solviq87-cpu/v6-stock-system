'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createMarketSourceCadence}=require('../src/core/market-source-cadence');

test('a shorter supplemental consumer cannot bypass the previous source cooldown',async()=>{
 let now=100000,calls=0;
 const read=createMarketSourceCadence(()=>now),collect=()=>++calls;
 assert.equal((await read('quote','session',60000,collect)).value,1);
 now+=1000;
 assert.equal((await read('quote','session',0,collect)).value,1);
 assert.equal(calls,1);
 now=160000;
 assert.equal((await read('quote','session',0,collect)).value,2);
});
test('a coalesced stricter demand remains binding on subsequent consumers',async()=>{
 let now=100000,calls=0,finish;
 const read=createMarketSourceCadence(()=>now),collect=()=>{calls++;return new Promise(resolve=>{finish=resolve;});};
 const first=read('quote','session',1000,collect),peer=read('quote','session',60000,collect);
 await Promise.resolve();finish('same original result');await Promise.all([first,peer]);
 now=102000;
 assert.equal((await read('quote','session',1000,()=>++calls)).value,'same original result');
 assert.equal(calls,1);
 now=160000;
 assert.equal((await read('quote','session',1000,()=>++calls)).value,2);
});
test('health distinguishes queued, actual attempt and callback receipt without exposing payload',async()=>{
 let now=100000,finish;
 const read=createMarketSourceCadence(()=>now);
 const pending=read('quote','session',60000,()=>new Promise(resolve=>{finish=resolve;}));
 assert.equal(read.health('missing'),null);
 assert.equal(read.health('quote').status,'queued');
 assert.equal(read.health('quote').dispatchedAt,null);
 await Promise.resolve();
 assert.equal(read.health('quote').status,'collecting');
 assert.equal(read.health('quote').dispatchedAt,100000);
 now=101000;finish({privateValue:'never expose'});await pending;
 const health=read.health('quote');
 assert.equal(health.status,'callback-fulfilled');assert.equal(health.finishedAt,101000);
 assert.equal(health.evidenceVerified,false);assert.equal(health.canTrade,false);
 assert.equal(Object.hasOwn(health,'value'),false);
 assert.equal(Object.hasOwn(health,'reason'),false);
 assert.doesNotMatch(JSON.stringify(health),/privateValue/);
});
test('a failed source remains in cooldown and the health projection is not a raw error leak',async()=>{
 let now=100000,calls=0;
 const read=createMarketSourceCadence(()=>now);
 const get=ms=>read('quote','session',ms,()=>{calls++;throw Error('private token');});
 await get(60000);now+=1;await get(0);
 assert.equal(calls,1);
 const health=read.health('quote');assert.equal(health.status,'callback-rejected');
 assert.equal(health.evidenceVerified,false);assert.doesNotMatch(JSON.stringify(health),/private token/);
});
test('session transition preserves the original new-session collection semantics',async()=>{
 let now=100000,calls=0;
 const read=createMarketSourceCadence(()=>now),collect=()=>++calls;
 assert.equal((await read('quote','session',60000,collect)).value,1);
 assert.equal((await read('quote','close',1000,collect)).value,2);
 now+=1000;
 assert.equal((await read('quote','close',1000,collect)).value,3);
});
