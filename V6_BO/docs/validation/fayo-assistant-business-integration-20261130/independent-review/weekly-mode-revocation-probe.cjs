 'use strict';
// Isolated lifecycle probe using the original scheduler, builder and runtime.
// The allow policy and sender are fixtures, not formal approval or real delivery.
const path=require('node:path');
const codeRoot=path.resolve(process.argv[2]);
const {createInvestmentAssistantRuntime}=require(path.join(codeRoot,'src/server/investment-assistant-runtime'));
const {readAssistantPreferences,assistantSchedule}=require(path.join(codeRoot,'src/core/investment-assistant-preferences'));
const {buildAssistantScheduledReport}=require(path.join(codeRoot,'src/core/investment-assistant-center'));
const now=Date.parse('2026-11-29T21:00:00+08:00');
const session={day:'2026-11-29',minute:1260,openDay:false,calendarKnown:true};
let preferences=readAssistantPreferences({enabled:true,schedule:{weekendSummary:true,nonTradingResearch:true}});
const history=[],sends=[];
const runtime=createInvestmentAssistantRuntime({now:()=>now,preferences:()=>preferences,
 authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),session:()=>session,
 buildReport:report=>{
  const built=buildAssistantScheduledReport(report,{now,session,preferences,news:{neutral:[
   {title:'隔离原新闻观察',codes:[],sectors:[],source:'isolated-original-news',publishedAt:now-60000,receivedAt:now-1000}
  ]}});
  return built.ready?{...built,event:{...built.event,authorization:{authorized:true}}}:built;
 },
 review:(event,{report})=>({decision:'allow',ruleVersion:'isolated-fixture-not-production',eventId:event.eventId,
  category:'B',priority:'P2',expiresAt:report.expiresAt,privacy:'private',reasonCodes:['FIXTURE_ONLY']}),
 readLog:({day,eventId})=>history.filter(row=>row.day===day&&row.eventId===eventId),
 appendLog:row=>{history.push(structuredClone(row));return true;},
 send:(text,options)=>{sends.push({text,options});return true;}
});
(async()=>{
 const beforeMode=assistantSchedule(preferences,{now,session}).reports[0]?.mode;
 const tick=await runtime.tick();
 if(sends.length!==1)throw Error('probe did not reach isolated waiting send: '+JSON.stringify(tick));
 const before=sends[0].options.beforeSend();
 preferences=readAssistantPreferences({...preferences,schedule:{...preferences.schedule,weekendSummary:false}});
 const afterMode=assistantSchedule(preferences,{now,session}).reports[0]?.mode;
 const after=sends[0].options.beforeSend();
 console.log(JSON.stringify({beforeMode,afterMode,weeklyBodyRetained:sends[0].text.includes('本周总结与下周观察'),
  beforeCheck:before,afterDisablingWeekly:after,ordinaryNonTradingStillEnabled:preferences.schedule.nonTradingResearch,
  originalBuilderAndRuntime:true,fixturePolicyOnly:true,realGateway:false,realPhone:false}));
})().catch(error=>{console.error(error.message);process.exitCode=1;});
