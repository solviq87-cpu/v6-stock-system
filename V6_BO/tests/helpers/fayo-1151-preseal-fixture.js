'use strict';
// Exercise the actual producer against an isolated clock. No network, stores,
// notification transports or live-account handlers are part of this harness.
const fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const path=require('node:path');
const server=path.resolve(__dirname,'..','..','server.js'),source=fs.readFileSync(server,'utf8');
function block(a,b){
 const start=source.indexOf(a),end=source.indexOf(b,start);
 if(start<0||end<=start)throw Error('producer moved');
 return source.slice(start,end);
}
const producer=new vm.Script(block('function presealAggregate() {','const LEARN_MISSED_FILE =')+
 block('function retainedSentinelEvent(','function _median('),{filename:server});
const day='2026-11-16',compact=day.replaceAll('-','');
const stamp=t=>Date.parse(day+'T'+t+':00+08:00');
const now=stamp('16:00'),receivedAt=stamp('15:05'),code='600000';
const observedAt=stamp('09:50'),priorAt=stamp('09:35');
function fixture(n=1){
 const rows=Array.from({length:n},(_,i)=>({
  code:String(600000+i),name:'封板样本'+i,src:'em',price:11,pct:10,firstSeal:'095000',limitUpCount:1,
  mktCap:([29,200,500][i]??100)*1e8,floatCap:26e8,tradeDate:day,sourceTradeDate:day,receivedAt,batchId:3,
  researchEvidence:{tradeDate:day,source:'em',receivedAt},
  factEvidence:{kind:'provider-limit-up-pool-record',source:'em',tradeDate:day,observedAt:receivedAt},
  poolEvidence:{source:'em',tradeDate:compact,requestedDay:compact,receivedAt,
    scope:'eastmoney-limit-up-pool',reportedCount:n,returnedCount:n,uniqueCount:n}}));
 const row=rows[0],event={code,at:priorAt,type:'rush'};
 const receipt={status:'ready',requestedTradeDate:day,sourceTradeDate:day,receivedAt,batchId:3};
 const S={ztDay:compact,ztDayProbed:true,ztPool:rows,ztPoolSourceStatus:receipt,ztPoolFetchOk:true,
  ztPoolFetchedAt:receivedAt,ztSentLog:[event],yierAsOf:compact,lianbanAsOf:compact};
 const auctions=[];
 const c=vm.createContext({S,Date:class extends Date{static now(){return now;}},
  todayStr:()=>compact,loadAuctionLog:()=>auctions,require:createRequire(server)});
 producer.runInContext(c);
 const card={code,price:11,level:1,researchEvidence:structuredClone(row.researchEvidence)};
 return {row,rows,receipt,event,auctions,S,card,read:()=>structuredClone(c.presealAggregate())};
}
module.exports={fixture,day,compact,stamp,now,receivedAt,code,observedAt,priorAt};
