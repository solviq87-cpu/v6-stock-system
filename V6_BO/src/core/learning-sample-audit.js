'use strict';
const {isDeepStrictEqual}=require('node:util');
const {targetFor,label}=require('./probability-contract');
const integrity=require('./learning-outcome-integrity');
const {pairedClusterInterval}=require('./research-stats-validity');

function day(date){
  return String(date??'').replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
}

// Whole observations only. Backfill timestamps record import time, not a signal clock.
function restore(learn){
  const groups=new Map(), archive=[];
  for(const s of learn.signals){
    const key=s?.type && s.code && s.date ? JSON.stringify([s.type,String(s.code),day(s.date)]) : Symbol();
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(s);
  }
  const signals=[];
  for(const records of groups.values()){
    if(records.length===1){ signals.push(records[0]);continue; }
    const comparable=s=>{
      const copy={...s,date:day(s.date)};
      if(s.hist===true && s.type==='histzt')delete copy.ts;
      return copy;
    };
    const original=comparable(records[0]);
    const conflict=records.some(s=>!isDeepStrictEqual(original,comparable(s)));
    archive.push({conflict,records});
    const first=records.reduce((a,b)=>Number.isFinite(b.ts)&&(!Number.isFinite(a.ts)||b.ts<a.ts)?b:a);
    signals.push({...structuredClone(first),...(conflict?{void:true,duplicateConflict:true}:{})});
  }
  if(!archive.length)return false;
  learn.duplicateArchive=(learn.duplicateArchive||[]).concat(archive);
  learn.signals=signals;
  return true;
}

function summary(learn,now){
  const archive=learn.duplicateArchive||[],groups=new Map();
  let missing=0;
  for(const s of learn.signals){
    const category=integrity.statusCategory(s,now);
    if(['invalid','malformed','pending'].includes(category)){missing++;continue;}
    if(!['matured','backtest'].includes(category))continue;
    const target=s.type==='histzt'?'up3Next':targetFor(s.type);
    if(!target){missing++;continue;}
    const today=target==='ztToday',seal=target!=='up3Next';
    const outcome=today?s.resolved:s.nd;
    const hit=seal?outcome?.limitUp:outcome?.hit;
    if(!/^\d{6}$/.test(s.code)||typeof hit!=='boolean'||
       !(today?integrity.validSameDay(s,now):integrity.temporalNext(s,now))||
       !(Date.parse(day(outcome.date)+'T15:10:00+08:00')<=now)){missing++;continue;}
    const key=JSON.stringify([category,s.type]);
    if(!groups.has(key))groups.set(key,{category,event:label(target),type:s.type,days:new Set(),stocks:new Map(),rows:[],hits:0});
    const g=groups.get(key);
    g.days.add(day(s.date));
    g.stocks.set(s.code,(g.stocks.get(s.code)||0)+1);
    g.rows.push({day:day(s.date),delta:Number(hit)});
    g.hits+=Number(hit);
  }
  return {duplicates:archive.reduce((n,g)=>n+g.records.length-1,0),
    conflicts:archive.filter(g=>g.conflict).length,missing,
    cohorts:[...groups.values()].map(({type,event,category,days,stocks,rows,hits})=>{
      const interval=pairedClusterInterval(rows);
      // A constant or single-stock series cannot support a generalisation interval.
      const ci=interval.status==='ok'&&stocks.size>1&&interval.se>0?
        interval.ci.map(x=>Math.max(0,Math.min(100,Math.round(1000*x)/10))):null;
      return {type,event,category,count:rows.length,hits,misses:rows.length-hits,days:days.size,
        stocks:stocks.size,maxPerStock:Math.max(...stocks.values()),maxPerDay:peak(rows),
        dailyMeanPct:interval.status==='ok'?Math.round(1000*interval.meanDelta)/10:null,dayCluster95Pct:ci};
    })};
}
function peak(rows){
  const dates=new Map();
  for(const r of rows)dates.set(r.day,(dates.get(r.day)||0)+1);
  return Math.max(...dates.values());
}
module.exports={restore,summary};
