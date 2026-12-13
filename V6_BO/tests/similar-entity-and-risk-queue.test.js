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

test('47.c code-shaped sector/market entity must declare index identity; self-reported false does not admit',()=>{
 const sector={entityType:'sector',entityId:'880301',asOf:'2026-01-05',features:[{name:'relStrength',knownAtRequired:true}],labelHorizons:[3],classificationVersion:'v1',membersKnownAt:'2026-01-02',membersEffectiveAt:'2026-01-01'};
 // The old hole: a stock code dressed as sector plus entityIdDeclaredAsStock:false.
 const dressed=validateSimilarEntityQuery({...sector,entityId:'600000',entityIdDeclaredAsStock:false});
 assert.equal(dressed.status,'rejected');
 assert.ok(dressed.errors.includes('code-shaped-entity-must-declare-index-identity'));
 // No declaration at all, and a declaration for the wrong entity type, also reject.
 assert.equal(validateSimilarEntityQuery(sector).status,'rejected');
 assert.equal(validateSimilarEntityQuery({...sector,entityIdDeclaredAs:'market-index'}).status,'rejected');
 assert.equal(validateSimilarEntityQuery({...sector,entityIdDeclaredAs:'stock'}).status,'rejected');
 assert.equal(validateSimilarEntityQuery({...sector,entityIdDeclaredAs:'sector-index',entityIdDeclaredAsStock:true}).status,'rejected');
 // Positively declared sector index is admitted, declaration carried in normalized.
 const ok=validateSimilarEntityQuery({...sector,entityIdDeclaredAs:'sector-index'});
 assert.equal(ok.status,'accepted-pending-qs-dat');
 assert.equal(ok.normalized.entityIdDeclaredAs,'sector-index');
 const market={entityType:'market',entityId:'000001',asOf:'2026-01-05',features:[{name:'breadth',knownAtRequired:true}],labelHorizons:[1]};
 assert.equal(validateSimilarEntityQuery({...market,entityIdDeclaredAsStock:false}).status,'rejected');
 assert.equal(validateSimilarEntityQuery({...market,entityIdDeclaredAs:'market-index'}).status,'accepted-pending-qs-dat');
});

test('62.f P0 arriving after the preempt timer fired still preempts a hung ordinary receipt',()=>{
 let time=1000,seq=0;const timers=new Map(),calls=[],receipts=[];
 const later=(delay,run)=>{const id=++seq;timers.set(id,{at:time+delay,run});return id;};
 const advanceTo=target=>{for(;;){const due=[...timers].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];
   if(!due)break;timers.delete(due[0]);time=due[1].at;due[1].run();}time=target;};
 const queue=createQueue((text,done)=>{calls.push([text,time]);if(text==='risk')done(true,'ok');/* ordinary never calls back */},
  {minGap:0,guardMs:25000,p0PreemptMs:3000,now:()=>time,sleep:later,
   setTimer:(run,delay)=>later(delay,run),clearTimer:id=>timers.delete(id),log:{warn(){},error(){}}});
 queue.send('ordinary',(ok,info)=>receipts.push(['ordinary',ok,info]),{priority:'P2'});
 advanceTo(1000); // ordinary dispatched at t=1000
 assert.deepEqual(calls,[['ordinary',1000]]);
 // Preempt timer fires at t=4000 with no P0 waiting: no-op. Receipt still hung.
 advanceTo(10000);
 assert.deepEqual(calls,[['ordinary',1000]]);assert.deepEqual(receipts,[]);
 // Late P0: enqueue itself triggers the check; ordinary settles unknown
 // immediately, P0 dispatches without waiting for the 25s watchdog.
 queue.send('risk',(ok,info)=>receipts.push(['risk',ok,info]),{priority:'P0'});
 advanceTo(10000); // flush the zero-gap drain
 assert.deepEqual(calls,[['ordinary',1000],['risk',10000]]);
 assert.equal(receipts[0][0],'ordinary');assert.equal(receipts[0][1],false);
 assert.match(receipts[0][2],/结果未知.*抢占/);
 assert.deepEqual(receipts[1],['risk',true,'ok']);
 assert.equal(queue.stats().guarded,1);
 // The hung ordinary receipt arriving late changes nothing (no retry, no double settle).
 advanceTo(60000);
 assert.deepEqual(calls,[['ordinary',1000],['risk',10000]]);
 assert.equal(receipts.length,2);
});

test('62.f P0 arriving inside the grace period still waits for the dispatch timer',()=>{
 let time=0,seq=0;const timers=new Map(),calls=[];
 const later=(delay,run)=>{const id=++seq;timers.set(id,{at:time+delay,run});return id;};
 const advanceTo=target=>{for(;;){const due=[...timers].filter(([,t])=>t.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];
   if(!due)break;timers.delete(due[0]);time=due[1].at;due[1].run();}time=target;};
 const queue=createQueue((text,done)=>{calls.push([text,time]);if(text==='risk')done(true,'ok');},
  {minGap:0,guardMs:25000,p0PreemptMs:3000,now:()=>time,sleep:later,
   setTimer:(run,delay)=>later(delay,run),clearTimer:id=>timers.delete(id),log:{warn(){},error(){}}});
 queue.send('ordinary',()=>{},{priority:'P2'});
 advanceTo(0);
 advanceTo(1000);
 queue.send('risk',()=>{},{priority:'P0'}); // grace not yet elapsed: no instant preempt
 advanceTo(2999);
 assert.deepEqual(calls,[['ordinary',0]]);
 advanceTo(3000); // dispatch timer fires, sees waiting P0
 assert.deepEqual(calls,[['ordinary',0],['risk',3000]]);
});
