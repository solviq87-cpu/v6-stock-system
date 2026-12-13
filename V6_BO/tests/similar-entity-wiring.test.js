'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {similarEntitySamples,run}=require('../src/core/research-interaction-workbench');
const {createQueue}=require('../feishuq');

test('47 entity query wired through original similar entry, pending QS/DAT no conclusion',async()=>{
 const q={entityType:'sector',entityId:'bank',asOf:'2026-12-11',features:[{name:'breadth',knownAtRequired:true}],labelHorizons:[5],classificationVersion:'v1',membersKnownAt:'2026-12-10',membersEffectiveAt:'2026-12-10'};
 const r=similarEntitySamples('/tmp',q);
 assert.equal(r.status,'unknown');assert.equal(r.query.entityType,'sector');assert.deepEqual(r.groups,[]);
 const viaRun=await run({root:'/tmp'},{mode:'similar-entity',...q});
 assert.equal(viaRun.status,'unknown');
 const bad=similarEntitySamples('/tmp',{...q,entityId:'000001'});
 assert.equal(bad.status,'rejected');
});

test('62.f ordinary receipt hang yields to waiting P0, unknown no retry',async()=>{
 const sent=[];
 const q=createQueue((text,cb)=>{sent.push(text); if(text==='P0')cb(true,'ok'); /* ordinary never calls back */},
   {minGap:0,guardMs:10000,p0PreemptMs:20,log:{warn(){},error(){}}});
 const results={};
 q.send('ordinary',(ok,info)=>results.ordinary=[ok,info],{priority:'P2'});
 q.send('P0',(ok,info)=>results.p0=[ok,info],{priority:'P0'});
 await new Promise(r=>setTimeout(r,200));
 assert.deepEqual(sent,['ordinary','P0']);
 assert.equal(results.ordinary[0],false);assert.match(results.ordinary[1],/结果未知/);
 assert.deepEqual(results.p0,[true,'ok']);
});
