// Fixed transport frames with no credentials or provider input.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createStateEventParser,createStateEventGate,createNetworkStream} from '../public/nova/client.js';
const id='fayo1-00000000-0000-4000-8000-000000000001';
const tag=': fayo-display-only';
const tick='event: market\ndata: {"changed":true,"incremental":true}\nid: '+id+'\n';
const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('only a tagged market frame with a versioned id can hint at a visible-symbol read',()=>{
 const seen=[],parse=createStateEventParser(createStateEventGate((...args)=>seen.push(args)));
 const frame=tick+tag+'\n\n';
 for(const c of frame)parse(c);
 parse(frame); // same identified transport event
 parse(tick+'\n'); // reusing an id for a different route requires full reconciliation
 parse('event: market\ndata: '+tag+'\n\n');
 parse('event: market\ndata: {"incremental":true,"price":99}\n'+tag+'\n\n');
 parse('event: config\ndata: {}\nid: '+id+'\n'+tag+'\n\n');
 parse(tag+'\n\n');
 assert.deepEqual(seen,[['market',true],['resync'],['market'],['market'],['config']]);
});
test('offline loopback stream requires verified local session, pagehide cancels and restores at most one',async t=>{
 const saved=Object.getOwnPropertyDescriptor(globalThis,'location');
 t.after(()=>{if(saved)Object.defineProperty(globalThis,'location',saved);else delete globalThis.location});
 const network=Object.assign(new EventTarget(),{navigator:{onLine:false}});
 const stream=(hostname,localReady)=>{
  globalThis.location={hostname};
  const attempts=[];
  const stop=createNetworkStream({network,localReady,signal:new AbortController().signal,run:signal=>{
   attempts.push(signal);
   return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
  }});
  t.after(stop);return {attempts,stop};
 };
 for(const [host,ready] of [['example.invalid',true],['127.0.0.1',false],['localhost.attacker.invalid',true]]){
  const c=stream(host,()=>ready);await turn();assert.equal(c.attempts.length,0);c.stop();
 }
 const c=stream('127.0.0.1',()=>true);await turn();
 assert.equal(c.attempts.length,1);
 network.dispatchEvent(new Event('pagehide'));assert.equal(c.attempts[0].aborted,true);
 for(let i=0;i<2;i++)network.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));
 await turn();assert.equal(c.attempts.length,2);
 network.dispatchEvent(new Event('offline'));assert.equal(c.attempts[1].aborted,true);
 c.stop();network.dispatchEvent(new Event('online'));await turn();assert.equal(c.attempts.length,2);
});
test('navigation cancels old connection before WebKit disconnect, cancelled departure can resume once',async t=>{
 const network=Object.assign(new EventTarget(),{navigator:{onLine:true}}),attempts=[];
 const stop=createNetworkStream({network,run:signal=>{
  attempts.push(signal);
  return new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
 }});
 t.after(stop);await turn();
 const stay=new Event('beforeunload',{cancelable:true});stay.preventDefault();
 network.dispatchEvent(stay);assert.equal(attempts[0].aborted,false);
 network.dispatchEvent(new Event('beforeunload'));assert.equal(attempts[0].aborted,true);
 await new Promise(resolve=>setTimeout(resolve,400));await turn();assert.equal(attempts.length,2);
 network.dispatchEvent(new Event('beforeunload'));network.dispatchEvent(new Event('pagehide'));
 assert.equal(attempts[1].aborted,true);
 await new Promise(resolve=>setTimeout(resolve,400));await turn();assert.equal(attempts.length,2);
 network.dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}));await turn();
 assert.equal(attempts.length,3);
});
