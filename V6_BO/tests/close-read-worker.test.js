'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sharedRead}=require('../src/server/close-read-worker');

function task(){
 let resolve,reject,stops=0,validated=0;
 const result=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {result,resolve,reject,cancel(){stops++;},validate(){validated++;},
  counts:()=>[stops,validated]};
}
test('a cancelled flight cannot remove or publish into a successor for the same page',async()=>{
 const old=task(),next=task(),pending=new Map(),abort=new AbortController();
 const first=sharedRead(pending,'page',()=>old,abort.signal);
 abort.abort();
 await assert.rejects(first,{name:'AbortError'});
 assert.deepEqual(old.counts(),[1,0]);
 const second=sharedRead(pending,'page',()=>next);
 old.resolve('obsolete');
 await Promise.resolve();
 assert.equal(pending.size,1);
 assert.deepEqual(old.counts(),[1,0]);
 const third=sharedRead(pending,'page',()=>assert.fail());
 next.resolve('current');
 assert.deepEqual(await Promise.all([second,third]),['current','current']);
 assert.deepEqual(next.counts(),[0,1]);
 assert.equal(pending.size,0);
});
test('pre-abort does not start work and a failed generation check releases every subscriber',async()=>{
 const pending=new Map(),stale=task();
 assert.throws(()=>sharedRead(pending,'page',()=>assert.fail(),AbortSignal.abort()),{name:'AbortError'});
 stale.validate=()=>{throw Error('changed');};
 const done=Promise.allSettled([sharedRead(pending,'page',()=>stale),sharedRead(pending,'page',()=>assert.fail())]);
 stale.resolve({});
 assert.ok((await done).every(r=>r.status==='rejected'&&r.reason.message==='changed'));
 assert.equal(pending.size,0);
});
