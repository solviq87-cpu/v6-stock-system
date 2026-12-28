#!/usr/bin/env node
'use strict';
// #168 STATE01 FN099 EV09. Original local producer and next-day resolver,
// two identical inputs with private journal open / unavailable. A retained
// failed receipt must not contribute a live performance observation.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const file=path.resolve('tests/pool-publication-learning-origin.test.js');
const suite=fs.readFileSync(file,'utf8'),end=suite.indexOf("\ntest('");assert.ok(end>0);
const {fixture,fn,req,day,server,journal}=Function('require',suite.slice(0,end)+
 '\nreturn {fixture,fn,req,day,server,journal}')(require('node:module').createRequire(file));
const L=req('./src/core/learning-outcome-integrity'),A=req('./analysis');
const threshold=Number(server.match(/const HIT_THR\s*=\s*(\d+);/)[1]);assert.ok(threshold>0);
const resolve=Function('LearningIntegrity','A','HIT_THR',fn('resolveNextDay')+'\nreturn resolveNextDay')(L,A,threshold);
const next='2026-11-16',receivedAt=Date.parse(next+'T15:30:00+08:00');
const bar=(date,high,close)=>({date,open:10,close,low:9.8,high,pct:(close-10)*10,volume:500000,amount:5000000,turnover:1,complete:true});
const cases=[];
for(const brokenArchive of [true,false])for(const kind of ['pool','trend']){
 const after=[];
 try{
  const h=fixture({after:f=>after.push(f)},{brokenArchive});
  const code='000001',entry=()=>h.row(code,kind==='pool'?{score:90,paths:['温和连阳']}:{trendScore:89,flags:['趋势条件'],ma5:9.8});
  const processOne=row=>h.processRows(kind==='pool'?[row]:[],kind==='trend'?[row]:[]);
  const count=()=>h.c.S.learn.signals.length;
  processOne(entry());assert.equal(count(),1);
  const first=JSON.stringify(h.c.S.learn.signals[0]),sample=JSON.parse(first);
  assert.equal(sample.evidenceArchiveStatus,brokenArchive?'unavailable':'archived');
  assert.equal(h.messages[0].send.signalRefs?.length??0,brokenArchive?0:1);
  const k={code,src:'tencent',adjust:'unadjusted',receivedAt,rows:[bar(day,10.2,10),bar(next,10.6,10.4)]};
  const changed=resolve(sample,k);
  const replay=resolve(sample,k);
  const {counts}=L.status([sample],null,receivedAt+1);
  const later=L.hasOutcome(sample,receivedAt+1);
  // A subsequent event can have a separate archive. It cannot confer
  // provenance on the original failed sample, or create a second day key.
  h.c.SignalJournal=journal;h.next();
  h.c.S.prevPoolCodes=new Set(['600001']);h.c.S.prevTrendCodes=new Set(['600002']);
  processOne(entry());assert.equal(h.messages.length,2);
  assert.equal(count(),1);assert.equal(JSON.stringify(h.c.S.learn.signals[0]),first);
  const ref=h.messages.at(-1).send.signalRefs?.[0];
  assert.ok(ref&&ref.signalId!==sample.signalId);
  assert.equal(h.read(code,ref.signalId).supersedes,sample.signalId);
  const inherited={...sample,nd:{date:next.replaceAll('-',''),mode:'次日',nextPct:4,maxGain:6,
   closeGain:4,openGap:0,limitUp:false,hit:true,integrity:{version:'calendar-final-ohlcv-v1',targetDate:next,receivedAt}}};
  const kept=L.status([inherited],null,receivedAt+1).counts.matured;
  cases.push({kind,brokenArchive,changed,replay,live:counts.live,matured:counts.matured,outcome:later,
   kept,successorRecorded:true,originalUnchanged:true});
 }finally{for(const f of after)f();}
}
console.log(JSON.stringify({controlled:true,dispatch:false,cases}));
for(const r of cases){
 assert.equal(r.replay,false);
 assert.equal(r.changed,!r.brokenArchive);
 assert.equal(r.matured,r.brokenArchive?0:1);
 assert.equal(r.live,r.matured);assert.equal(r.kept,r.matured);
 assert.equal(r.outcome,r.changed);
}
