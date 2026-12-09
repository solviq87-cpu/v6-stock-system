'use strict';
const fs=require('node:fs'),path=require('node:path');
const {freezeBoard,dailyReview}=require('../../src/core/daily-pick-review');
const S=require('../../src/core/research-workspace-store');
const day='2026-11-04',selectionDays=['2026-11-02','2026-11-03',day],last='2026-11-30';
const close=d=>Date.parse(d+'T15:10:00+08:00'),after=Date.parse(last+'T16:00:00+08:00');
function seedPickLinkage(root,{extraControls=0}={}){
 if(!Number.isSafeInteger(extraControls)||extraControls<0||extraControls>30)throw Error('synthetic control count invalid');
 const calendarFile=path.join(root,'calendar.json'),clockFile=path.join(root,'clock');
 const dates=Array.from({length:61},(_,i)=>new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10));
 fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'isolated linkage test calendar',from:dates[0],to:dates.at(-1),firstObservedAt:'2026-09-30T00:00:00Z',
  sessions:dates.map(date=>({date,open:![0,6].includes(new Date(date).getUTCDay())}))}));
 fs.writeFileSync(clockFile,String(after+1000));
 const cfg={root:path.join(root,'picks'),workspaceRoot:path.join(root,'research'),calendarFile,day,now:after+1000,authorize:()=>true};
 for(const [i,selectedDay] of selectionDays.entries()){
  const at=Date.parse(selectedDay+'T10:10:00+08:00'),code=i===2?'600001':'600000',decisionId=String(i+1).repeat(64);
  freezeBoard(cfg.root,{authority:'fayo-decision-center',schemaVersion:1,day:selectedDay,calculatedAt:at,sessionOpen:true,ruleVersion:'isolated-review-rule',ruleFingerprint:'b'.repeat(64),
   scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green'},
   reviewControls:i===1?Array.from({length:extraControls},(_,n)=>({code:String(600010+n),name:'隔离缺证对照',role:'blocked',reason:'合成风控对照原记录',
    decisionId:S.digest(['synthetic-control',n]),price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100,priceBasis:'unadjusted'})):[],
   cards:[{code,name:'隔离复盘样本',authority:'fayo-decision-center',day:selectedDay,decisionId,reason:'isolated original frozen selection',
    priceBasis:'unadjusted',resonanceStrategies:[{id:'volume',label:'原量价策略'}],plan:{decisionId,buyLow:9,buyHigh:10,target:12,stop:8},
    quoteBasis:{code,price:10,source:'tencent',quoteAt:at-500,receivedAt:at-100}}]},{now:at,authorize:cfg.authorize,calendarFile});
 }
 const bars=dates.filter(d=>d>'2026-11-02'&&![0,6].includes(new Date(d).getUTCDay())).map(date=>({date,open:10,high:12,low:8,
  close:date==='2026-11-03'?11:date==='2026-11-04'?9:10,volume:1000,knownAt:close(date)+1000,corporateAction:false,corporateActionKnownAt:close(date)}));
 const append=(rows=bars,now=after,extra={})=>S.appendEvent(cfg.workspaceRoot,'analysis',{symbol:'600000',provider:'tencent',priceBasis:'unadjusted',observationHash:'c'.repeat(64),
  asOf:now-1000,bars:rows,...extra},{requestId:'linkage_source_'+now,now});
 const original=append();for(const d of selectionDays)dailyReview({...cfg,day:d,save:true});
 return {cfg,clockFile,after,day,selectionDays,bars,append,original};
}
module.exports={seedPickLinkage};
