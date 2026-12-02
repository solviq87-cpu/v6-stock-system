import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {createNetworkStream}=await import('data:text/javascript;base64,'+readFileSync(new URL('../public/nova/client.js',import.meta.url)).toString('base64'));
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(online=true){
 const network=Object.assign(new EventTarget(),{navigator:{onLine:online}}),session=new AbortController(),attempts=[],errors=[];
 let active=0,peak=0;
 const stop=createNetworkStream({signal:session.signal,network,onError:error=>errors.push(error),run:signal=>{
  active++;peak=Math.max(peak,active);
  return new Promise((resolve,reject)=>attempts.push({signal,resolve,reject})).finally(()=>active--);
 }});
 return {network,session,attempts,errors,stop,peak:()=>peak,
 setOnline(value){network.navigator.onLine=value;network.dispatchEvent(new Event(value?'online':'offline'));}};
}
test('offline start waits for network; duplicate online events never open parallel connections',async()=>{
 const f=fixture(false);await turn();assert.equal(f.attempts.length,0);
 f.setOnline(true);f.setOnline(true);await turn();assert.equal(f.attempts.length,1);
 f.setOnline(true);assert.equal(f.attempts.length,1);
 f.stop();f.attempts[0].resolve();await turn();assert.equal(f.peak(),1);
});
test('offline aborts the actual in-flight stream and online restarts only after disposal',async()=>{
 const f=fixture();await turn();assert.equal(f.attempts.length,1);
 f.setOnline(false);assert.equal(f.attempts[0].signal.aborted,true);
 f.setOnline(true);f.setOnline(true);await turn();assert.equal(f.attempts.length,1);
 f.attempts[0].resolve();await turn();assert.equal(f.attempts.length,2);assert.equal(f.peak(),1);
 f.session.abort();assert.equal(f.attempts[1].signal.aborted,true);f.attempts[1].resolve();
 await turn();f.setOnline(true);await turn();assert.equal(f.attempts.length,2);
});
test('late offline and failed disposed attempt cannot reopen or report an old session error',async()=>{
 const f=fixture();await turn();f.setOnline(false);f.setOnline(true);f.setOnline(false);
 f.attempts[0].reject(Error('disposed'));await turn();assert.equal(f.attempts.length,1);assert.equal(f.errors.length,0);
 f.setOnline(true);await turn();assert.equal(f.attempts.length,2);f.stop();f.attempts[1].resolve();await turn();
});
test('unexpected runner failure is reported once without busy-loop retry',async()=>{
 const f=fixture();await turn();f.attempts[0].reject(Error('fixture'));await turn();
 assert.equal(f.errors.length,1);assert.equal(f.attempts.length,1);await turn();assert.equal(f.attempts.length,1);f.stop();
});
test('pre-aborted session never opens or registers effective reconnect',async()=>{
 const s=new AbortController();s.abort();const network=Object.assign(new EventTarget(),{navigator:{onLine:true}});let calls=0;
 createNetworkStream({signal:s.signal,network,run:()=>calls++});network.dispatchEvent(new Event('online'));await turn();assert.equal(calls,0);
});
