'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {assistantSchedule,readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {buildAssistantScheduledReport}=require('../src/core/investment-assistant-center');
const sunday=Date.parse('2026-11-29T21:00:00+08:00');
const session={day:'2026-11-29',minute:1260,openDay:false,calendarKnown:true};
const preferences=readAssistantPreferences({enabled:true,schedule:{weekendSummary:true}});
const schedule=()=>assistantSchedule(preferences,{now:sunday,session}).reports[0];
const news=(title,publishedAt)=>({title,publishedAt,receivedAt:sunday-1000,source:'issuer-original'});
const input=()=>({now:sunday,session,preferences,news:{neutral:[
  news('本周已经发布的公告',Date.parse('2026-11-28T18:00:00+08:00')),
  news('前周旧公告不可当作本周新增',Date.parse('2026-11-20T18:00:00+08:00'))]}});

test('the existing Sunday evening event builds a real weekly-labelled bounded research summary',()=>{
  const plan=schedule(),result=buildAssistantScheduledReport(plan,input());
  assert.equal(plan.key,'evening');assert.equal(plan.mode,'weekly-research');
  assert.equal(result.ready,true);assert.match(result.text,/本周总结与下周观察/);
  assert.match(result.text,/2026-11-23.*2026-11-29/);
  assert.match(result.text,/资料覆盖未完整核验/);
  assert.match(result.text,/下周.*待核实|下周.*未取得/);
  assert.match(result.text,/本周已经发布的公告/);
  assert.doesNotMatch(result.text,/前周旧公告不可当作本周新增/);
  assert.equal(result.event.researchOnly,true);assert.equal(result.canTrade,false);
});

test('the explicit weekly switch works independently from ordinary non-trading daily research',()=>{
  const p=readAssistantPreferences({enabled:true,schedule:{weekendSummary:true,nonTradingResearch:false}});
  const planned=assistantSchedule(p,{now:sunday,session});
  assert.equal(planned.reports.length,1);assert.equal(planned.reports[0].mode,'weekly-research');
  const saturday=sunday-86400000;
  assert.equal(assistantSchedule(p,{now:saturday,session:{...session,day:'2026-11-28'}}).reports.length,0);
});

test('a forged weekly mode cannot relabel a trading report or a non-Sunday report',()=>{
  for(const [day,openDay] of [['2026-11-28',false],['2026-11-30',true]]){
    const now=Date.parse(day+'T21:00:00+08:00');
    const plan={key:'evening',day,dueAt:now,expiresAt:now+300000,researchOnly:!openDay,mode:'weekly-research'};
    const result=buildAssistantScheduledReport(plan,{...input(),now,session:{...session,day,openDay}});
    assert.equal(result.ready,false);assert.equal(result.reason,'WEEKLY_REPORT_CALENDAR_OR_MODE_INVALID');
  }
});

test('a weekly mode cannot bypass its explicitly saved switch or become an empty message',()=>{
  const plan=schedule();
  const disabled=buildAssistantScheduledReport(plan,{...input(),preferences:readAssistantPreferences({enabled:true})});
  assert.equal(disabled.ready,false);
  const empty=buildAssistantScheduledReport(plan,{now:sunday,session,preferences});
  assert.equal(empty.ready,false);assert.equal(empty.reason,'NO_VERIFIABLE_SOURCE_SNAPSHOT');
});

test('turning off weekend summary keeps the original daily non-trading report identity and title',()=>{
  const p=readAssistantPreferences({enabled:true}),plan=assistantSchedule(p,{now:sunday,session}).reports[0];
  const result=buildAssistantScheduledReport(plan,{...input(),preferences:p});
  assert.equal(result.ready,true);assert.equal(plan.mode,'non-trading-research');
  assert.equal(result.message.reportTitle,'明日投资预案');
  assert.doesNotMatch(result.text,/本周总结与下周观察/);
});
