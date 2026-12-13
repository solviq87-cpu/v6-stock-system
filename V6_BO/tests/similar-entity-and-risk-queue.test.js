'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {validateSimilarEntityQuery}=require('../src/core/similar-entity-query');
const {createQueue}=require('../feishuq');

test('47.b market entity query accepted pending QS/DAT, stock substitution rejected',()=>{
 const ok=validateSimilarEntityQuery({entityType:'market',entityId:'sse-composite',asOf:'2026-01-05',features:[{name:'breadth',knownAtRequired:true}],labelHorizons:[5,1]});
 assert.equal(ok.status,'accepted-pending-qs-dat');assert.deepEqual(ok.normalized.labelHorizons,[1,5]);
 assert.equal(validateSimilarEntityQuery({entityType:'market',entityId:'600000',asOf:'2026-01-05',features:[{name:'x',knownAtRequired:true}],labelHorizons:[1]}).status,'rejected');
 assert.equal(validateSimilarEntityQuery({entityType:'stock',entityId:'x',asOf:'2026-01-05',features:[{name:'x',knownAtRequired:true}],labelHorizons:[1]}).status,'rejected');
});

test('47.c sector query requires classification version and member timing known at asOf',()=>{
 const base={entityType:'sector',entityId:'bank',asOf:'2026-01-05',features:[{name:'relStrength',knownAtRequired:true}],labelHorizons:[3]};
 assert.equal(validateSimilarEntityQuery(base).status,'rejected');
 assert.equal(validateSimilarEntityQuery({...base,classificationVersion:'v1',membersKnownAt:'2026-01-06',membersEffectiveAt:'2026-01-01'}).status,'rejected');
 assert.equal(validateSimilarEntityQuery({...base,classificationVersion:'v1',membersKnownAt:'2026-01-02',membersEffectiveAt:'2026-01-01'}).status,'accepted-pending-qs-dat');
});

test('62.f ordinary retry defers behind waiting P0 risk alert',()=>{
 let time=1000,seq=0;const timers=new Map(),calls=[];
 const later=(delay,run)=>{const id=++seq;timers.set(id,{at:time+delay,run});return id;};
 let ordinaryAttempts=0;
 const queue=createQueue((text,done)=>{calls.push(text);
   if(text==='ordinary'&&++ordinaryAttempts===1)return done(false,'429 too many requests');
   done(true,'ok');},
  {minGap:10,guardMs:5000,now:()=>time,sleep:later,setTimer:(run,delay)=>later(delay,run),clearTimer:id=>timers.delete(id)});
 const receipts=[];
 queue.send('ordinary',(ok)=>receipts.push(['ordinary',ok]),{priority:'P2'});
 // P0 arrives while ordinary is active/about to retry
 queue.send('risk',(ok)=>receipts.push(['risk',ok]),{priority:'P0'});
 for(let n=0;timers.size&&n<100;n++){const [id,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];timers.delete(id);time=t.at;t.run();}
 assert.deepEqual(calls,['ordinary','risk','ordinary']);
 assert.deepEqual(receipts,[['risk',true],['ordinary',true]]);
});
