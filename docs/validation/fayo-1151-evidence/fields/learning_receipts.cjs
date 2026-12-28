#!/usr/bin/env node
'use strict';
// #168 EV09 FN099 STR08. Original read-only label adjudication and two
// isolated learning libraries. Run from V6_BO. No account or market input.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const L=req('./src/core/learning-outcome-integrity');
const clock=(day,t)=>Date.parse(day+'T'+t+'+08:00'),date='2026-11-09',next='2026-11-10';
const now=clock('2026-11-11','16:00:00'),future=Date.parse('2097-01-01T16:00:00+08:00'),code='600000';
const layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
function patch(layer,key,value){
 const data={};let p=data;
 if(layer)for(const name of layer.split('.'))p=p[name]={};
 p[key]=value;return data;
}
function source(day){return {date:day,open:10,close:10,low:9.8,high:10.2,pct:0,volume:500000,amount:5000000,turnover:1,complete:true};}
function label(same){
 const day=same?date:next;
 const result={date:day.replaceAll('-',''),hit:false,limitUp:false,nextPct:0,maxGain:1,integrity:{version:'calendar-final-ohlcv-v1',targetDate:day}};
 if(!same)Object.assign(result,{closeGain:0,openGap:0});
 const signal={code,date:date.replaceAll('-',''),type:same?'auczt':'trend',ts:clock(date,'09:25:00'),price:10,prob:70,[same?'resolved':'nd']:result};
 const bar=source(day);
 const k={code,rows:same?[bar]:[source(date),bar],src:'tencent',adjust:'unadjusted',receivedAt:clock(day,'15:30:00')};
 return {day,bar,k,result,signal,integrity:result.integrity};
}
const faults={withdrawn:true,revoked:true,conflict:true,symbol:'600001',firstKnownAt:future,knownAt:future,publishedAt:future};
const cases={},hits={},positive={};
function count(key,admitted){
 cases[key]=(cases[key]||0)+1;
 if(admitted)hits[key]=(hits[key]||0)+1;
}
for(const same of [false,true]){
 const series=same?'auction':'next';
 const accepts=({signal})=>L.hasOutcome(signal,now)||L.statusCategory(signal,now)==='matured';
 const bars=({signal,k})=>same?L.usableSameDayBar(signal,k,now):L.usableBars(signal,k,now);
 for(const target of ['result','integrity','signal','bar','k']){
  for(const layer of layers){
   const good=label(same),value=target==='signal'?good.signal.ts:clock(good.day,'15:20:00');
   Object.assign(good[target],patch(layer,'publishedAt',value));
   assert.ok(accepts(good)&&bars(good));
   assert.ok(L.trainingBar(good.bar,code,now));
   positive[series]=(positive[series]||0)+1;
   for(const [key,v] of Object.entries(faults)){
    const x=label(same);Object.assign(x[target],patch(layer,key,v));
    if(target==='bar'||target==='k'){
     count(series+'-'+target,!!bars(x));
     if(!same&&target==='bar')count('trainingBar',L.trainingBar(x.bar,code,now));
    }else count(series+'-'+target,accepts(x));
   }
  }
 }
 for(const category of ['strong','ok','fake','miss']){
  const x=label(same);x.result.quality=category;assert.ok(accepts(x));
  positive.legacyClass=(positive.legacyClass||0)+1;
 }
}
const setup=fs.readFileSync(path.resolve('../docs/validation/fayo-1151-evidence/fields/learning_labels.cjs'),'utf8');
const cutoff=setup.indexOf('const invalid=');
assert.ok(cutoff>0);
const {rows,fresh,root,entry}=Function('require',setup.slice(0,cutoff)+'\nreturn {rows,fresh,root,entry}')(req);
const runEngines=()=>{
 for(const name of ['ztpre','learnall'])for(const [layer,key,v] of [
  ['','publishedAt',future],['feed.quality','withdrawn',true],['feed.quality','symbol','600001'],
  ['sourceReceipt','revoked',true],['sourceReceipt.quality','knownAt',future],
  ['sourceReceipt.quality','conflict',true],['quality','withdrawn',true]
 ])for(const idx of [-1,-2]){
  const {api,file}=fresh(name);
  const ingest=arr=>api.ingestAll(name==='ztpre'?{[code]:arr}:entry(arr));
  assert.ok(ingest(rows.slice(0,-1)).added>0);
  const prior=fs.readFileSync(file),changed=structuredClone(rows);
  Object.assign(changed.at(idx),patch(layer,key,v));
  const result=ingest(changed);
  count(name+'-write',result.added!==0||!fs.readFileSync(file).equals(prior));
  const recovered=ingest(rows),after=fs.readFileSync(file);
  count(name+'-recovery',recovered.added!==1);
  assert.equal(ingest(rows).added,0);assert.ok(after.equals(fs.readFileSync(file)));
  positive[name]=(positive[name]||0)+1;
 }
};
try{runEngines();}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log(JSON.stringify({controlled:true,positive,cases,hits}));
assert.deepEqual(hits,{},'unusable provenance entered an outcome, feature or training cursor');
