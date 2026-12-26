'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {updateLifecycle}=require('../src/strategy/signal-pool-lifecycle');
const {createDailyPickRuntime}=require('../src/server/daily-pick-runtime');
const at=d=>Date.parse(d+'T15:30:00+08:00');
const row=(date,ids=['A'],patch={})=>({symbol:'600000',name:'x',patternDate:date,quality:{usable:true,fresh:true,simulated:false},patterns:{usable:true,matched:ids.map(id=>({id,side:'bullish',status:'matched'}))},...patch});
test('partial scan omission preserves continuity and firstSeenDate',()=>{
 const a=updateLifecycle({items:[row('2026-11-10')],previous:[],now:at('2026-11-10')});
 const b=updateLifecycle({items:[],previous:a.states,now:at('2026-11-11')});
 assert.equal(b.states[0].dataStatus,'unavailable');assert.deepEqual(b.states[0].matched,['A']);
 assert.equal(b.states[0].discovery.firstSeenDate,'2026-11-10');
 const c=updateLifecycle({items:[row('2026-11-12')],previous:b.states,now:at('2026-11-12')});
 assert.equal(c.states[0].stage,'focus');assert.equal(c.states[0].discovery.firstSeenDate,'2026-11-10');
});
test('explicit same-session miss withdraws the current observation',()=>{
 const a=updateLifecycle({items:[row('2026-11-10')],previous:[],now:at('2026-11-10')});
 const b=updateLifecycle({items:[row('2026-11-10',[])],previous:a.states,now:at('2026-11-10')+1000});
 assert.equal(b.states[0].stage,'weakening');assert.equal(b.states[0].streak,0);
 assert.equal(b.states[0].discovery,null);assert.deepEqual(b.states[0].matched,[]);
 assert.equal(b.pools['新发现观察池'].length,0);
});
test('sweep failure advances review slot instead of freezing rotation',async()=>{
 let now=at('2026-11-10');const slots=[];
 const runtime=createDailyPickRuntime({enabled:()=>true,session:()=>({day:'2026-11-10',openDay:true,minute:970,calendarKnown:true}),
  decision:()=>null,options:()=>({}),now:()=>now,indices:()=>[],
  job:async p=>{slots.push(p.prioritySlot);return {ok:false};},collect:async()=>({ok:false})});
 for(let i=0;i<3;i++){await assert.rejects(()=>runtime.tick());now+=61000;}
 assert.deepEqual(slots,[0,1,2]);
});
test('blocked before transport settles rejected, not unknown',()=>{
 const {createFeishuArchiveAdmission}=require('../src/server/feishu-archive-admission');
 const records=[];let now=Date.parse('2026-11-10T15:30:00+08:00');
 assert.throws(()=>createFeishuArchiveAdmission({capture:()=>true,text:'t',binding:{recipientClass:'public',capturedAt:now}}),TypeError);
 const a=createFeishuArchiveAdmission({capture:r=>{records.push(...r);return true;},text:'t',binding:{recipientClass:'private',capturedAt:now},clock:()=>now++});
 const opts=a.wrapOptions({beforeSend:()=>({ok:false,why:'网络异常超时'})});
 assert.equal(opts.onQueued({}),true);
 assert.equal(opts.beforeSend().ok,false);
 const settled=a.settle(false,'网络异常超时');
 assert.equal(settled.msg,'通知档案不可用，该条未发送');
 assert.equal(records.at(-1).extra.deliveryReservation.queueOutcome,'rejected');
});
